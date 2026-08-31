import type { NovoConsumoDeIa } from "@repo/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { noopUsageSink, reportarConsumo, type UsageSinkPort } from "./usage-sink";

/**
 * SABOTAGEM DO SINK DE CONSUMO (SPEC-ASSISTENTE-IA, 2.2 — AC-2.2.4).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE SE PROVA AQUI
 *
 * Que a gravação do consumo é telemetria, não etapa do fluxo. A chamada de IA
 * já aconteceu e já custou dinheiro; derrubá-la depois do fato não devolve
 * nada, não apaga a linha da fatura do provedor, e ainda perde o trabalho que
 * o usuário estava esperando — troca-se um prejuízo por dois.
 *
 * O dublê é um sink que RECUSA a escrita. Neste nível não há banco: o que se
 * prova é que quem chama o sink não propaga a exceção — em promessa rejeitada
 * E em `throw` síncrono, que são caminhos diferentes no `try`.
 *
 * ⚠️ E prova-se também o outro lado: a falha é REGISTRADA. Um `catch` mudo
 * faria o painel de custo mentir para baixo em silêncio, que é exatamente o
 * defeito que esta SPEC existe para fechar.
 */

const consumo: NovoConsumoDeIa = {
  tenantId: "tnt_1",
  kind: "assistant",
  provider: "gemini",
  model: "gemini-2.5-flash",
  refId: "msg_1",
  inputTokens: 12_000,
  outputTokens: 800,
  cacheWriteTokens: 0,
  cacheReadTokens: 0,
  thinkingTokens: 0,
  costMicros: 39_600,
  priceRuleId: "p_ago",
  period: "2026-08",
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("reportarConsumo", () => {
  it("entrega a linha ao sink quando tudo funciona @spec:AC-2.2.4", async () => {
    const record = vi.fn<(c: NovoConsumoDeIa) => Promise<void>>().mockResolvedValue();
    await reportarConsumo({ record }, consumo);
    expect(record).toHaveBeenCalledTimes(1);
    expect(record.mock.calls[0]?.[0]).toEqual(consumo);
  });

  /**
   * ☠️ O TESTE DE SABOTAGEM: o sink recusa a escrita (banco fora do ar, tabela
   * sem grant, constraint nova) e a chamada de IA segue de pé.
   *
   * `resolves.toBeUndefined()` e não um `try/catch` no teste: o que importa é
   * que a promessa RESOLVE, porque é assim que o adapter a espera.
   */
  it("sink que rejeita não derruba quem chamou @spec:AC-2.2.4", async () => {
    const sink: UsageSinkPort = {
      record: () => Promise.reject(new Error("insert recusado")),
    };
    const onErro = vi.fn();
    await expect(reportarConsumo(sink, consumo, { onErro })).resolves.toBeUndefined();
    expect(onErro).toHaveBeenCalledTimes(1);
  });

  /**
   * ⚠️ O `throw` SÍNCRONO é outro caminho: o sink estoura ANTES de devolver
   * promessa nenhuma. Sem o `await` dentro do `try`, um dos dois escapa — e o
   * que escapa não é o mesmo em toda implementação.
   */
  it("sink que lança de forma síncrona também não derruba quem chamou @spec:AC-2.2.4", async () => {
    const sink = {
      record: () => {
        throw new Error("cliente não inicializado");
      },
    } as unknown as UsageSinkPort;
    const onErro = vi.fn();
    await expect(reportarConsumo(sink, consumo, { onErro })).resolves.toBeUndefined();
    expect(onErro).toHaveBeenCalledTimes(1);
  });

  /**
   * A falha precisa ficar VISÍVEL sem que ninguém tenha passado `onErro`, que é
   * como todo ponto de chamada de produção vai usar isto. O `console.error` é o
   * destino do logger em nível `error`.
   */
  it("sem onErro, a falha vai para o log em vez de sumir @spec:AC-2.2.4", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const sink: UsageSinkPort = { record: () => Promise.reject(new Error("insert recusado")) };

    await expect(reportarConsumo(sink, consumo)).resolves.toBeUndefined();
    /*
     * ⚠️ UMA linha, não duas. O sprint 3 trouxe o CONTADOR DE PERDAS e a
     * gravação recusada passou a ser contada por ele, que emite este mesmo
     * `error` com os mesmos campos mais o `tipo`. A mensagem mudou de
     * "falha ao gravar consumo de IA" para o nome do evento de perda; o que o
     * critério exige (a falha fica VISÍVEL sem `onErro`) continua valendo, e
     * agora ela é ALERTÁVEL por um nome estável.
     */
    expect(erro).toHaveBeenCalledTimes(1);
    expect(String(erro.mock.calls[0]?.[0])).toContain("linha_nao_gravada");
  });

  /**
   * Nenhuma rejeição pode sobrar pendurada: uma `unhandledRejection` derruba o
   * processo do worker inteiro em Node, que seria a mesma falha por outra porta.
   */
  it("não deixa rejeição não tratada para trás @spec:AC-2.2.4", async () => {
    const pendentes: unknown[] = [];
    const capturar = (motivo: unknown) => pendentes.push(motivo);
    process.on("unhandledRejection", capturar);
    try {
      const sink: UsageSinkPort = { record: () => Promise.reject(new Error("insert recusado")) };
      await reportarConsumo(sink, consumo, { onErro: () => {} });
      await new Promise((r) => setTimeout(r, 10));
    } finally {
      process.off("unhandledRejection", capturar);
    }
    expect(pendentes).toEqual([]);
  });

  /** Sink ausente é caminho legítimo (stub, teste, script sem banco), não erro. */
  it("sink ausente não é erro @spec:AC-2.2.4", async () => {
    await expect(reportarConsumo(null, consumo)).resolves.toBeUndefined();
    await expect(reportarConsumo(undefined, consumo)).resolves.toBeUndefined();
    await expect(reportarConsumo(noopUsageSink, consumo)).resolves.toBeUndefined();
  });
});
