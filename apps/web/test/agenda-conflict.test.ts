import { describe, expect, it } from "vitest";
import type { BusySlot } from "@repo/core";
import {
  AppointmentConflictError,
  OVERBOOKING_MESSAGE,
  assertNoOverlap,
  isExclusionViolation,
} from "@/lib/agenda-conflict";

/**
 * Camada 1 do B43 (parte pura, sem banco): prova que o overbooking é barrado com
 * mensagem amigável ANTES de qualquer escrita, que "encostar" passa, que
 * cancelado/faltou liberam o slot, que `ignoreId` cobre a remarcação — e que a
 * violação da constraint (camada 2, 23P01) é traduzida para o MESMO erro. A
 * regra de sobreposição em si é de `@repo/core` (availability.test.ts); aqui
 * validamos a cola e o contrato de erro.
 */

const busy = (
  id: string,
  iso: string,
  durationMin = 30,
  status: BusySlot["status"] = "AGENDADO",
): BusySlot => ({ id, startsAt: new Date(iso), durationMin, status });

const cand = (iso: string, durationMin = 30) => ({ startsAt: new Date(iso), durationMin });

describe("assertNoOverlap (camada 1)", () => {
  const existing = [busy("a", "2026-07-23T17:00:00Z")]; // 14:00 local, 30min

  it("horário idêntico lança AppointmentConflictError com a mensagem amigável", () => {
    expect(() => assertNoOverlap(existing, cand("2026-07-23T17:00:00Z"))).toThrow(
      AppointmentConflictError,
    );
    try {
      assertNoOverlap(existing, cand("2026-07-23T17:00:00Z"));
    } catch (e) {
      expect((e as Error).message).toBe(OVERBOOKING_MESSAGE);
    }
  });

  it("sobreposição parcial é barrada", () => {
    expect(() => assertNoOverlap(existing, cand("2026-07-23T17:15:00Z"))).toThrow(
      AppointmentConflictError,
    );
  });

  it('"encostar" (14:30 sobre 14:00–14:30) NÃO lança', () => {
    expect(() => assertNoOverlap(existing, cand("2026-07-23T17:30:00Z"))).not.toThrow();
  });

  it("cancelado e faltou liberam o slot", () => {
    expect(() =>
      assertNoOverlap([busy("a", "2026-07-23T17:00:00Z", 30, "CANCELADO")], cand("2026-07-23T17:00:00Z")),
    ).not.toThrow();
    expect(() =>
      assertNoOverlap([busy("a", "2026-07-23T17:00:00Z", 30, "FALTOU")], cand("2026-07-23T17:00:00Z")),
    ).not.toThrow();
  });

  it("ignoreId: a própria consulta não conflita consigo mesma (remarcação)", () => {
    expect(() => assertNoOverlap(existing, cand("2026-07-23T17:00:00Z"), "a")).not.toThrow();
  });
});

describe("isExclusionViolation (camada 2 → erro de negócio)", () => {
  it("reconhece a violação pelo nome da constraint na mensagem", () => {
    const e = new Error(
      'conflicting key value violates exclusion constraint "appointment_no_overlap"',
    );
    expect(isExclusionViolation(e)).toBe(true);
  });

  it("reconhece pelo SQLSTATE 23P01", () => {
    expect(isExclusionViolation(new Error("erro do banco: 23P01"))).toBe(true);
  });

  it("reconhece pelo meta.code (formato do PrismaClientKnownRequestError)", () => {
    const e = Object.assign(new Error("db"), { meta: { code: "23P01" } });
    expect(isExclusionViolation(e)).toBe(true);
  });

  it("não confunde outros erros com conflito de slot", () => {
    expect(isExclusionViolation(new Error("Paciente não encontrado."))).toBe(false);
    expect(isExclusionViolation("não é Error")).toBe(false);
    expect(isExclusionViolation(null)).toBe(false);
  });
});
