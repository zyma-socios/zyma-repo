import { describe, expect, it } from "vitest";
import { computePayout } from "./payout";

const items = [
  { amountCents: 30_000, feeCents: 0 }, // pix
  { amountCents: 20_000, feeCents: 698 }, // cartão 3,49%
  { amountCents: 50_000, feeCents: 1_745 }, // cartão 3,49%
];

describe("computePayout", () => {
  it("percentual sobre a base BRUTA ignora taxas", () => {
    const r = computePayout(
      { mode: "PERCENTUAL", percentBps: 6000, base: "BRUTO" },
      items,
    );
    expect(r.grossCents).toBe(100_000);
    expect(r.netCents).toBe(97_557);
    expect(r.baseCents).toBe(100_000);
    expect(r.payoutCents).toBe(60_000);
  });

  it("percentual sobre a base LÍQUIDA desconta a taxa de cartão", () => {
    const r = computePayout(
      { mode: "PERCENTUAL", percentBps: 6000, base: "LIQUIDO" },
      items,
    );
    expect(r.baseCents).toBe(97_557);
    expect(r.payoutCents).toBe(Math.round(97_557 * 0.6)); // 58_534
  });

  it("fixo por consulta multiplica pela quantidade, independente da base", () => {
    const r = computePayout(
      { mode: "FIXO", fixedCents: 8_000, base: "BRUTO" },
      items,
    );
    expect(r.count).toBe(3);
    expect(r.payoutCents).toBe(24_000);
  });

  it("sem itens: repasse zero", () => {
    const r = computePayout(
      { mode: "PERCENTUAL", percentBps: 5000, base: "LIQUIDO" },
      [],
    );
    expect(r.payoutCents).toBe(0);
    expect(r.count).toBe(0);
  });

  it("arredonda meio centavo para o mais próximo", () => {
    const r = computePayout(
      { mode: "PERCENTUAL", percentBps: 3333, base: "BRUTO" },
      [{ amountCents: 101, feeCents: 0 }],
    );
    expect(r.payoutCents).toBe(34); // 33.66 → 34
  });

  it("regra sem valor definido é erro (configuração inválida)", () => {
    expect(() =>
      computePayout({ mode: "PERCENTUAL", base: "BRUTO" }, items),
    ).toThrow();
    expect(() => computePayout({ mode: "FIXO", base: "BRUTO" }, items)).toThrow();
  });
});
