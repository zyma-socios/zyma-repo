import { describe, expect, it } from "vitest";
import { medidaDoDeepSeek } from "./deepseek-intent";

/**
 * A medição do `deepseek-intent` (fiação do sprint 3 da SPEC-ASSISTENTE-IA).
 *
 * ☠️ O teste que importa é o da POLARIDADE. Os outros dois adapters do produto
 * reportam de jeitos diferentes entre si, e este é um terceiro jeito — quem
 * uniformizar os três reabre a perda de um lado ou cria contagem dupla no
 * outro.
 */

const em = new Date("2026-08-21T12:00:00Z");

describe("medidaDoDeepSeek", () => {
  it("☠️ desconta o cache do input, porque o provedor já o inclui", () => {
    /*
     * A aritmética de custo soma input e cacheRead como parcelas SEPARADAS,
     * assumindo que não se sobrepõem (é como a Anthropic reporta). O DeepSeek é
     * OpenAI-compatível: `prompt_tokens` já CONTÉM `prompt_cache_hit_tokens`.
     *
     * Mapeando direto, os 400 cacheados seriam cobrados duas vezes e em dois
     * preços — a linha ficaria MAIOR que a fatura, calada.
     */
    const medida = medidaDoDeepSeek("deepseek-chat", em, {
      prompt_tokens: 1000,
      prompt_cache_hit_tokens: 400,
      prompt_cache_miss_tokens: 600,
      completion_tokens: 120,
      total_tokens: 1120,
    });

    expect(medida?.inputTokens).toBe(600);
    expect(medida?.cacheReadTokens).toBe(400);
    // A soma das duas reconstrói o total do provedor: nada sumiu, nada dobrou.
    expect((medida?.inputTokens ?? 0) + (medida?.cacheReadTokens ?? 0)).toBe(1000);
  });

  it("sem bloco de uso devolve null, para o contador registrar a perda", () => {
    /*
     * ⚠️ `null` e não uma linha de zeros. Zero medido é medição; linha sem
     * consumo suja a soma do mês parecendo uma chamada barata, e não há como
     * distinguir depois. O `null` faz `recordLlmUsage` cair no
     * `contarPerda("chamada_nao_medida")`.
     */
    expect(medidaDoDeepSeek("deepseek-chat", em, undefined)).toBeNull();
  });

  it("o raciocínio é SUBCONJUNTO da saída, como na Anthropic e ao contrário do Gemini", () => {
    const medida = medidaDoDeepSeek("deepseek-reasoner", em, {
      prompt_tokens: 50,
      completion_tokens: 300,
      completion_tokens_details: { reasoning_tokens: 250 },
    });
    expect(medida?.outputTokens).toBe(300);
    expect(medida?.thinkingTokens).toBe(250);
    // A invariante que os três adapters mantêm: pensar cabe dentro de responder.
    expect(medida!.thinkingTokens!).toBeLessThanOrEqual(medida!.outputTokens!);
  });

  it("cache maior que o prompt não produz input negativo", () => {
    /* Defesa contra provedor incoerente: contagem negativa reprova o schema da
       linha e derrubaria a medição inteira por causa de um campo acessório. */
    const medida = medidaDoDeepSeek("deepseek-chat", em, {
      prompt_tokens: 100,
      prompt_cache_hit_tokens: 999,
      completion_tokens: 10,
    });
    expect(medida?.inputTokens).toBe(0);
    expect(medida?.cacheReadTokens).toBe(100);
  });

  it("bloco de uso presente e vazio ainda é medição, não ausência", () => {
    /* `{}` é diferente de ausente: o provedor respondeu e disse zero. Grava
       zero, e o contador NÃO conta perda — foi medido. */
    const medida = medidaDoDeepSeek("deepseek-chat", em, {});
    expect(medida).not.toBeNull();
    expect(medida?.inputTokens).toBe(0);
    expect(medida?.outputTokens).toBe(0);
  });

  it("carimba provider e model para casar com a tabela de preço", () => {
    const medida = medidaDoDeepSeek("deepseek-chat", em, { prompt_tokens: 1 });
    expect(medida?.provider).toBe("deepseek");
    expect(medida?.model).toBe("deepseek-chat");
    expect(medida?.em).toBe(em);
  });
});
