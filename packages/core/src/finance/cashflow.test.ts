import { describe, expect, it } from "vitest";
import {
  accountBalance,
  aggregateDaily,
  aggregateMonthly,
  cashflowTotals,
  realizedResultCents,
  rollupCashflow,
  type LedgerEntry,
} from "./cashflow";

const entry = (partial: Partial<LedgerEntry>): LedgerEntry => ({
  type: "RECEITA",
  status: "REALIZADO",
  amountCents: 10_000,
  feeCents: 0,
  dueDate: new Date(2026, 6, 10),
  paidAt: new Date(2026, 6, 10),
  accountId: null,
  ...partial,
});

describe("aggregateDaily", () => {
  const from = new Date(2026, 6, 1);
  const to = new Date(2026, 6, 5);

  it("separa previsto de realizado e acumula só o realizado", () => {
    const entries: LedgerEntry[] = [
      entry({ paidAt: new Date(2026, 6, 1), amountCents: 20_000 }),
      entry({
        type: "DESPESA",
        paidAt: new Date(2026, 6, 2),
        amountCents: 5_000,
      }),
      entry({
        status: "PREVISTO",
        paidAt: null,
        dueDate: new Date(2026, 6, 3),
        amountCents: 7_000,
      }),
    ];
    const points = aggregateDaily(entries, from, to, 1_000);
    expect(points).toHaveLength(5);
    expect(points[0]).toMatchObject({
      date: "2026-07-01",
      realizadoInCents: 20_000,
      accumulatedCents: 21_000,
    });
    expect(points[1]).toMatchObject({
      realizadoOutCents: 5_000,
      accumulatedCents: 16_000,
    });
    // Previsto aparece no bucket mas não move o acumulado realizado.
    expect(points[2]).toMatchObject({
      previstoInCents: 7_000,
      accumulatedCents: 16_000,
    });
    expect(points[4]?.accumulatedCents).toBe(16_000);
  });

  it("receita realizada entra líquida de taxa (amount - fee)", () => {
    const points = aggregateDaily(
      [entry({ paidAt: new Date(2026, 6, 1), amountCents: 10_000, feeCents: 349 })],
      from,
      to,
    );
    expect(points[0]?.realizadoInCents).toBe(9_651);
  });

  it("ignora transferências no consolidado e datas fora do período", () => {
    const points = aggregateDaily(
      [
        entry({ type: "TRANSFERENCIA", amountCents: -5_000, paidAt: new Date(2026, 6, 2) }),
        entry({ type: "TRANSFERENCIA", amountCents: 5_000, paidAt: new Date(2026, 6, 2) }),
        entry({ paidAt: new Date(2026, 7, 1) }), // fora do período
      ],
      from,
      to,
    );
    expect(points.every((p) => p.realizadoInCents === 0 && p.realizadoOutCents === 0)).toBe(
      true,
    );
  });
});

describe("aggregateMonthly", () => {
  it("cobre os N meses terminando no mês de referência, com resultado", () => {
    const entries: LedgerEntry[] = [
      entry({ paidAt: new Date(2026, 5, 10), amountCents: 40_000 }),
      entry({ type: "DESPESA", paidAt: new Date(2026, 5, 20), amountCents: 15_000 }),
      entry({
        status: "PREVISTO",
        paidAt: null,
        dueDate: new Date(2026, 6, 5),
        amountCents: 9_000,
      }),
    ];
    const months = aggregateMonthly(entries, new Date(2026, 6, 15), 12);
    expect(months).toHaveLength(12);
    expect(months[0]?.month).toBe("2025-08");
    expect(months[11]?.month).toBe("2026-07");
    const junho = months.find((m) => m.month === "2026-06");
    expect(junho).toMatchObject({
      realizadoInCents: 40_000,
      realizadoOutCents: 15_000,
      resultCents: 25_000,
    });
    expect(months[11]).toMatchObject({ previstoInCents: 9_000, resultCents: 0 });
  });
});

