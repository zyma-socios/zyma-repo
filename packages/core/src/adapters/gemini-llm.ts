import { z } from "zod";
import {
  StructuredProntuarioSchema,
  type LLMStructureRequest,
  type LLMStructureResult,
} from "@repo/contracts";
import type { LLMPort } from "../ports/llm";
import { LLMError } from "../errors";
import {
  SCRIBE_IMPORT_PROMPT,
  recordLlmUsage,
  scribeImageInstruction,
  scribeSystemPromptFromMode,
  scribeUserContent,
} from "./prompt";

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

/** Subconjunto do schema aceito pelo `generationConfig.responseSchema` do Gemini. */
export interface GeminiSchema {
  type: "OBJECT" | "ARRAY" | "STRING" | "NUMBER" | "INTEGER" | "BOOLEAN";
  description?: string;
  properties?: Record<string, GeminiSchema>;
  required?: string[];
  propertyOrdering?: string[];
  items?: GeminiSchema;
}

/**
 * JSON Schema (derivado do Zod) → schema do Gemini: tipos em MAIÚSCULAS e
 * cópia por whitelist — `$schema`/`additionalProperties` (que o v1beta rejeita
 * com 400) ficam de fora por construção. `propertyOrdering` preserva a ordem
 * canônica das keys do contrato; `required` vazio é omitido (campos opcionais).
 */
export function toGeminiSchema(node: unknown): GeminiSchema {
  const s = node as {
    type?: string;
    description?: string;
    properties?: Record<string, unknown>;
    required?: string[];
    items?: unknown;
  };
  const out: GeminiSchema = {
    type: (s.type ?? "string").toUpperCase() as GeminiSchema["type"],
  };
  if (s.description) out.description = s.description;
  if (s.type === "object" && s.properties) {
    out.properties = Object.fromEntries(
      Object.entries(s.properties).map(([key, value]) => [key, toGeminiSchema(value)]),
    );
    out.propertyOrdering = Object.keys(s.properties);
    if (s.required && s.required.length > 0) out.required = s.required;
  }
  if (s.type === "array" && s.items) out.items = toGeminiSchema(s.items);
  return out;
}

/** Derivado do contrato — renomear campo no schema Zod atualiza aqui sozinho. */
const RESPONSE_SCHEMA = toGeminiSchema(z.toJSONSchema(StructuredProntuarioSchema));

export interface GeminiLLMOptions {
  /** 1..N chaves usadas em round-robin. Lido de GEMINI_API_KEYS (CSV) se omitido. */
  apiKeys?: string[];
  /** ID do modelo. Override por opção ou env GEMINI_MODEL; padrão gemini-2.0-flash. */
  model?: string;
}

/**
 * Adapter Gemini do LLMPort — para TESTE/fallback (Claude é a escolha de
 * produção, CLAUDE.md §4). REST puro via fetch (sem SDK), saída estruturada
 * por responseSchema derivado do contrato, revalidada com Zod na fronteira.
 */
export class GeminiLLMAdapter implements LLMPort {
  private readonly keys: string[];
  private readonly model: string;
  private cursor = 0;

  constructor(options: GeminiLLMOptions = {}) {
    const raw = options.apiKeys ?? process.env.GEMINI_API_KEYS?.split(",") ?? [];
    this.keys = raw.map((key) => key.trim()).filter((key) => key.length > 0);
    if (this.keys.length === 0) {
      throw new LLMError("GeminiLLMAdapter: nenhuma chave de API (opções ou GEMINI_API_KEYS).");
    }
    // Modelo por env (GEMINI_MODEL) para sobreviver à rotatividade do Google —
    // gemini-2.5-flash foi aposentado para contas novas sem aviso.
    this.model = options.model ?? process.env.GEMINI_MODEL ?? "gemini-2.0-flash";
  }

  private nextKey(): string {
    const key = this.keys[this.cursor % this.keys.length]!;
    this.cursor += 1;
    return key;
  }

  async structure(request: LLMStructureRequest): Promise<LLMStructureResult> {
    try {
      // Variante IMAGEM (D43): system = prompt de importação; as mídias vão como
      // `inline_data` (base64) + uma instrução de texto. O Gemini de visão lê
      // imagem e PDF por inline_data — o mesmo caminho para os dois formatos.
      const isImage = request.kind === "imagem";
      const parts =
        request.kind === "imagem"
          ? [
              ...request.images.map((img) => ({
                inline_data: { mime_type: img.mimeType, data: img.data },
              })),
              { text: scribeImageInstruction(request) },
            ]
          : [{ text: scribeUserContent(request) }];
      const system = isImage ? SCRIBE_IMPORT_PROMPT : scribeSystemPromptFromMode(request.mode);

      // Chave no header (não em query string) — não vaza em logs/URLs. Timeout
      // explícito (o worker de import tem maxDuration=300s): um provedor pendurado
      // não pode prender a função inteira antes de a plataforma matar e o QStash
      // reentregar. Na migração de acervo isso multiplica invocações de 300s.
      const res = await fetch(`${ENDPOINT}/${this.model}:generateContent`, {
        method: "POST",
        signal: AbortSignal.timeout(120_000),
        headers: { "Content-Type": "application/json", "x-goog-api-key": this.nextKey() },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: RESPONSE_SCHEMA,
            temperature: 0,
          },
        }),
      });

      if (!res.ok) {
        /*
         * ☠️ O corpo do erro NÃO entra na mensagem, e nem no `cause` (B373).
         *
         * A API do Google ECOA o payload em 400 de schema ("...at
         * contents[0].parts[0].text: <o texto enviado>"), e o payload DESTE
         * adapter é ditado clínico (scribe) ou prontuário importado (importação).
         * Medido por sabotagem no sprint 1 da SPEC-ASSISTENTE-IA: com o corpo
         * embutido, nome de paciente e CPF apareciam na mensagem do erro.
         *
         * O estrago não é o `throw` — é o destino. Esta mensagem virava
         * `ProntuarioDraft.errorMessage` e `ImportedRecord.extractionError`, que
         * moram no lado METADADO da fronteira de autorização clínica: o lado que
         * vai para quem NÃO pode ler conteúdo. E o scrubbing do Sentry não pega,
         * porque é regex e não existe padrão para prosa clínica.
         *
         * O status HTTP é o que diz ONDE olhar; quem depura de verdade tem o
         * painel do provedor.
         */
        throw new LLMError(`Gemini HTTP ${res.status}.`);
      }

      const json = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
        usageMetadata?: { totalTokenCount?: number };
      };
      // Tokens por chamada: migração de acervo é o maior consumo do produto.
      recordLlmUsage({
        provider: "gemini",
        model: this.model,
        kind: request.kind,
        tokens: json.usageMetadata?.totalTokenCount,
      });
      const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
      // Sem texto (safety block, MAX_TOKENS): erro explícito — um "{}" passaria
      // no schema todo-opcional e viraria prontuário vazio "válido".
      if (!text) {
        throw new LLMError("Gemini não retornou conteúdo estruturado.");
      }

      return StructuredProntuarioSchema.parse(JSON.parse(text));
    } catch (error) {
      if (error instanceof LLMError) throw error;
      throw new LLMError("Falha ao estruturar a transcrição.", { cause: error });
    }
  }
}
