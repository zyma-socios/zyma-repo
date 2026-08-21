import { z } from "zod";
import {
  IntentExtractionResultSchema,
  toStrictJsonSchema,
  type IntentExtractionRequest,
  type IntentExtractionResult,
} from "@repo/contracts";
import type { IntentPort } from "../ports/intent";
import { IntentError } from "../errors";
import { INTENT_SYSTEM_PROMPT, intentUserContent } from "./intent-prompt";
import { recordLlmUsage } from "./prompt";
import type { AiCallContext, MedidaDaChamada } from "../ports/usage-sink";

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

/*
 * `toStrictJsonSchema` mudou de casa (SPEC-ASSISTENTE-IA, sprint 1): mora em
 * `@repo/contracts/json-schema.ts`, porque o catálogo de ferramentas do
 * assistente também a usa e vive lá — `contracts` não pode importar `core`.
 * Uma definição só; `adapters/index.ts` mantém o re-export para quem já a
 * importava daqui.
 */

/** Derivado do contrato — mudar o schema Zod atualiza o que vai para a API. */
const INTENT_JSON_SCHEMA = toStrictJsonSchema(z.toJSONSchema(IntentExtractionResultSchema));

export interface DeepSeekIntentOptions {
  /** Lida de DEEPSEEK_API_KEY quando omitida. */
  apiKey?: string;
  /** Lido de DEEPSEEK_MODEL quando omitido. */
  model?: string;
  maxTokens?: number;
  /**
   * Para onde vai o consumo medido (D110).
   *
   * ⚠️ Uma instância serve a UM `refId`. Ver o alerta em `AiCallContext`:
   * memoizar o construtor carimba todas as linhas com o primeiro.
   */
  usage?: AiCallContext | null;
}

interface DeepSeekResponse {
  choices?: {
    message?: {
      tool_calls?: { function?: { name?: string; arguments?: string } }[];
    };
  }[];
  /**
   * O bloco de uso, no formato compatível com a OpenAI.
   *
   * ☠️ DECLARADO À MÃO, e a procedência importa: **não há SDK do DeepSeek neste
   * projeto**, então não existe `.d.ts` instalado contra o qual conferir a
   * forma. Esta declaração vem da documentação do provedor, e **NÃO foi medida
   * contra uma chamada real** — a `DEEPSEEK_API_KEY` está desligada. Foi
   * exatamente forma declarada de memória que criou a **B388**. Quem ligar a
   * chave: confira estes cinco campos numa resposta real ANTES de confiar no
   * número, e corrija aqui com a medição datada.
   */
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
    /** Parte do `prompt_tokens` que veio do cache. SUBCONJUNTO, não parcela. */
    prompt_cache_hit_tokens?: number;
    prompt_cache_miss_tokens?: number;
    completion_tokens_details?: { reasoning_tokens?: number };
  };
}

/**
 * O `usage` do DeepSeek → a medida que vira linha de `AiCallUsage` (D110).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A POLARIDADE DESTE PROVEDOR É DIFERENTE DA DOS OUTROS DOIS, E ERRAR AQUI
 * INFLA A CONTA
 *
 * A aritmética de `montarConsumoDeChamada` soma QUATRO parcelas separadas:
 * `input × preçoInput + output × preçoOutput + cacheWrite × … + cacheRead × …`.
 * Ela assume que as quatro contagens **não se sobrepõem** — que é como a
 * Anthropic reporta (`input_tokens` já exclui os tokens de cache).
 *
 * O DeepSeek é OpenAI-compatível e faz o OPOSTO: `prompt_tokens` é o total da
 * entrada e **já inclui** `prompt_cache_hit_tokens`. Mapear os dois direto
 * cobraria o pedaço cacheado DUAS VEZES, e nos dois preços — a linha ficaria
 * maior que a fatura, calada. Por isso a entrada paga é a DIFERENÇA.
 *
 * ⚠️ E o raciocínio é inclusivo, como na Anthropic e ao contrário do Gemini:
 * `completion_tokens` já contém `reasoning_tokens`. Quem "uniformizar" os três
 * adapters reabre a perda de um lado ou cria contagem dupla no outro.
 *
 * ⚠️ DEVOLVE `null` QUANDO NÃO HÁ BLOCO DE USO. É o que faz o contador de
 * perdas registrar a chamada não medida em vez de gravar uma linha de zeros.
 */
export function medidaDoDeepSeek(
  model: string,
  em: Date,
  usage: DeepSeekResponse["usage"],
): MedidaDaChamada | null {
  if (!usage) return null;

  const num = (v: number | undefined) => (typeof v === "number" && v >= 0 ? v : 0);
  const prompt = num(usage.prompt_tokens);
  const cacheRead = Math.min(num(usage.prompt_cache_hit_tokens), prompt);

  return {
    provider: "deepseek",
    model,
    em,
    /* A DIFERENÇA, não o total: ver a polaridade no docblock acima. */
    inputTokens: prompt - cacheRead,
    outputTokens: num(usage.completion_tokens),
    cacheWriteTokens: 0,
    cacheReadTokens: cacheRead,
    /* Subconjunto informativo de `outputTokens`, não parcela de custo (B388). */
    thinkingTokens: num(usage.completion_tokens_details?.reasoning_tokens),
  };
}

export class DeepSeekIntentAdapter implements IntentPort {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly maxTokens: number;
  private readonly usage: AiCallContext | null;

  constructor(options: DeepSeekIntentOptions = {}) {
    const apiKey = (options.apiKey ?? process.env.DEEPSEEK_API_KEY ?? "").trim();
    if (!apiKey) {
      throw new IntentError("DeepSeekIntentAdapter: sem chave (opções ou DEEPSEEK_API_KEY).");
    }
    this.apiKey = apiKey;
    this.model = options.model ?? process.env.DEEPSEEK_MODEL ?? DEEPSEEK_DEFAULT_MODEL;
    // A resposta é um objeto de 5 campos: teto baixo corta custo e trava fuga.
    this.maxTokens = options.maxTokens ?? 512;
    this.usage = options.usage ?? null;
  }

  async extract(request: IntentExtractionRequest): Promise<IntentExtractionResult> {
    /* O instante da CHAMADA, não o da gravação: é ele que escolhe o preço. */
    const em = new Date();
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
        // ☠️ Corpo do provedor fora da mensagem (B373). O payload deste adapter
        // é a resposta LIVRE do paciente confirmando consulta — dado pessoal.
        // Mesmo motivo e mesma forma do `gemini-llm.ts`, onde o docblock longo
        // explica o mecanismo inteiro.
        throw new IntentError(`DeepSeek HTTP ${res.status}.`);
      }

      const json = (await res.json()) as DeepSeekResponse;

      /*
       * Reporta ANTES de decidir se a resposta serve. A chamada já aconteceu e
       * já custou dinheiro: sair por `tool_call` ausente sem medir seria perder
       * a linha de uma chamada paga, que é o defeito que a D110 existe para
       * fechar.
       */
      await recordLlmUsage({
        provider: "deepseek",
        model: this.model,
        kind: "whatsapp_intent",
        tokens: json.usage?.total_tokens,
        usage: this.usage,
        detalhe: medidaDoDeepSeek(this.model, em, json.usage),
      });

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
