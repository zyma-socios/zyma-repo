import { isSlotFree, type BusySlot } from "@repo/core";

/**
 * Camada 1 do B43 (overbooking) — a parte PURA, sem banco e sem Next, isolada
 * de propósito para ser testável sozinha. `lib/actions/appointments.ts` faz a
 * leitura sob RLS e delega a DECISÃO de sobreposição para cá.
 *
 * NOTA: só a camada 1 está ATIVA. A camada 2 (constraint EXCLUDE no banco, a
 * garantia dura contra corrida) é follow-up DEFERIDO — depende de limpar os
 * agendamentos já sobrepostos de cada ambiente antes de aplicar (ver B43 em
 * docs/BUGS.md). `isExclusionViolation` já fica pronto: quando a constraint
 * existir, traduz a violação dela para a MESMA mensagem amigável, sem vazar 500.
 *
 * A regra de sobreposição NÃO é reescrita aqui: reusa `isSlotFree` de
 * `@repo/core` — a mesma função pura que o fluxo de WhatsApp já usa e que
 * `availability.test.ts` cobre (sobreposição parcial, horário idêntico,
 * "encostar não conflita", cancelado/faltou liberam o slot, `ignoreId`).
 */

/** Mensagem única de overbooking — vale para a camada 1 e a camada 2. */
export const OVERBOOKING_MESSAGE =
  "Já existe um agendamento nesse horário para este profissional.";

/** Conflito de slot detectado antes de gravar. Sobe como erro de negócio. */
export class AppointmentConflictError extends Error {
  constructor() {
    super(OVERBOOKING_MESSAGE);
    this.name = "AppointmentConflictError";
  }
}

/**
 * Barra o overbooking com mensagem amigável ANTES de tocar o banco. `ignoreId`
 * cobre a edição/remarcação — a consulta não conflita consigo mesma.
 */
export function assertNoOverlap(
  busy: readonly BusySlot[],
  candidate: { startsAt: Date; durationMin: number },
  ignoreId?: string,
): void {
  if (!isSlotFree(busy, candidate, { ignoreId })) {
    throw new AppointmentConflictError();
  }
}

/**
 * A corrida furou a camada 1 e o INSERT/UPDATE violou a constraint EXCLUDE:
 * o Postgres lança `23P01` (exclusion_violation), citando o nome da constraint
 * na mensagem. Traduz para o MESMO erro de negócio — nunca deixa vazar 500 nem
 * detalhe interno de constraint para o cliente.
 */
export function isExclusionViolation(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  const meta = (e as { meta?: { code?: unknown } }).meta;
  if (meta && meta.code === "23P01") return true;
  return /23P01|appointment_no_overlap/i.test(e.message);
}
