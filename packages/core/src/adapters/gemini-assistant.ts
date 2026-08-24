import { z } from "zod";
import type {
  AssistantMessage,
  AssistantToolCall,
  AssistantTurn,
  AssistantUsage,
  ToolDefinition,
} from "@repo/contracts";
import type { AssistantPort, AssistantTurnRequest } from "../ports/assistant";
import { AssistantError } from "../errors";
import { ehContextoEstourado } from "../assistant/contexto-estourado";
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
    /**
     * ☠️ B389 — O CAMPO QUE FALTAVA, E A PROCEDÊNCIA DELE, COM DATA.
     *
     * Não há SDK do Gemini neste projeto: a resposta é `JSON.parse` de `fetch`
     * cru e esta forma é declarada À MÃO. Foi exatamente uma forma declarada de
     * memória que criou a **B388** no adapter do scribe, e este arquivo era o
     * gêmeo dela.
     *
     * **Medido na API real em 2026-08-20**, `gemini-3.5-flash`:
     * `{"promptTokenCount":6,"candidatesTokenCount":1,"thoughtsTokenCount":111,"totalTokenCount":118}`
     * — 6+1+111=118. É essa aritmética que PROVA que o raciocínio está FORA do
     * `candidatesTokenCount`, em vez de acreditar na documentação.
     */
    thoughtsTokenCount?: number;
  };
}

/**
 * O `usageMetadata` do Gemini → `AssistantUsage` (B389).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A POLARIDADE É INVERTIDA ENTRE PROVEDORES — NÃO "UNIFORME" OS DOIS
 *
 * `outputTokens` significa **o total cobrado como saída** nos dois adapters do
 * assistente, e eles chegam a esse mesmo significado fazendo coisas OPOSTAS:
 *
 *   · Gemini    — `candidatesTokenCount` **exclui** o raciocínio, que vem em
 *                 `thoughtsTokenCount`. A soma dos dois é o que o Google cobra.
 *                 Ler só o primeiro é dinheiro perdido: medido, 112 tokens
 *                 cobrados e **1** registrado.
 *   · Anthropic — `output_tokens` já é o total inclusivo e autoritativo para
 *                 cobrança; o raciocínio está DENTRO dele. Somar de novo seria
 *                 contar duas vezes.
 *
 * Quem "uniformizar" os dois reabre a B388 num lado ou cria contagem dupla no
 * outro. A assimetria está escrita nos DOIS arquivos de propósito.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ COAGIR PARA NÚMERO NÃO É PARANOIA (B393, pago uma vez no `gemini-llm`)
 *
 * O mapeamento protobuf→JSON serializa inteiro largo como STRING, e o `as { … }`
 * do TypeScript é apagado em runtime. Se `candidatesTokenCount` vier `"200"`:
 *
 *   ("200" ?? 0) + (111 ?? 0)  ===  "200111"   ← concatena
 *   ("1000" ?? 0) - (0 ?? 0)   ===  1000       ← coage
 *
 * A assimetria é o veneno: a entrada usa SUBTRAÇÃO e sobrevive; a saída usa SOMA
 * e vira lixo. E o erro é sempre PARA BAIXO — mede-se menos do que se paga.
 */
