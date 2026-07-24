import { z } from "zod";
import {
  IntentExtractionResultSchema,
  type IntentExtractionRequest,
  type IntentExtractionResult,
} from "@repo/contracts";
import type { IntentPort } from "../ports/intent";
import { IntentError } from "../errors";
import { INTENT_SYSTEM_PROMPT, intentUserContent } from "./intent-prompt";

/**
 * IntentPort via DeepSeek (endpoint compatível com OpenAI).
 *
 * REST puro por `fetch`, no molde de `gemini-llm.ts` — sem SDK, chave em
 * header, saída estruturada derivada do contrato Zod e **revalidada** na
 * fronteira. O provedor é decisão do JV; o port existe justamente para que
 * trocá-lo seja uma linha no composition root.
 *
 * Usa *function calling* em **strict mode** (`/beta`), e não o JSON Output
 * mode: o JSON mode não aceita JSON Schema, exige a palavra "json" no prompt e
 * a própria documentação avisa que a API "may occasionally return empty
 * content" — garantia pior do que a que o repo já tem com o Gemini.
 */

const ENDPOINT = "https://api.deepseek.com/beta/chat/completions";
const TOOL_NAME = "registrar_resposta_do_paciente";

/**
 * Modelo padrão.
 *
 * Os aliases `deepseek-chat` e `deepseek-reasoner` foram descontinuados em
 * 2026-07-24 — apontar para eles quebra em produção sem aviso.
 */
export const DEEPSEEK_DEFAULT_MODEL = "deepseek-v4-flash";

/** Chaves de JSON Schema que o strict mode aceita. */
const ALLOWED_SCHEMA_KEYS = new Set([
  "type",
  "enum",
  "anyOf",
  "items",
  "properties",
  "required",
  "additionalProperties",
  "description",
]);

/**
 * JSON Schema do Zod → dialeto aceito pelo strict mode.
 *
 * Cópia por whitelist: `$schema`, `pattern`, `format`, `minLength` e afins são
 * **recusados** pelo strict mode e ficam de fora por construção. Não perdemos
 * validação — o `IntentExtractionResultSchema` revalida a resposta do modelo
 * com todas as regras, inclusive as regex que não foram enviadas.
 *
 * Também garante as duas exigências do modo: todo objeto declara
 * `additionalProperties: false` e lista **todas** as propriedades em
 * `required`. É por isso que o contrato usa `nullable` e nunca `optional`.
 */
export function toStrictJsonSchema(node: unknown): Record<string, unknown> {
  const source = node as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(source)) {
    if (!ALLOWED_SCHEMA_KEYS.has(key)) continue;

    if (key === "properties") {
      const properties = value as Record<string, unknown>;
      out.properties = Object.fromEntries(
        Object.entries(properties).map(([name, schema]) => [name, toStrictJsonSchema(schema)]),
      );
      continue;
    }

    if (key === "items") {
      out.items = toStrictJsonSchema(value);
      continue;
    }

    if (key === "anyOf") {
      out.anyOf = (value as unknown[]).map((schema) => toStrictJsonSchema(schema));
      continue;
    }

    out[key] = value;
  }

  if (out.type === "object" && out.properties) {
    out.additionalProperties = false;
    out.required = Object.keys(out.properties as Record<string, unknown>);
  }

  return out;
}

/** Derivado do contrato — mudar o schema Zod atualiza o que vai para a API. */
const INTENT_JSON_SCHEMA = toStrictJsonSchema(z.toJSONSchema(IntentExtractionResultSchema));

export interface DeepSeekIntentOptions {
  /** Lida de DEEPSEEK_API_KEY quando omitida. */
  apiKey?: string;
  /** Lido de DEEPSEEK_MODEL quando omitido. */
  model?: string;
  maxTokens?: number;
}

interface DeepSeekResponse {
  choices?: {
    message?: {
      tool_calls?: { function?: { name?: string; arguments?: string } }[];
    };
  }[];
}

export class DeepSeekIntentAdapter implements IntentPort {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly maxTokens: number;

  constructor(options: DeepSeekIntentOptions = {}) {
    const apiKey = (options.apiKey ?? process.env.DEEPSEEK_API_KEY ?? "").trim();
    if (!apiKey) {
      throw new IntentError("DeepSeekIntentAdapter: sem chave (opções ou DEEPSEEK_API_KEY).");
    }
    this.apiKey = apiKey;
    this.model = options.model ?? process.env.DEEPSEEK_MODEL ?? DEEPSEEK_DEFAULT_MODEL;
    // A resposta é um objeto de 5 campos: teto baixo corta custo e trava fuga.
    this.maxTokens = options.maxTokens ?? 512;
  }

  async extract(request: IntentExtractionRequest): Promise<IntentExtractionResult> {
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          // Chave no header, nunca em query string — não vaza em log de URL.
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          messages: [
            { role: "system", content: INTENT_SYSTEM_PROMPT },
            { role: "user", content: intentUserContent(request) },
          ],
          tools: [
            {
              type: "function",
              function: {
                name: TOOL_NAME,
                description:
                  "Registra a intenção lida da resposta do paciente ao lembrete de consulta.",
                strict: true,
                parameters: INTENT_JSON_SCHEMA,
              },
            },
          ],
          tool_choice: { type: "function", function: { name: TOOL_NAME } },
          temperature: 0,
          max_tokens: this.maxTokens,
        }),
      });

      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new IntentError(`DeepSeek HTTP ${res.status}: ${detail.slice(0, 300)}`);
      }

      const json = (await res.json()) as DeepSeekResponse;
      const args = json.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;

      // Sem tool_call não há intenção. Deixar passar viraria "OUTRO" silencioso,
      // e o paciente receberia uma repergunta sem que ninguém soubesse do erro.
      if (!args) {
        throw new IntentError("DeepSeek não retornou chamada de ferramenta.");
      }

      return IntentExtractionResultSchema.parse(JSON.parse(args));
    } catch (error) {
      if (error instanceof IntentError) throw error;
      throw new IntentError("Falha ao extrair a intenção da resposta.", { cause: error });
    }
  }
}
