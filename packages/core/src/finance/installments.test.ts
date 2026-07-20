import { describe, expect, it } from "vitest";
import { addMonthsClamped, buildInstallments } from "./installments";

describe("buildInstallments", () => {
  it("divide igualmente e a última parcela absorve o resto", () => {
    const parts = buildInstallments({
      totalCents: 10_000,
      count: 3,
      firstDueDate: new Date(2026, 0, 10),
    });
    expect(parts.map((p) => p.amountCents)).toEqual([3333, 3333, 3334]);
    expect(parts.reduce((s, p) => s + p.amountCents, 0)).toBe(10_000);
    expect(parts.map((p) => p.index)).toEqual([1, 2, 3]);
    expect(parts.every((p) => p.count === 3)).toBe(true);
  });

  it("soma sempre bate com o total (propriedade em vários cenários)", () => {
    for (const total of [1, 99, 101, 35_000, 123_457]) {
      for (const count of [1, 2, 3, 7, 12, 48]) {
        const parts = buildInstallments({
          totalCents: total,
          count,
          firstDueDate: new Date(2026, 5, 15),
        });
        expect(parts.reduce((s, p) => s + p.amountCents, 0)).toBe(total);
        expect(parts).toHaveLength(count);
      }
    }
  });

  it("datas avançam mês a mês com clamp no fim do mês (31/01 → 28/02)", () => {
    const parts = buildInstallments({
      totalCents: 30_000,
      count: 4,
      firstDueDate: new Date(2026, 0, 31), // 31/01/2026
    });
    expect(parts.map((p) => [p.dueDate.getMonth(), p.dueDate.getDate()])).toEqual([
      [0, 31], // 31/01
      [1, 28], // 28/02 (2026 não é bissexto)
      [2, 31], // 31/03
      [3, 30], // 30/04
    ]);
  });

  it("rejeita total ou quantidade inválidos", () => {
    expect(() =>
      buildInstallments({ totalCents: 0, count: 2, firstDueDate: new Date() }),
    ).toThrow();
    expect(() =>
      buildInstallments({ totalCents: 100, count: 0, firstDueDate: new Date() }),
    ).toThrow();
  });
});

describe("addMonthsClamped", () => {
  it("preserva o dia quando o mês destino comporta", () => {
    const d = addMonthsClamped(new Date(2026, 0, 15), 1);
    expect([d.getMonth(), d.getDate()]).toEqual([1, 15]);
  });

  it("atravessa a virada do ano", () => {
    const d = addMonthsClamped(new Date(2026, 10, 30), 3);
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2027, 1, 28]);
  });
});