export function medidaDoAssistenteGemini(
  model: string,
  usageMetadata:
    | {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        cachedContentTokenCount?: number;
        thoughtsTokenCount?: number;
      }
    | undefined,
): AssistantUsage {
  const num = (v: number | undefined): number | undefined =>
    v === undefined ? undefined : Number(v);
  const prompt = num(usageMetadata?.promptTokenCount);
  const candidatos = num(usageMetadata?.candidatesTokenCount);
  const raciocinio = num(usageMetadata?.thoughtsTokenCount);
  const cacheRead = num(usageMetadata?.cachedContentTokenCount);

  return {
    provider: "gemini",
    model,
    inputTokens: prompt ?? 0,
    /* É a SOMA — ver a polaridade acima. `?? 0` nos dois porque modelo que não
       pensa não reporta `thoughtsTokenCount`, e modelo que gastou tudo pensando
       (MAX_TOKENS no raciocínio) pode não reportar `candidatesTokenCount`. */
    outputTokens: (candidatos ?? 0) + (raciocinio ?? 0),
    // O Gemini não cobra escrita de cache implícito; só reporta leitura.
    cacheWriteTokens: 0,
    cacheReadTokens: cacheRead ?? 0,
    /* Ausente continua ausente: `undefined` é "o provedor não disse", e `0` é
       "disse que não pensou". Achatá-los aqui apagaria a diferença. */
    ...(raciocinio !== undefined ? { thinkingTokens: raciocinio } : {}),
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
    /*
     * ☠️ O DEFAULT SAIU, E NÃO FOI TROCADO POR OUTRO (decisão do dono, 20/08).
     *
     * Era `gemini-2.0-flash`, e ele estava MORTO: **404 no `generateContent`**,
     * medido por chamada real em 20/08/2026 — o mesmo modelo aposentado que
     * derrubou o scribe no mesmo dia. Um default que dá 404 é pior que default
     * nenhum: faz o adapter parecer configurado e falhar só na rede.
     *
     * ⚠️ NÃO foi substituído por um modelo vivo, de propósito: escolher modelo é
     * escolher CUSTO (a B391 mediu 11,7× entre tiers), e essa escolha é do dono,
     * por env — e **nunca alias móvel**, decisão já tomada e já recusada.
     *
     * ⛔ E POR QUE ISTO NÃO DERRUBA O PRODUTO: `buildAssistant` promete no
     * docblock dele que **nada ali lança** — recusa é estado de PRODUTO, e a rota
     * traduz cada `reason` num texto próprio. Se este construtor fosse a única
     * guarda, faltar a env viraria 500 onde hoje há 503. Por isso a guarda de
     * verdade está ANTES, em `assistantEnvFlags`: sem `ASSISTANT_GEMINI_MODEL` o
     * Gemini não é `usable` e **nem entra na ordem** (D128), e a fila cai para o
     * próximo provedor. Este `throw` é defesa em profundidade, para quem
     * construir o adapter direto.
     */
    const modelo = options.model ?? process.env.ASSISTANT_GEMINI_MODEL?.trim();
    if (!modelo) {
      throw new AssistantError(
        "unconfigured",
        "GeminiAssistantAdapter: ASSISTANT_GEMINI_MODEL ausente (o default `gemini-2.0-flash` foi removido — 404 medido em 20/08/2026).",
      );
    }
    this.model = modelo;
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
       *
       * ─────────────────────────────────────────────────────────────────────
       * ⚠️ E MESMO ASSIM O CORPO É LIDO AQUI — para CLASSIFICAR, nunca para
       * carregar (`P6`, decidido pelo dono em 20/08/2026).
       *
       * "Este payload é grande demais" e "o provedor caiu" chegam os DOIS como
       * 400, e o único sinal que os separa é a frase. `ehContextoEstourado` lê,
       * responde `true`/`false`, e o texto morre no escopo dela: nada dele entra
       * na mensagem, no `cause`, no log ou no Sentry. `corpo` sai de escopo na
       * linha seguinte e nunca é referenciado de novo — se alguém acrescentar
       * `{ cause: corpo }` abaixo, reabre exatamente a porta que o parágrafo de
       * cima fechou.
       *
       * O `catch` devolve string vazia porque falhar ao LER o corpo não pode
       * virar uma falha nossa: sem corpo, a classificação é `unavailable`, que
       * é o comportamento de antes desta mudança.
       */
      const corpo = await res.text().catch(() => "");
      if (ehContextoEstourado(corpo)) {
        throw new AssistantError(
          "context_too_long",
          "A conversa ficou longa demais para o provedor.",
        );
      }
      /*
       * ☠️ 400 É PERMANENTE ATÉ PROVA EM CONTRÁRIO (D158) — a mesma inversão do
       * lado Anthropic, e ela precisa valer nos DOIS porque a D128 põe os dois
       * na cadeia. Um provedor que classificasse 400 como "tente de novo" faria
       * a queda automática levar o payload impossível justamente para o outro.
       *
       * ⛔ `401`/`403` continuam `unavailable`: credencial ruim aqui é o caso em
       * que cair para o próximo provedor É a coisa certa.
       */
      if (res.status === 400) {
        throw new AssistantError("pedido_invalido", "Gemini HTTP 400.");
      }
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
      usage: medidaDoAssistenteGemini(this.model, json.usageMetadata),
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
      /*
       * ☠️ CHAMADA REJEITADA TAMBÉM VIRA BLOCO — e o `continue` que estava aqui
       * MATAVA A CONVERSA (B411).
       *
       * Quando o adapter reprova os argumentos (fora do Zod do catálogo, ou
       * ferramenta que não existe), ele marca `call.error` — e o LAÇO EXECUTA
       * ASSIM MESMO, devolvendo o erro ao modelo para ele corrigir. É o
       * AC-1.3.4, e é o desenho certo.
       *
       * Só que pular o bloco aqui quebrava o protocolo: o `tool_result` daquela
       * chamada ia junto, sem o `tool_use` correspondente, e a API recusa a
       * conversa inteira:
       *
       *   400 · "unexpected `tool_use_id` found in `tool_result` blocks. Each
       *   `tool_result` block must have a corresponding `tool_use` block in the
       *   previous message."
       *
       * ⚠️ E o efeito era pior do que parece: com a trava de servidor da 4.4, o
       * turno que pede ferramenta não tem TEXTO — então, com o único bloco
       * pulado, a mensagem do assistente ficava VAZIA e sumia inteira. O request
       * saía com três `user` seguidos e nenhum `assistant`. Medido: a pergunta
       * "Como está o mês?" morria SEMPRE, nos dois cargos que a fazem, enquanto
       * "Como está o financeiro da semana?" — mesma ferramenta, outro formato de
       * período — passava. O que separava as duas era a validação do argumento.
       *
       * ⛔ Não filtre esta lista. O que o modelo pediu tem de aparecer no
       * histórico exatamente como ele pediu, senão o resultado que volta não
       * tem a quem pertencer.
       */
      for (const call of message.toolCalls ?? []) {
        parts.push({
          functionCall: {
            name: call.name,
            args:
              call.args && typeof call.args === "object" && !Array.isArray(call.args)
                ? (call.args as Record<string, unknown>)
                : {},
          },
        });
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
