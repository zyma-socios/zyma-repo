import { z } from "zod";
import type {
  AssistantMessage,
  AssistantToolCall,
  AssistantTurn,
  ToolDefinition,
} from "@repo/contracts";
import type { AssistantPort, AssistantTurnRequest } from "../ports/assistant";
import { AssistantError } from "../errors";
import { serializeToolResult, validateToolCall } from "../assistant/tool-call";

/**
 * GeminiAssistantAdapter — o assistente no Gemini (D114: o padrão de hoje,
 * porque a chave é gratuita e não há crédito na Anthropic).
 *
 * PAPEL: mesmo `AssistantPort`, mesmo catálogo. As `functionDeclarations` são
 * montadas a partir dos MESMOS schemas Zod que o adapter da Anthropic usa —
 * nenhum schema de ferramenta é escrito duas vezes. O que difere entre os dois
 * é só o dialeto do payload, e ele nasce por conversão.
 *
 * CUIDADO: REST puro por `fetch`, no molde do `gemini-llm.ts` — sem SDK, chave
 * no header (nunca em query string, que vaza em log de URL) e timeout
 * explícito. O dialeto de schema do Gemini NÃO é o do strict mode: ele recusa
 * `additionalProperties` e expressa opcionalidade com `nullable: true`, então a
 * conversão é própria em vez de reusar `toStrictJsonSchema`.
 */

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

/** Chave gratuita, modelo barato — trocável por env como no `gemini-llm.ts`. */
export const GEMINI_ASSISTANT_DEFAULT_MODEL = "gemini-2.0-flash";

const DEFAULT_MAX_TOKENS = 1024;
const DEFAULT_TIMEOUT_MS = 60_000;

/** Subconjunto do `Schema` do Gemini que uma ferramenta precisa. */
export interface GeminiToolSchema {
  type: "OBJECT" | "ARRAY" | "STRING" | "NUMBER" | "INTEGER" | "BOOLEAN";
  description?: string;
  nullable?: boolean;
  enum?: string[];
  properties?: Record<string, GeminiToolSchema>;
  required?: string[];
  items?: GeminiToolSchema;
  anyOf?: GeminiToolSchema[];
}

export interface GeminiAssistantOptions {
  /** 1..N chaves em round-robin. Lidas de GEMINI_API_KEYS (CSV) se omitidas. */
  apiKeys?: string[];
  model?: string;
  maxTokens?: number;
  timeoutMs?: number;
  /** Injetado pelo teste para inspecionar o payload SEM tocar a rede. */
  fetch?: typeof fetch;
}

interface GeminiResponse {
  candidates?: {
    content?: {
      parts?: {
        text?: string;
        functionCall?: { name?: string; args?: unknown };
      }[];
    };
    finishReason?: string;
  }[];
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    cachedContentTokenCount?: number;
  };
}

export class GeminiAssistantAdapter implements AssistantPort {
  private readonly keys: string[];
  private readonly model: string;
  private readonly maxTokens: number;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private cursor = 0;

  constructor(options: GeminiAssistantOptions = {}) {
    const raw = options.apiKeys ?? process.env.GEMINI_API_KEYS?.split(",") ?? [];
    this.keys = raw.map((key) => key.trim()).filter((key) => key.length > 0);
    if (this.keys.length === 0) {
      throw new AssistantError(
        "unconfigured",
        "GeminiAssistantAdapter: nenhuma chave de API (opções ou GEMINI_API_KEYS).",
      );
    }
    this.model = options.model ?? process.env.ASSISTANT_GEMINI_MODEL ?? GEMINI_ASSISTANT_DEFAULT_MODEL;
    this.maxTokens = options.maxTokens ?? DEFAULT_MAX_TOKENS;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchImpl = options.fetch ?? fetch;
  }

  private nextKey(): string {
    const key = this.keys[this.cursor % this.keys.length]!;
    this.cursor += 1;
    return key;
  }

