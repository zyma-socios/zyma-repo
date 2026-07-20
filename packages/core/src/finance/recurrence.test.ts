import { describe, expect, it } from "vitest";
import { expandMonthlyRecurrence } from "./recurrence";

describe("expandMonthlyRecurrence", () => {
  it("gera a série mensal completa a partir da âncora", () => {
    const dates = expandMonthlyRecurrence({
      anchor: new Date(2026, 6, 5), // 05/07/2026
      months: 3,
    });
    expect(dates.map((d) => [d.getMonth(), d.getDate()])).toEqual([
      [6, 5],
      [7, 5],
      [8, 5],
    ]);
  });

  it("não duplica meses já materializados (idempotente)", () => {
    const anchor = new Date(2026, 6, 5);
    const first = expandMonthlyRecurrence({ anchor, months: 4 });
    // Rodar de novo com TODOS os existentes → nada novo.
    expect(
      expandMonthlyRecurrence({ anchor, months: 4, existing: first }),
    ).toEqual([]);
    // Com só os 2 primeiros existentes → devolve apenas os 2 que faltam.
    const missing = expandMonthlyRecurrence({
      anchor,
      months: 4,
      existing: first.slice(0, 2),
    });
    expect(missing.map((d) => d.getMonth())).toEqual([8, 9]);
  });

  it("clamp de fim de mês na série (31/01 → 28/02 → 31/03)", () => {
    const dates = expandMonthlyRecurrence({
      anchor: new Date(2026, 0, 31),
      months: 3,
    });
    expect(dates.map((d) => [d.getMonth(), d.getDate()])).toEqual([
      [0, 31],
      [1, 28],
      [2, 31],
    ]);
  });

  it("rejeita quantidade inválida", () => {
    expect(() =>
      expandMonthlyRecurrence({ anchor: new Date(), months: 0 }),
    ).toThrow();
  });
});
