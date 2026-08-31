import { afterEach, describe, expect, it, vi } from "vitest";
import type { NovoConsumoDeIa, PrecoDeModelo } from "@repo/contracts";
import type { AiCallContext, UsageSinkPort } from "../ports/usage-sink";
import { AnthropicLLMAdapter } from "./anthropic-llm";

/**
 * ✅ O ADAPTER DA ANTHROPIC TAMBÉM REPORTA (D110: *"todo adapter de IA do
 * `packages/core` passa a reportar"*).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ELE PRECISA DE TESTE PRÓPRIO, JÁ HAVENDO O DO GEMINI
 *
 * Os dois provedores contam tokens de formas OPOSTAS, e é aí que mora o erro
 * caro: no Gemini `promptTokenCount` INCLUI o que veio do cache; na Anthropic
 * `input_tokens` NÃO inclui — `cache_creation_input_tokens` e
 * `cache_read_input_tokens` são campos separados (conferido no `messages.d.ts`
 * do SDK instalado, onde os dois são `number | null`).
 *
 * Copiar a subtração de um para o outro descontaria tokens que nunca foram
 * contados duas vezes, e o custo do mês sairia MENOR que a fatura — o sentido do
 * erro que ninguém investiga.
 *
 * ⚠️ Hoje este adapter não roda: a Anthropic está sem crédito e o `LLM_ADAPTER`
 * de dev é `gemini`. É exatamente por isso que a trava é um teste: quando o
 * crédito entrar (sprint 8), ninguém vai reler este mapeamento.
 */

const MODELO = "claude-sonnet-4-5-20250929";

const PRECO: PrecoDeModelo = {
  id: "price-anthropic",
  provider: "anthropic",
  model: MODELO,
  inputMicrosPerMTok: 15_000_000,
  outputMicrosPerMTok: 75_000_000,
  cacheWriteMicrosPerMTok: 18_750_000,
  cacheReadMicrosPerMTok: 1_500_000,
  effectiveFrom: new Date("2026-01-01T00:00:00Z"),
};

function coletor(): UsageSinkPort & { linhas: NovoConsumoDeIa[] } {
  const linhas: NovoConsumoDeIa[] = [];
  return {
    linhas,
    async record(consumo) {
      linhas.push(consumo);
    },
  };
}

function contexto(sink: UsageSinkPort): AiCallContext {
  return {
    kind: "ai_import",
    tenantId: "tenant-1",
    refId: "imported-1",
    sink,
    async precos() {
      return [PRECO];
    },
  };
}

/** Resposta de `messages.create` com tool_use — o formato que o adapter exige. */
function respostaComUso(usage: Record<string, number | null>): Response {
  return new Response(
    JSON.stringify({
      id: "msg_1",
      type: "message",
      role: "assistant",
      model: MODELO,
      content: [
        {
          type: "tool_use",
          id: "toolu_1",
          name: "emitir_prontuario_estruturado",
          input: { queixaPrincipal: "dor de cabeça" },
        },
      ],
      stop_reason: "tool_use",
      usage,
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("feature 2.3 — AnthropicLLMAdapter reporta o consumo", () => {
  it("@spec:AC-2.3.1 os quatro tipos de token vão em colunas próprias, sem soma", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        respostaComUso({
          input_tokens: 1_000,
          output_tokens: 200,
          cache_creation_input_tokens: 400,
          cache_read_input_tokens: 5_000,
        }),
      ),
    );
    const sink = coletor();

    await new AnthropicLLMAdapter({
      apiKey: "sk-ant-teste",
      model: MODELO,
      usage: contexto(sink),
    }).structure({ kind: "texto", transcript: "t" });

    expect(sink.linhas).toHaveLength(1);
    const linha = sink.linhas[0]!;
    expect(linha.provider).toBe("anthropic");
    expect(linha.model).toBe(MODELO);
    expect(linha.kind).toBe("ai_import");
    expect(linha.refId).toBe("imported-1");
    expect(linha.inputTokens).toBe(1_000);
    expect(linha.outputTokens).toBe(200);
    expect(linha.cacheWriteTokens).toBe(400);
    expect(linha.cacheReadTokens).toBe(5_000);
    /*
     * À mão: 1.000×15.000.000 + 200×75.000.000 + 400×18.750.000 + 5.000×1.500.000
     * = 15×10⁹ + 15×10⁹ + 7,5×10⁹ + 7,5×10⁹ = 45×10⁹ ⇒ 45.000 micros (R$ 0,045).
     */
    expect(linha.costMicros).toBe(45_000);
  });

  it("@spec:AC-2.3.1 campos de cache nulos viram 0 — o SDK os declara `number | null`", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        respostaComUso({
          input_tokens: 1_000,
          output_tokens: 200,
          cache_creation_input_tokens: null,
          cache_read_input_tokens: null,
        }),
      ),
    );
    const sink = coletor();

    await new AnthropicLLMAdapter({
      apiKey: "sk-ant-teste",
      model: MODELO,
      usage: contexto(sink),
    }).structure({ kind: "texto", transcript: "t" });

    expect(sink.linhas[0]?.cacheWriteTokens).toBe(0);
    expect(sink.linhas[0]?.cacheReadTokens).toBe(0);
    // 1.000×15.000.000 + 200×75.000.000 = 30×10⁹ ⇒ 30.000 micros.
    expect(sink.linhas[0]?.costMicros).toBe(30_000);
  });

  it("@spec:AC-2.3.3 sem contexto, o adapter segue como antes e nada é gravado", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => respostaComUso({ input_tokens: 1_000, output_tokens: 200 })),
    );

    const resultado = await new AnthropicLLMAdapter({
      apiKey: "sk-ant-teste",
      model: MODELO,
    }).structure({ kind: "texto", transcript: "t" });

    expect(resultado.queixaPrincipal).toBe("dor de cabeça");
    expect(info).toHaveBeenCalledWith(
      `[llm:usage] provider=anthropic model=${MODELO} kind=texto tokens=1200`,
    );
  });
});