  async converse(request: AssistantTurnRequest): Promise<AssistantTurn> {
    try {
      return await this.callOnce(request);
    } catch (error) {
      // UM retry, e só para resposta ilegível. Ver a razão no adapter irmão.
      if (error instanceof AssistantError && error.reason === "invalid_response") {
        return await this.callOnce(request);
      }
      throw error;
    }
  }

  private async callOnce(request: AssistantTurnRequest): Promise<AssistantTurn> {
    let res: Response;
    try {
      res = await this.fetchImpl(`${ENDPOINT}/${this.model}:generateContent`, {
        method: "POST",
        signal: AbortSignal.timeout(this.timeoutMs),
        headers: { "Content-Type": "application/json", "x-goog-api-key": this.nextKey() },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: request.system }] },
          contents: toGeminiContents(request.messages),
          tools: [{ functionDeclarations: request.tools.map(toGeminiFunctionDeclaration) }],
          toolConfig: { functionCallingConfig: { mode: "AUTO" } },
          generationConfig: {
            temperature: 0,
            maxOutputTokens: request.maxOutputTokens ?? this.maxTokens,
          },
        }),
      });
    } catch (error) {
      if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
        throw new AssistantError("timeout", "O provedor demorou além do limite.", { cause: error });
      }
      throw new AssistantError("unavailable", "Falha ao falar com o provedor do assistente.", {
        cause: error,
      });
    }

    if (res.status === 429) {
      throw new AssistantError("rate_limited", "O provedor recusou por excesso de chamadas.");
    }
    if (!res.ok) {
      /*
       * ☠️ O corpo do erro NÃO entra na mensagem (invariante 5). A API do Google
       * ecoa o payload em 400 de schema ("...at contents[0].parts[0].text: <o
       * texto>"), e o payload do assistente carrega nome de paciente. Medido no
       * gate `testar-sistema:falhas` do sprint 1: com o corpo embutido, "Maria
       * Silva, CPF ..." aparecia na mensagem do erro — que o sprint 4 vai
       * capturar numa rota, num projeto com Sentry ligado.
       *
       * O status HTTP é o que o operador precisa; o corpo não é nosso para
       * carregar. Quem estiver depurando de verdade tem o painel do provedor.
       */
      throw new AssistantError("unavailable", `Gemini HTTP ${res.status}.`);
    }

    let json: GeminiResponse;
    try {
      json = (await res.json()) as GeminiResponse;
    } catch (error) {
      throw new AssistantError("invalid_response", "O provedor devolveu uma resposta ilegível.", {
        cause: error,
      });
    }

    const parts = json.candidates?.[0]?.content?.parts;
    if (!Array.isArray(parts) || parts.length === 0) {
      // Bloqueio de segurança, MAX_TOKENS na primeira palavra ou corpo vazio: o
      // turno não existe. Deixar passar viraria uma resposta em branco.
      throw new AssistantError("invalid_response", "O provedor devolveu um turno vazio.");
    }

    const text = parts
      .map((part) => part.text ?? "")
      .join("")
      .trim();

    // Argumento do modelo REVALIDADO com o Zod do catálogo (AC-1.3.4).
    const toolCalls: AssistantToolCall[] = parts
      .filter((part) => part.functionCall?.name)
      .map((part, index) =>
        validateToolCall(
          {
            // O Gemini não devolve id de chamada; o casamento é por NOME e
            // posição. Id sintético e estável para o laço ter o que referenciar.
            id: `gemini-call-${index}`,
            name: part.functionCall!.name!,
            args: part.functionCall!.args ?? {},
          },
          request.tools,
        ),
      );

    const finish = json.candidates?.[0]?.finishReason;
    return {
      text,
      toolCalls,
      stopReason:
        toolCalls.length > 0 ? "tool_use" : finish === "MAX_TOKENS" ? "max_tokens" : "end",
      usage: {
        provider: "gemini",
        model: this.model,
        inputTokens: json.usageMetadata?.promptTokenCount ?? 0,
        outputTokens: json.usageMetadata?.candidatesTokenCount ?? 0,
        // O Gemini não cobra escrita de cache implícito; só reporta leitura.
        cacheWriteTokens: 0,
        cacheReadTokens: json.usageMetadata?.cachedContentTokenCount ?? 0,
      },
    };
  }
}