describe("cashflowTotals", () => {
  const from = new Date(2026, 6, 1);
  const to = new Date(2026, 6, 5);

  it("soma a série que o gráfico desenha, separando previsto de realizado", () => {
    const points = aggregateDaily(
      [
        entry({ paidAt: new Date(2026, 6, 1), amountCents: 30_000 }),
        entry({ paidAt: new Date(2026, 6, 2), amountCents: 20_000, feeCents: 2_000 }),
        entry({
          type: "DESPESA",
          paidAt: new Date(2026, 6, 3),
          amountCents: 12_000,
        }),
        entry({
          status: "PREVISTO",
          paidAt: null,
          dueDate: new Date(2026, 6, 4),
          amountCents: 8_000,
        }),
        entry({
          type: "DESPESA",
          status: "PREVISTO",
          paidAt: null,
          dueDate: new Date(2026, 6, 5),
          amountCents: 5_000,
        }),
      ],
      from,
      to,
      100_000,
    );

    expect(cashflowTotals(points)).toEqual({
      realizadoInCents: 48_000, // 30.000 + (20.000 - 2.000 de taxa)
      realizadoOutCents: 12_000,
      previstoInCents: 8_000,
      previstoOutCents: 5_000,
      resultCents: 36_000,
      projectedResultCents: 39_000, // 36.000 + 8.000 - 5.000
      closingCents: 136_000, // abertura 100.000 + resultado realizado
    });
  });

  it("o total bate com o último ponto da série (não recalcula por fora)", () => {
    // Se um dia isto falhar, a manchete estará contando uma história e o
    // desenho logo abaixo outra.
    const points = aggregateDaily(
      [entry({ paidAt: new Date(2026, 6, 2), amountCents: 7_500 })],
      from,
      to,
      2_500,
    );
    const totals = cashflowTotals(points);
    expect(totals.closingCents).toBe(points.at(-1)?.accumulatedCents);
    expect(totals.closingCents).toBe(10_000);
  });

  it("período sem movimento fecha em zero em vez de estourar", () => {
    expect(cashflowTotals([])).toMatchObject({
      resultCents: 0,
      projectedResultCents: 0,
      closingCents: 0,
    });
  });

  it("resultado negativo é preservado (mês no vermelho existe)", () => {
    const points = aggregateDaily(
      [
        entry({ paidAt: new Date(2026, 6, 1), amountCents: 10_000 }),
        entry({
          type: "DESPESA",
          paidAt: new Date(2026, 6, 2),
          amountCents: 25_000,
        }),
      ],
      from,
      to,
      0,
    );
    expect(cashflowTotals(points).resultCents).toBe(-15_000);
  });
});

