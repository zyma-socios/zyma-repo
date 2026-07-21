import { describe, expect, it } from "vitest";
import type { AppointmentStatus } from "@repo/contracts";
import {
  availableSlots,
  findConflicts,
  isSlotFree,
  isWithinBusinessHours,
  occupiesAgenda,
  type BusySlot,
} from "./availability";

/**
 * Datas em UTC absoluto, com o horário local anotado ao lado — São Paulo é
 * -03:00, então 17:00Z = 14:00 local. Escrever assim mantém o teste correto
 * independente do TZ do processo.
 */
const busy = (
  id: string,
  iso: string,
  durationMin = 30,
  status: AppointmentStatus = "AGENDADO",
): BusySlot => ({ id, startsAt: new Date(iso), durationMin, status });

const candidate = (iso: string, durationMin = 30) => ({
  startsAt: new Date(iso),
  durationMin,
});

describe("occupiesAgenda", () => {
  it("cancelada e faltou liberam o horário", () => {
    expect(occupiesAgenda("CANCELADO")).toBe(false);
    expect(occupiesAgenda("FALTOU")).toBe(false);
  });

  it("agendada, confirmada e realizada ocupam", () => {
    expect(occupiesAgenda("AGENDADO")).toBe(true);
    expect(occupiesAgenda("CONFIRMADO")).toBe(true);
    expect(occupiesAgenda("CONCLUIDO")).toBe(true);
  });
});

describe("findConflicts", () => {
  const existing = [busy("a", "2026-07-23T17:00:00Z")]; // 14:00 local, 30min

  it("sobreposição parcial conflita", () => {
    expect(findConflicts(existing, candidate("2026-07-23T17:15:00Z"))).toHaveLength(1);
  });

  it("horário idêntico conflita", () => {
    expect(findConflicts(existing, candidate("2026-07-23T17:00:00Z"))).toHaveLength(1);
  });

  it("encostar NÃO conflita — 14:30 começa quando 14:00 termina", () => {
    expect(findConflicts(existing, candidate("2026-07-23T17:30:00Z"))).toHaveLength(0);
    expect(findConflicts(existing, candidate("2026-07-23T16:30:00Z"))).toHaveLength(0);
  });

  it("candidato longo engole o existente", () => {
    expect(findConflicts(existing, candidate("2026-07-23T16:45:00Z", 60))).toHaveLength(1);
  });

  it("consulta cancelada não bloqueia o horário", () => {
    const cancelled = [busy("a", "2026-07-23T17:00:00Z", 30, "CANCELADO")];
    expect(findConflicts(cancelled, candidate("2026-07-23T17:00:00Z"))).toHaveLength(0);
  });

  it("faltou não bloqueia o horário", () => {
    const missed = [busy("a", "2026-07-23T17:00:00Z", 30, "FALTOU")];
    expect(isSlotFree(missed, candidate("2026-07-23T17:00:00Z"))).toBe(true);
  });

  it("ignoreId: a consulta que está sendo movida não conflita consigo mesma", () => {
    expect(findConflicts(existing, candidate("2026-07-23T17:00:00Z"), { ignoreId: "a" })).toHaveLength(
      0,
    );
  });

  it("dia diferente nunca conflita", () => {
    expect(findConflicts(existing, candidate("2026-07-24T17:00:00Z"))).toHaveLength(0);
  });
});

describe("availableSlots", () => {
  it("cobre o expediente inteiro em passos de 30min", () => {
    const slots = availableSlots([], "2026-07-23");
    // 07:00 → 19:30 local, de 30 em 30.
    expect(slots).toHaveLength(26);
    expect(slots[0]?.toISOString()).toBe("2026-07-23T10:00:00.000Z"); // 07:00 local
    expect(slots.at(-1)?.toISOString()).toBe("2026-07-23T22:30:00.000Z"); // 19:30 local
  });

  it("nunca propõe consulta que termina depois do fechamento", () => {
    const slots = availableSlots([], "2026-07-23", { durationMin: 60 });
    // Com 60min, o último início possível é 19:00 local.
    expect(slots.at(-1)?.toISOString()).toBe("2026-07-23T22:00:00.000Z");
  });

  it("remove o horário ocupado e mantém o vizinho que só encosta", () => {
    const slots = availableSlots([busy("a", "2026-07-23T17:00:00Z")], "2026-07-23");
    const iso = slots.map((s) => s.toISOString());
    expect(iso).toHaveLength(25);
    expect(iso).not.toContain("2026-07-23T17:00:00.000Z"); // 14:00 ocupado
    expect(iso).toContain("2026-07-23T16:30:00.000Z"); // 13:30 livre
    expect(iso).toContain("2026-07-23T17:30:00.000Z"); // 14:30 livre
  });

  it("nunca propõe horário no passado", () => {
    const slots = availableSlots([], "2026-07-23", {
      now: new Date("2026-07-23T17:00:00Z"), // 14:00 local
    });
    expect(slots).toHaveLength(11); // 14:30 → 19:30
    expect(slots[0]?.toISOString()).toBe("2026-07-23T17:30:00.000Z");
  });

  it("dia inteiro no passado não gera nenhuma proposta", () => {
    expect(availableSlots([], "2026-07-23", { now: new Date("2026-07-24T00:00:00Z") })).toEqual([]);
  });

  it("respeita expediente customizado (clínica que atende 8–18h)", () => {
    const slots = availableSlots([], "2026-07-23", { openingHour: 8, closingHour: 18 });
    expect(slots[0]?.toISOString()).toBe("2026-07-23T11:00:00.000Z"); // 08:00 local
    expect(slots.at(-1)?.toISOString()).toBe("2026-07-23T20:30:00.000Z"); // 17:30 local
  });

  it("ignoreId libera o próprio horário na remarcação", () => {
    const existing = [busy("a", "2026-07-23T17:00:00Z")];
    const withoutIgnore = availableSlots(existing, "2026-07-23");
    const withIgnore = availableSlots(existing, "2026-07-23", { ignoreId: "a" });
    expect(withIgnore.length).toBe(withoutIgnore.length + 1);
  });

  it("entrada inválida devolve lista vazia em vez de explodir", () => {
    expect(availableSlots([], "2026-02-30")).toEqual([]);
    expect(availableSlots([], "2026-07-23", { durationMin: 0 })).toEqual([]);
    expect(availableSlots([], "2026-07-23", { openingHour: 20, closingHour: 7 })).toEqual([]);
  });
});

describe("isWithinBusinessHours", () => {
  it("aceita o começo e o fim exatos do expediente", () => {
    expect(isWithinBusinessHours(candidate("2026-07-23T10:00:00Z"))).toBe(true); // 07:00
    expect(isWithinBusinessHours(candidate("2026-07-23T22:30:00Z"))).toBe(true); // 19:30 +30 = 20:00
  });

  it("recusa antes de abrir", () => {
    expect(isWithinBusinessHours(candidate("2026-07-23T09:30:00Z"))).toBe(false); // 06:30
  });

  it("recusa consulta que termina depois de fechar", () => {
    expect(isWithinBusinessHours(candidate("2026-07-23T22:45:00Z"))).toBe(false); // 19:45 +30
  });

  it("recusa consulta que atravessa a meia-noite", () => {
    expect(isWithinBusinessHours(candidate("2026-07-24T02:45:00Z", 60))).toBe(false);
  });
});
