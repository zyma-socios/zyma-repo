import { describe, expect, it } from "vitest";
import { READ_TOOLS } from "@repo/contracts";
import { StubAssistantAdapter } from "./stub-assistant";

/**
 * O stub roteirável — a bancada dos sprints 3 a 6.
 *
 * Sem ele, testar o laço, as propostas e a interface dependeria de o modelo
 * resolver chamar a ferramenta certa naquele dia. Determinismo aqui é o que
 * torna aqueles testes possíveis.
 */

const TOOLS = [...READ_TOOLS];
const PEDIDO = { system: "prefixo", messages: [], tools: TOOLS } as const;

describe("StubAssistantAdapter", () => {
  it("produz EXATAMENTE a sequência do roteiro @spec:AC-1.3.1", async () => {
    const stub = new StubAssistantAdapter({
      script: [{ tool: "resumo_da_agenda" }, { text: "Amanhã são 4 consultas." }],
    });

    const primeiro = await stub.converse(PEDIDO);
    expect(primeiro.stopReason).toBe("tool_use");
    expect(primeiro.toolCalls.map((c) => c.name)).toEqual(["resumo_da_agenda"]);
    expect(primeiro.text).toBe("");

    const segundo = await stub.converse(PEDIDO);
    expect(segundo.stopReason).toBe("end");
    expect(segundo.text).toBe("Amanhã são 4 consultas.");
    expect(segundo.toolCalls).toEqual([]);
  });

  it("um passo por CHAMADA ao port, não por mensagem do usuário @spec:AC-1.3.1", async () => {
    const stub = new StubAssistantAdapter({ script: [{ text: "a" }, { text: "b" }] });
    expect(stub.consumedSteps).toBe(0);
    await stub.converse(PEDIDO);
    expect(stub.consumedSteps).toBe(1);
    await stub.converse(PEDIDO);
    expect(stub.consumedSteps).toBe(2);
  });

  it("passa os argumentos do roteiro adiante, intactos @spec:AC-1.3.1", async () => {
    const args = { de: "2026-08-18", ate: "2026-08-18", profissionalId: null };
    const stub = new StubAssistantAdapter({ script: [{ tool: "resumo_da_agenda", args }] });
    const turno = await stub.converse(PEDIDO);
    expect(turno.toolCalls[0]!.args).toEqual(args);
    // O stub NÃO valida: quem valida é o laço, com o Zod do catálogo. Validar
    // aqui esconderia justamente o caminho que o teste do laço precisa exercer.
    expect(turno.toolCalls[0]!.error).toBeNull();
  });

  it("roteiro esgotado devolve resposta determinística, não lixo @spec:AC-1.3.1", async () => {
    const stub = new StubAssistantAdapter({ script: [{ text: "único" }] });
    await stub.converse(PEDIDO);
    const depois = await stub.converse(PEDIDO);
    const maisDepois = await stub.converse(PEDIDO);
    expect(depois.text).toBe(maisDepois.text);
    expect(depois.stopReason).toBe("end");
  });

  it("sem roteiro nenhum, responde sem quebrar — é o ASSISTANT_ADAPTER=stub cru @spec:AC-1.3.1", async () => {
    const turno = await new StubAssistantAdapter().converse(PEDIDO);
    expect(turno.text.length).toBeGreaterThan(0);
    expect(turno.stopReason).toBe("end");
  });

  it("roteiro que pede ferramenta ausente do payload FALHA barulhento @spec:AC-1.3.1", async () => {
    /*
     * Um teste que pedisse `resumo_financeiro` a uma SECRETARIA precisa falhar,
     * e não fabricar uma chamada que o filtro por papel (D102) jamais deixaria
     * acontecer. Stub silencioso aqui viraria um sprint 3 verde e errado.
     */
    const stub = new StubAssistantAdapter({ script: [{ tool: "resumo_financeiro" }] });
    await expect(
      stub.converse({
        system: "p",
        messages: [],
        tools: TOOLS.filter((t) => t.name !== "resumo_financeiro"),
      }),
    ).rejects.toThrow(/resumo_financeiro/);
  });

  it("não inventa consumo: o custo do stub é zero em todos os contadores @spec:AC-1.3.1", async () => {
    const turno = await new StubAssistantAdapter().converse(PEDIDO);
    expect(turno.usage).toEqual({
      provider: "stub",
      model: "stub",
      inputTokens: 0,
      outputTokens: 0,
      cacheWriteTokens: 0,
      cacheReadTokens: 0,
    });
  });
});
