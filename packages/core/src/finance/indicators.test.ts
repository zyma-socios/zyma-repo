import { describe, expect, it } from "vitest";
import {
  computeAging,
  computeAverageTicket,
  computeBreakEven,
  computeVariation,
} from "./indicators";

describe("computeBreakEven", () => {
  it("quantas consultas cobrem o custo fixo", () => {
    const r = computeBreakEven({
      fixedCostCents: 1_000_000, // R$ 10.000
      averageTicketCents: 20_000, // R$ 200
      consultationsDone: 10,
    });
    expect(r.consultationsNeeded).toBe(50);
    expect(r.remaining).toBe(40);
    expect(r.covered).toBe(false);
  });

  it("arredonda para cima: consulta e unidade inteira", () => {
    const r = computeBreakEven({
      fixedCostCents: 100_000,
      averageTicketCents: 30_000,
      consultationsDone: 0,
    });
    expect(r.consultationsNeeded).toBe(4); // 3,33 -> 4
  });

  it("repasse reduz a contribuição de cada consulta", () => {
    // 50% da receita vai para repasse: cada consulta contribui com metade.
    const r = computeBreakEven({
      fixedCostCents: 1_000_000,
      averageTicketCents: 20_000,
      consultationsDone: 0,
      payoutCents: 50_000,
      realizedRevenueCents: 100_000,
    });
    expect(r.consultationsNeeded).toBe(100);
  });

  it("marca coberto quando ja atingiu o alvo", () => {
    const r = computeBreakEven({
      fixedCostCents: 100_000,
      averageTicketCents: 50_000,
      consultationsDone: 3,
    });
    expect(r.consultationsNeeded).toBe(2);
    expect(r.covered).toBe(true);
    expect(r.remaining).toBe(0);
  });

  it("sem ticket medio nao inventa alvo", () => {
    const r = computeBreakEven({
      fixedCostCents: 500_000,
      averageTicketCents: 0,
      consultationsDone: 0,
    });
    expect(r.consultationsNeeded).toBeNull();
  });
});

describe("computeAverageTicket", () => {
  it("media das receitas realizadas", () => {
    expect(computeAverageTicket([10_000, 20_000, 30_000]).averageCents).toBe(20_000);
  });

  it("lista vazia nao divide por zero", () => {
    const r = computeAverageTicket([]);
    expect(r.averageCents).toBe(0);
    expect(r.count).toBe(0);
  });
});

describe("computeAging", () => {
  const ref = new Date("2026-08-31T12:00:00");
  const d = (iso: string) => new Date(iso);

  it("separa por faixa de atraso", () => {
    const r = computeAging(
      [
        { id: "futuro", dueDate: d("2026-09-10T00:00:00"), amountCents: 100 },
        { id: "hoje", dueDate: d("2026-08-31T00:00:00"), amountCents: 200 },
        { id: "d15", dueDate: d("2026-08-16T00:00:00"), amountCents: 300 },
        { id: "d45", dueDate: d("2026-07-17T00:00:00"), amountCents: 400 },
        { id: "d90", dueDate: d("2026-06-02T00:00:00"), amountCents: 500 },
      ],
      ref,
    );
    expect(r.buckets.a_vencer.ids).toEqual(["futuro", "hoje"]);
    expect(r.buckets.ate_30.ids).toEqual(["d15"]);
    expect(r.buckets.de_31_a_60.ids).toEqual(["d45"]);
    expect(r.buckets.acima_60.ids).toEqual(["d90"]);
  });

  it("vencido hoje ainda conta como a vencer", () => {
    const r = computeAging(
      [{ id: "x", dueDate: d("2026-08-31T23:00:00"), amountCents: 100 }],
      ref,
    );
    expect(r.buckets.a_vencer.count).toBe(1);
    expect(r.overdueCents).toBe(0);
  });

  it("soma total e vencido", () => {
    const r = computeAging(
      [
        { id: "a", dueDate: d("2026-09-05T00:00:00"), amountCents: 1_000 },
        { id: "b", dueDate: d("2026-08-01T00:00:00"), amountCents: 2_000 },
      ],
      ref,
    );
    expect(r.totalCents).toBe(3_000);
    expect(r.overdueCents).toBe(2_000);
  });
});

describe("computeVariation", () => {
  it("calcula delta e percentual", () => {
    const r = computeVariation(150, 100);
    expect(r.deltaCents).toBe(50);
    expect(r.percent).toBeCloseTo(50);
  });

  it("queda vira percentual negativo", () => {
    expect(computeVariation(80, 100).percent).toBeCloseTo(-20);
  });

  /** Crescer a partir do zero não tem percentual honesto. */
  it("base zero devolve percent null, nao infinito", () => {
    const r = computeVariation(500, 0);
    expect(r.percent).toBeNull();
    expect(r.deltaCents).toBe(500);
  });
});