describe("rollupCashflow", () => {
  const from = new Date(2026, 6, 1);
  const to = new Date(2026, 6, 14); // 14 dias = 2 blocos de 7 cheios

  const serie = () =>
    aggregateDaily(
      [
        entry({ paidAt: new Date(2026, 6, 2), amountCents: 10_000 }),
        entry({ paidAt: new Date(2026, 6, 5), amountCents: 6_000 }),
        entry({ type: "DESPESA", paidAt: new Date(2026, 6, 6), amountCents: 4_000 }),
        entry({ paidAt: new Date(2026, 6, 9), amountCents: 20_000 }),
        entry({
          status: "PREVISTO",
          paidAt: null,
          dueDate: new Date(2026, 6, 12),
          amountCents: 3_000,
        }),
      ],
      from,
      to,
      50_000,
    );

  it("soma os FLUXOS do bloco e marca o intervalo de datas", () => {
    const blocos = rollupCashflow(serie(), 7);
    expect(blocos).toHaveLength(2);
    expect(blocos[0]).toMatchObject({
      date: "2026-07-01",
      endDate: "2026-07-07",
      realizadoInCents: 16_000, // 10.000 + 6.000
      realizadoOutCents: 4_000,
    });
    expect(blocos[1]).toMatchObject({
      date: "2026-07-08",
      endDate: "2026-07-14",
      realizadoInCents: 20_000,
      previstoInCents: 3_000,
    });
  });

  it("saldo acumulado do bloco é o do ÚLTIMO dia, nunca a soma", () => {
    /*
     * O erro clássico de agrupar série temporal. Saldo é ESTOQUE: somar os
     * saldos diários de uma semana devolveria sete vezes o dinheiro que a
     * clínica tem. Aqui o saldo do bloco tem que ser exatamente o mesmo do
     * último dia da série diária correspondente.
     */
    const diaria = serie();
    const blocos = rollupCashflow(diaria, 7);
    expect(blocos[0]!.accumulatedCents).toBe(diaria[6]!.accumulatedCents);
    expect(blocos[1]!.accumulatedCents).toBe(diaria[13]!.accumulatedCents);

    const somaIngenua = diaria.slice(0, 7).reduce((s, p) => s + p.accumulatedCents, 0);
    expect(blocos[0]!.accumulatedCents).not.toBe(somaIngenua);
  });

  it("o total do período não muda ao agrupar", () => {
    // É a garantia que separa "reduzir densidade" de "perder dado".
    const diaria = serie();
    const agrupada = rollupCashflow(diaria, 7);
    expect(cashflowTotals(agrupada)).toEqual(cashflowTotals(diaria));
  });

  it("último bloco parcial não vira intervalo falso", () => {
    // 14 dias em blocos de 5: 5 + 5 + 4. O terceiro ainda é intervalo; um
    // bloco de UM dia só não pode anunciar "1 jul a 1 jul".
    const blocos = rollupCashflow(serie(), 5);
    expect(blocos).toHaveLength(3);
    expect(blocos[2]).toMatchObject({ date: "2026-07-11", endDate: "2026-07-14" });

    const deUmDia = rollupCashflow(serie().slice(0, 1), 7);
    expect(deUmDia[0]!.endDate).toBeUndefined();
  });

  it("size <= 1 devolve a série intacta", () => {
    const diaria = serie();
    expect(rollupCashflow(diaria, 1)).toEqual(diaria);
    expect(rollupCashflow([], 7)).toEqual([]);
  });
});

describe("accountBalance", () => {
  it("saldo = inicial + receitas líquidas - despesas +/- transferências", () => {
    const balance = accountBalance(50_000, [
      entry({ amountCents: 30_000, feeCents: 1_000 }), // +29_000
      entry({ type: "DESPESA", amountCents: 10_000 }), // -10_000
      entry({ type: "TRANSFERENCIA", amountCents: -5_000 }), // saída
      entry({ type: "TRANSFERENCIA", amountCents: 2_000 }), // entrada
      entry({ status: "PREVISTO", paidAt: null, amountCents: 99_000 }), // ignora
    ]);
    expect(balance).toBe(50_000 + 29_000 - 10_000 - 5_000 + 2_000);
  });
});

describe("realizedResultCents — caixa do dia (KPI Início)", () => {
  it("entradas líquidas de taxa menos saídas realizadas", () => {
    const net = realizedResultCents([
      entry({ amountCents: 30_000, feeCents: 1_000 }), // +29_000 (líquido)
      entry({ type: "DESPESA", amountCents: 10_000 }), // -10_000
    ]);
    expect(net).toBe(29_000 - 10_000);
  });

  it("ignora previsto e transferência (não é movimento de caixa do dia)", () => {
    const net = realizedResultCents([
      entry({ amountCents: 20_000 }), // +20_000
      entry({ status: "PREVISTO", paidAt: null, amountCents: 99_000 }), // ignora
      entry({ type: "TRANSFERENCIA", amountCents: -5_000 }), // ignora
      entry({ type: "TRANSFERENCIA", amountCents: 7_000 }), // ignora
    ]);
    expect(net).toBe(20_000);
  });

  it("fecha negativo quando as saídas superam as entradas", () => {
    const net = realizedResultCents([
      entry({ amountCents: 5_000 }), // +5_000
      entry({ type: "DESPESA", amountCents: 8_000 }), // -8_000
    ]);
    expect(net).toBe(-3_000);
  });

  it("dia sem lançamento realizado fecha em zero", () => {
    expect(realizedResultCents([])).toBe(0);
  });
});
