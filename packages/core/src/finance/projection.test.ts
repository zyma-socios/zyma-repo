import { describe, expect, it } from "vitest";
import { projectClosing, projectPayout, projectRevenue } from "./projection";

const appt = (
  id: string,
  over: Partial<Parameters<typeof projectRevenue>[0]["appointments"][number]> = {},
) => ({
  id,
  startsAt: new Date("2026-08-10T14:00:00Z"),
  type: "ROTINA",
  status: "AGENDADO" as const,
  doctorId: "dr-a",
  ...over,
});

const PRICES = { ROTINA: 20_000, RETORNO: 10_000 };

describe("projectRevenue", () => {
  it("soma consultas futuras pelo preço do tipo", () => {
    const r = projectRevenue({
      appointments: [appt("1"), appt("2"), appt("3", { type: "RETORNO" })],
      priceByType: PRICES,
    });
    expect(r.projectedCents).toBe(50_000);
    expect(r.countedAppointments).toBe(3);
  });

  /**
   * O caso que o DoD exige: concluir consulta com preço já gera receita
   * PREVISTO no ledger (Épico 12). Se a projeção contasse de novo, a clínica
   * veria o dobro do que vai receber.
   */
  it("NÃO conta duas vezes consulta que já virou transação no ledger", () => {
    const appointments = [appt("1", { status: "CONCLUIDO" }), appt("2")];
    const semLedger = projectRevenue({ appointments, priceByType: PRICES });
    expect(semLedger.projectedCents).toBe(40_000);

    const comLedger = projectRevenue({
      appointments,
      priceByType: PRICES,
      ledgerAppointmentIds: ["1"],
    });
    expect(comLedger.projectedCents).toBe(20_000);
    expect(comLedger.alreadyInLedgerCount).toBe(1);
    expect(comLedger.countedAppointments).toBe(1);
  });

  it("cancelada some da projeção sozinha, sem estorno", () => {
    const r = projectRevenue({
      appointments: [appt("1"), appt("2", { status: "CANCELADO" })],
      priceByType: PRICES,
    });
    expect(r.projectedCents).toBe(20_000);
    expect(r.cancelledCount).toBe(1);
  });

  it("falta fica FORA da receita, mas é contada à parte", () => {
    const r = projectRevenue({
      appointments: [appt("1", { status: "FALTOU" }), appt("2")],
      priceByType: PRICES,
    });
    expect(r.projectedCents).toBe(20_000);
    expect(r.noShowCount).toBe(1);
    expect(r.countedAppointments).toBe(1);
  });

  it("consulta sem preço configurado é contada, NUNCA estimada", () => {
    const r = projectRevenue({
      appointments: [appt("1", { type: "PROCEDIMENTO" }), appt("2")],
      priceByType: PRICES,
    });
    expect(r.projectedCents).toBe(20_000); // só a que tem preço
    expect(r.withoutPriceCount).toBe(1);
    expect(r.countedAppointments).toBe(1);
  });

  it("agrupa por profissional para o repasse projetado", () => {
    const r = projectRevenue({
      appointments: [appt("1"), appt("2", { doctorId: "dr-b" }), appt("3")],
      priceByType: PRICES,
    });
    expect(r.byDoctorCents).toEqual({ "dr-a": 40_000, "dr-b": 20_000 });
  });
});

describe("projectPayout", () => {
  it("aplica percentual sobre o bruto projetado", () => {
    const r = projectPayout({
      byDoctorCents: { "dr-a": 100_000 },
      rulesByDoctor: {
        "dr-a": { mode: "PERCENTUAL", percentBps: 6000, base: "BRUTO" },
      },
    });
    expect(r.byDoctorCents["dr-a"]).toBe(60_000);
    expect(r.totalCents).toBe(60_000);
  });

  it("profissional sem regra não gera repasse", () => {
    const r = projectPayout({
      byDoctorCents: { "dr-a": 100_000, "dr-b": 50_000 },
      rulesByDoctor: {
        "dr-a": { mode: "PERCENTUAL", percentBps: 5000, base: "BRUTO" },
      },
    });
    expect(r.byDoctorCents["dr-b"]).toBeUndefined();
    expect(r.totalCents).toBe(50_000);
  });

  it("modo FIXO usa a contagem de consultas, não o valor", () => {
    const r = projectPayout({
      byDoctorCents: { "dr-a": 100_000 },
      rulesByDoctor: {
        "dr-a": { mode: "FIXO", fixedCents: 8_000, base: "BRUTO" },
      },
      countByDoctor: { "dr-a": 5 },
    });
    expect(r.totalCents).toBe(40_000);
  });
});

describe("projectClosing", () => {
  it("saldo + receita - despesa - repasse", () => {
    const r = projectClosing({
      currentBalanceCents: 100_000,
      projectedRevenueCents: 200_000,
      projectedExpenseCents: 80_000,
      projectedPayoutCents: 60_000,
    });
    expect(r.projectedClosingCents).toBe(160_000);
    expect(r.estimatedTaxCents).toBe(0);
  });

  it("imposto é percentual configurável e nasce ZERO", () => {
    const semConfig = projectClosing({
      currentBalanceCents: 0,
      projectedRevenueCents: 100_000,
      projectedExpenseCents: 0,
      projectedPayoutCents: 0,
    });
    expect(semConfig.estimatedTaxCents).toBe(0);

    const comConfig = projectClosing({
      currentBalanceCents: 0,
      projectedRevenueCents: 100_000,
      projectedExpenseCents: 0,
      projectedPayoutCents: 0,
      taxBps: 600, // 6%, configurado pelo usuário
    });
    expect(comConfig.estimatedTaxCents).toBe(6_000);
    expect(comConfig.projectedClosingCents).toBe(94_000);
  });
});
