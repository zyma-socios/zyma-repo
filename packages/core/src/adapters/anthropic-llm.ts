import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import {
  StructuredProntuarioSchema,
  type LLMStructureRequest,
  type LLMStructureResult,
} from "@repo/contracts";
import type { LLMPort } from "../ports/llm";
import { LLMError } from "../errors";
import { scribeSystemPromptFromMode, scribeUserContent } from "./prompt";

const TOOL_NAME = "emitir_prontuario_estruturado";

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
}

/**
 * Adapter Anthropic (Claude) do LLMPort. Usa tool-use com `tool_choice` fixado
 * para garantir JSON estruturado, e revalida a saída com o schema Zod.
 */
export class AnthropicLLMAdapter implements LLMPort {
  private readonly client: Anthropic;
  private readonly model: string;
  private readonly maxTokens: number;

  constructor(options: AnthropicLLMOptions = {}) {
    this.client = new Anthropic(options.apiKey ? { apiKey: options.apiKey } : {});
    this.model = options.model ?? "claude-opus-4-8";
    this.maxTokens = options.maxTokens ?? 4096;
  }

  async structure(request: LLMStructureRequest): Promise<LLMStructureResult> {
    try {
      const message = await this.client.messages.create({
        model: this.model,
        max_tokens: this.maxTokens,
        system: systemPrompt(request.mode),
        tools: [
          {
            name: TOOL_NAME,
            description: "Retorna o prontuário estruturado extraído da transcrição.",
            input_schema: PRONTUARIO_JSON_SCHEMA as Anthropic.Messages.Tool.InputSchema,
          },
        ],
        tool_choice: { type: "tool", name: TOOL_NAME },
        messages: [{ role: "user", content: scribeUserContent(request) }],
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
