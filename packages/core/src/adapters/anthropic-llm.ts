import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import {
  StructuredProntuarioSchema,
  type LLMImage,
  type LLMStructureRequest,
  type LLMStructureResult,
} from "@repo/contracts";
import type { LLMPort } from "../ports/llm";
import type { AiCallContext } from "../ports/usage-sink";
import { LLMError } from "../errors";
import {
  SCRIBE_IMPORT_PROMPT,
  recordLlmUsage,
  scribeImageInstruction,
  scribeSystemPromptFromMode,
  scribeUserContent,
} from "./prompt";

const TOOL_NAME = "emitir_prontuario_estruturado";

/** mimes de imagem que o Claude aceita em bloco `image` (o resto é erro claro). */
const CLAUDE_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

/**
 * Uma mídia → bloco do Claude: PDF vira `document`, imagem suportada vira
 * `image`. HEIC/HEIF (default do iPhone) NÃO é suportado pelo Claude — erro
 * explícito na fronteira (o resolveLLMChoice prefere Gemini, que lê HEIC).
 */
export function toClaudeMediaBlock(img: LLMImage): Anthropic.Messages.ContentBlockParam {
  if (img.mimeType === "application/pdf") {
    return {
      type: "document",
      source: { type: "base64", media_type: "application/pdf", data: img.data },
    };
  }
  if (CLAUDE_IMAGE_TYPES.has(img.mimeType)) {
    return {
      type: "image",
      source: {
        type: "base64",
        media_type: img.mimeType as "image/jpeg" | "image/png" | "image/webp" | "image/gif",
        data: img.data,
      },
    };
  }
  throw new LLMError(
    `Claude não suporta ${img.mimeType} para visão. Converta para JPEG/PNG ou use o Gemini.`,
  );
}

/** JSON Schema derivado do schema Zod — força a saída do modelo a ser válida. */
const PRONTUARIO_JSON_SCHEMA = z.toJSONSchema(StructuredProntuarioSchema);

const TOOL_SENTENCE = `Responda SEMPRE chamando a ferramenta ${TOOL_NAME}.`;

/** System prompt por request: diálogo (default) ou narração (mode DITADO). */
function systemPrompt(mode?: LLMStructureRequest["mode"]): string {
  return [scribeSystemPromptFromMode(mode), TOOL_SENTENCE].join(" ");
}

export interface AnthropicLLMOptions {
  /** Lido de ANTHROPIC_API_KEY se omitido. */
  apiKey?: string;
  /** ID do modelo. Padrão: claude-opus-4-8 (Opus atual). */
  model?: string;
  maxTokens?: number;
  /**
   * QUEM paga esta chamada (D110). Ausente = só o log de sempre.
   *
   * ⚠️ Uma instância serve a UM `refId`. Ver o alerta em `AiCallContext`.
   */
  usage?: AiCallContext | null;
}

/**
 * Adapter Anthropic (Claude) do LLMPort. Usa tool-use com `tool_choice` fixado
 * para garantir JSON estruturado, e revalida a saída com o schema Zod.
 */
export class AnthropicLLMAdapter implements LLMPort {
  private readonly client: Anthropic;
  private readonly model: string;
  private readonly maxTokens: number;
  private readonly usage: AiCallContext | null;

  constructor(options: AnthropicLLMOptions = {}) {
    this.usage = options.usage ?? null;
    // Timeout explícito (< maxDuration=300s do worker de import): o SDK usa 10min
    // por padrão, mais que a função vive — um provedor lento prenderia a
    // invocação até a plataforma matar, em vez de FALHOU + reentrega do QStash.
    this.client = new Anthropic({
      timeout: 120_000,
      ...(options.apiKey ? { apiKey: options.apiKey } : {}),
    });
    this.model = options.model ?? "claude-opus-4-8";
    this.maxTokens = options.maxTokens ?? 4096;
  }

  async structure(request: LLMStructureRequest): Promise<LLMStructureResult> {
    /* O instante da CHAMADA, não o da gravação — é ele que escolhe o preço
       vigente (AC-2.2.2). Mesma razão escrita no `gemini-llm.ts`. */
    const em = new Date();
    try {
      // Variante IMAGEM (D43): system = prompt de importação; o conteúdo vira
      // array de blocos (document/image) + a instrução de texto.
      const isImage = request.kind === "imagem";
      const system = isImage
        ? [SCRIBE_IMPORT_PROMPT, TOOL_SENTENCE].join(" ")
        : systemPrompt(request.mode);
      const content: string | Anthropic.Messages.ContentBlockParam[] =
        request.kind === "imagem"
          ? [
              ...request.images.map(toClaudeMediaBlock),
              { type: "text", text: scribeImageInstruction(request) },
            ]
          : scribeUserContent(request);

      const message = await this.client.messages.create({
        model: this.model,
        max_tokens: this.maxTokens,
        system,
        tools: [
          {
            name: TOOL_NAME,
            description: "Retorna o prontuário estruturado extraído da transcrição.",
            input_schema: PRONTUARIO_JSON_SCHEMA as Anthropic.Messages.Tool.InputSchema,
          },
        ],
        tool_choice: { type: "tool", name: TOOL_NAME },
        messages: [{ role: "user", content }],
      });

      await recordLlmUsage({
        provider: "anthropic",
        model: this.model,
        kind: request.kind,
        tokens: message.usage.input_tokens + message.usage.output_tokens,
        usage: this.usage,
        /*
         * ⚠️ Os quatro campos são SEPARADOS na API da Anthropic: `input_tokens`
         * NÃO inclui os de cache (é o oposto do Gemini, onde `promptTokenCount`
         * inclui — ver `medidaDoGemini`). Somar aqui contaria o cache duas vezes
         * e, pior, ao preço de entrada cheia: um token lido do cache custa uma
         * fração disso, e é justamente essa fração que a `AiModelPrice` guarda
         * em coluna própria. Conferido no `messages.d.ts` do SDK instalado, onde
         * os dois campos de cache são `number | null`.
         */
        detalhe: {
          provider: "anthropic",
          model: this.model,
          em,
          inputTokens: message.usage.input_tokens,
          outputTokens: message.usage.output_tokens,
          cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
          cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
        },
      });

      const block = message.content.find((b) => b.type === "tool_use");
      if (!block || block.type !== "tool_use") {
        throw new LLMError("Claude não retornou um bloco tool_use estruturado.");
      }

      // O schema já validou no provedor; revalidamos por garantia na fronteira.
      return StructuredProntuarioSchema.parse(block.input);
    } catch (error) {
      if (error instanceof LLMError) throw error;
      throw new LLMError("Falha ao estruturar a transcrição.", { cause: error });
    }
  }
}
