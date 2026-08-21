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
  /** ID do modelo. Padrão: `claude-haiku-4-5` — o tier econômico (B391). */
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
    /*
     * ✅ PADRÃO TROCADO PARA O TIER ECONÔMICO (B391, decisão do dono 20/08).
     * Era `claude-opus-4-8` — o tier MAIS caro. `claude-opus-4-8` custa, na consulta
     * real medida neste sprint (323 tokens de entrada / 115 de saída),
     * **11,7× o `gemini-3.5-flash-lite`**: R$ 0,02328 contra R$ 0,00199. O
     * `claude-haiku-4-5` sai a 2,3× (R$ 0,00466).
     *
     * ☠️ É a mesma classe do padrão morto que o `gemini-llm.ts` tinha — INVERTIDA,
     * e por isso pior: aquele FALHAVA (404 barulhento, consertado em horas); este
     * FUNCIONA e cobra. Falha silenciosa de custo não tem sintoma até a fatura.
     *
     * A env existe para que escolher modelo mais barato seja configuração, não
     * mudança de código. ⚠️ Ao contrário do `gemini-llm.ts`, aqui o padrão NÃO foi
     * removido, e a assimetria é deliberada: o Gemini é o adapter PRIMÁRIO (falhar
     * alto é certo), e este é o FALLBACK da D128 — um fallback que lança por env
     * faltando é um fallback que não existe justamente no dia em que o primário
     * cai. O dono decidiu (20/08) TROCAR o padrão em vez de removê-lo:
     * `claude-haiku-4-5`, 3× mais barato que o Sonnet nos dois lados, e o único
     * com preço já cadastrado em `AiModelPrice`. Fallback barato que funciona
     * vale mais que fallback caro — e muito mais que fallback que não sobe.
     */
    this.model = options.model ?? process.env.ANTHROPIC_MODEL ?? "claude-haiku-4-5";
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
         *
         * ═══════════════════════════════════════════════════════════════════
         * ☠️ RACIOCÍNIO: AQUI NÃO SE SOMA NADA — E É O OPOSTO DO GEMINI (B388)
         *
         * A polaridade dos dois provedores é INVERTIDA, e este é o lado que já
         * estava certo:
         *
         *   · **AQUI (Anthropic)**: `output_tokens` **permanece o total
         *     inclusivo e autoritativo para cobrança** — o raciocínio já está
         *     DENTRO dele. `output_tokens_details.thinking_tokens` é uma
         *     decomposição *read-only*, sempre ≤ `output_tokens`. Conferido no
         *     `.d.ts` do SDK instalado (`@anthropic-ai/sdk@0.104.2`,
         *     `resources/messages/messages.d.ts`, `OutputTokensDetails`, linhas
         *     ~836-848, que dizem isso com todas as letras). **Somar
         *     `thinking_tokens` a `output_tokens` cobraria o pensamento duas
         *     vezes.**
         *   · **LÁ (Gemini)**: `candidatesTokenCount` EXCLUI o raciocínio, que
         *     vem em `thoughtsTokenCount` — e lá a soma é obrigatória, senão a
         *     saída sai subestimada (era a B388).
         *
         * Os dois adapters produzem o MESMO significado de `outputTokens` — o
         * total cobrado como saída — fazendo coisas OPOSTAS. Quem alinhar os
         * dois "para ficar igual" quebra um dos lados em silêncio.
         *
         * `thinkingTokens` vai como INFORMAÇÃO (quanto da saída foi pensamento),
         * nunca como parcela de custo: `custoEmMicros` não o lê, de propósito.
         *
         * ⚠️ `output_tokens_details` é `OutputTokensDetails | null` no SDK — daí
         * o `?.` e o `?? 0`. Ausência é "o modelo não pensou", que é a verdade
         * para todo modelo sem thinking ligado, e 0 satisfaz a invariante
         * `thinkingTokens <= outputTokens` trivialmente.
         */
        detalhe: {
          provider: "anthropic",
          model: this.model,
          em,
          inputTokens: message.usage.input_tokens,
          outputTokens: message.usage.output_tokens,
          cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
          cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
          thinkingTokens: message.usage.output_tokens_details?.thinking_tokens ?? 0,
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