/** Uma ferramenta do catálogo → `functionDeclaration` do Gemini. */
export function toGeminiFunctionDeclaration(tool: ToolDefinition): {
  name: string;
  description: string;
  parameters: GeminiToolSchema;
} {
  return {
    name: tool.name,
    description: tool.descricao,
    parameters: toGeminiToolSchema(z.toJSONSchema(tool.input)),
  };
}

/**
 * JSON Schema (do MESMO Zod do catálogo) → dialeto do Gemini.
 *
 * Duas diferenças que justificam esta função existir em vez de reusar o
 * `toStrictJsonSchema`: o Gemini recusa `additionalProperties`, e expressa
 * opcionalidade com `nullable: true` em vez do `anyOf: [T, null]` que o Zod
 * gera para `.nullable()`. Colapsar esse `anyOf` aqui é o que mantém o catálogo
 * com UMA definição por ferramenta.
 */
export function toGeminiToolSchema(node: unknown): GeminiToolSchema {
  const source = node as {
    type?: string;
    description?: string;
    enum?: string[];
    properties?: Record<string, unknown>;
    required?: string[];
    items?: unknown;
    anyOf?: unknown[];
  };

  if (Array.isArray(source.anyOf)) {
    const semNulo = source.anyOf.filter(
      (branch) => (branch as { type?: string }).type !== "null",
    );
    const temNulo = semNulo.length !== source.anyOf.length;

    // `.nullable()` de um tipo só: o caso comum do catálogo.
    if (semNulo.length === 1) {
      return { ...toGeminiToolSchema(semNulo[0]), ...(temNulo ? { nullable: true } : {}) };
    }
    // União de verdade (ex.: `periodo` string ou intervalo): vai como anyOf.
    return {
      type: "OBJECT",
      anyOf: semNulo.map((branch) => toGeminiToolSchema(branch)),
      ...(temNulo ? { nullable: true } : {}),
    };
  }

  const out: GeminiToolSchema = {
    type: (source.type ?? "string").toUpperCase() as GeminiToolSchema["type"],
  };
  if (source.description) out.description = source.description;
  if (source.enum) out.enum = source.enum;
  if (source.type === "object") {
    out.properties = Object.fromEntries(
      Object.entries(source.properties ?? {}).map(([key, value]) => [
        key,
        toGeminiToolSchema(value),
      ]),
    );
    // Todas as propriedades são obrigatórias por construção (o catálogo usa
    // `nullable`, nunca `optional`) — `required` vazio é omitido.
    const required = source.required ?? [];
    if (required.length > 0) out.required = required;
  }
  if (source.type === "array" && source.items) out.items = toGeminiToolSchema(source.items);
  return out;
}

/** O histórico do port → `contents` do Gemini. */
export function toGeminiContents(
  messages: readonly AssistantMessage[],
): { role: "user" | "model"; parts: Record<string, unknown>[] }[] {
  const out: { role: "user" | "model"; parts: Record<string, unknown>[] }[] = [];

  for (const message of messages) {
    if (message.role === "user") {
      out.push({ role: "user", parts: [{ text: message.content }] });
      continue;
    }

    if (message.role === "assistant") {
      const parts: Record<string, unknown>[] = [];
      if (message.content.trim()) parts.push({ text: message.content });
      for (const call of message.toolCalls ?? []) {
        if (call.error) continue;
        parts.push({ functionCall: { name: call.name, args: call.args } });
      }
      if (parts.length > 0) out.push({ role: "model", parts });
      continue;
    }

    // Resultado de ferramenta é dado rotulado, nunca instrução (D109).
    const parte = {
      functionResponse: {
        name: message.name,
        response: { resultado: serializeToolResult(message.name, message.result) },
      },
    };
    const anterior = out[out.length - 1];
    if (anterior && anterior.role === "user") anterior.parts.push(parte);
    else out.push({ role: "user", parts: [parte] });
  }

  return out;
}
