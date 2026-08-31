import { beforeEach, describe, expect, it, vi } from "vitest";
import { recordLlmUsage } from "../adapters/prompt";
import {
  contarPerda,
  lerPerdas,
  reportarChamadaDeIa,
  reportarConsumo,
  zerarPerdas,
  type AiCallContext,
  type UsageSinkPort,
} from "./usage-sink";

/**
 * O CONTADOR DE PERDAS (escopo acrescentado ao sprint 3 no fechamento do 2).
 *
 * Origem: 🟡 F4/F5 da 1ª rodada e 🔵 N6 da 2ª do gate `testar-sistema:falhas`.
 *
 * ☠️ O TESTE QUE IMPORTA É O TERCEIRO. Os outros dois cobrem caminhos que já
 * faziam algum barulho; o terceiro cobre o que não fazia nenhum, e que é
 * justamente o modo de falha realista: o provedor para de mandar o bloco de
 * uso numa atualização de API, o custo medido cai a quase zero e ninguém sabe.
 */

const sinkOk: UsageSinkPort = { record: () => Promise.resolve() };
const sinkQuebrado: UsageSinkPort = {
  record: () => Promise.reject(new Error("sem grant de INSERT")),
};

const contexto = (sink: UsageSinkPort | null): AiCallContext => ({
  kind: "assistant",
  tenantId: "t1",
  refId: "msg1",
  sink,
  precos: async () => [],
});

beforeEach(() => {
  zerarPerdas();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});

describe("contador de perdas de medição", () => {
  it("começa zerado e conta cada tipo separado", () => {
    expect(lerPerdas()).toEqual({ chamada_nao_medida: 0, linha_nao_gravada: 0 });
    contarPerda("chamada_nao_medida", { kind: "scribe" });
    contarPerda("chamada_nao_medida", { kind: "scribe" });
    contarPerda("linha_nao_gravada", { kind: "scribe" });
    expect(lerPerdas()).toEqual({ chamada_nao_medida: 2, linha_nao_gravada: 1 });
  });

  it("linha que o banco recusou entra como linha_nao_gravada", async () => {
    await reportarConsumo(sinkQuebrado, {
      tenantId: "t1",
      kind: "assistant",
      refId: "msg1",
      provider: "gemini",
      model: "gemini-3.5-flash-lite",
      period: "2026-08",
      costMicros: 1994,
      inputTokens: 323,
      outputTokens: 115,
      cacheWriteTokens: 0,
      cacheReadTokens: 0,
      thinkingTokens: 0,
      priceRuleId: null,
    });

    expect(lerPerdas().linha_nao_gravada).toBe(1);
    // A exceção continua morrendo aqui: a chamada de IA já custou dinheiro.
    expect(lerPerdas().chamada_nao_medida).toBe(0);
  });

  it("resposta 200 com bloco de uso VAZIO entra como chamada_nao_medida", async () => {
    // Nenhum dos quatro campos de token veio: houve chamada, não houve contagem.
    await reportarChamadaDeIa(contexto(sinkOk), {
      provider: "gemini",
      model: "gemini-3.5-flash-lite",
      em: new Date("2026-08-21T12:00:00Z"),
    });
    expect(lerPerdas().chamada_nao_medida).toBe(1);
  });

  it("☠️ resposta 200 SEM bloco de uso deixa de ser silêncio total @spec:N6", async () => {
    /*
     * ESTE É O CAMINHO DA 🔵 N6. Antes, `recordLlmUsage` saía no
     * `if (!info.detalhe) return` e não emitia NADA: nem log, nem contador, nem
     * linha. O rastro era um `console.info` que não distingue "não gastou" de
     * "gastou e ninguém contou".
     */
    await recordLlmUsage({
      provider: "gemini",
      model: "gemini-3.5-flash-lite",
      kind: "assistant",
      usage: contexto(sinkOk),
      detalhe: null,
    });

    expect(lerPerdas().chamada_nao_medida).toBe(1);
  });

  it("adapter SEM contexto de consumo não conta perda nenhuma", async () => {
    /*
     * ⚠️ A DISTINÇÃO QUE NÃO PODE SE PERDER: "ninguém pediu para medir" não é
     * perda. Todo adapter construído sem contexto continua exatamente como era
     * (AC-2.3.3), e contá-lo encheria o contador de ruído que não é defeito —
     * um contador que grita sempre é um contador que ninguém lê.
     */
    await recordLlmUsage({
      provider: "gemini",
      model: "gemini-3.5-flash-lite",
      kind: "scribe",
      usage: null,
      detalhe: null,
    });
    await reportarChamadaDeIa(null, {
      provider: "gemini",
      model: "gemini-3.5-flash-lite",
      em: new Date("2026-08-21T12:00:00Z"),
    });
    await reportarConsumo(null, {
      tenantId: "t1",
      kind: "scribe",
      refId: null,
      provider: "gemini",
      model: "m",
      period: "2026-08",
      costMicros: 0,
      inputTokens: 1,
      outputTokens: 1,
      cacheWriteTokens: 0,
      cacheReadTokens: 0,
      thinkingTokens: 0,
      priceRuleId: null,
    });

    expect(lerPerdas()).toEqual({ chamada_nao_medida: 0, linha_nao_gravada: 0 });
  });

  it("toda perda faz barulho de ERRO, não de aviso", () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    contarPerda("chamada_nao_medida", { kind: "assistant", provider: "gemini" });
    /*
     * `error` e não `warn`: a série é append-only (D111 + o muro da B385), e
     * linha que não entrou não se corrige depois, só se explica. Aviso de
     * rotina é o nível que ninguém alerta.
     */
    expect(erro).toHaveBeenCalled();
  });
});
