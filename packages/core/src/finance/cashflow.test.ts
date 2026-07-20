import { describe, expect, it } from "vitest";
import {
  accountBalance,
  aggregateDaily,
  aggregateMonthly,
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
