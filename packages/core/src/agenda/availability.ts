import type { AppointmentStatus } from "@repo/contracts";
import { CLINIC_TIMEZONE, fromZonedWallClock, toZonedParts } from "../time/sao-paulo";

/**
 * Disponibilidade na agenda.
 *
 * **Isto não existia em nenhuma camada.** `createAppointment`,
 * `updateAppointment` e `rescheduleAppointment` gravam `startsAt` sem
 * consultar colisão; o `Appointment` não tem `endsAt` nem constraint de
 * unicidade; e a sobreposição era tratada só visualmente (blocos lado a lado
 * na grade). Enquanto isso era decisão de um humano olhando a tela, passava.
 * Um bot propondo horário por WhatsApp não pode chutar: ou confere de verdade,
 * ou marca o paciente em cima de outro.
 *
 * Tudo aqui é puro — recebe a lista de compromissos já lida sob RLS e devolve
 * a resposta. Nenhuma query, nenhum fuso implícito, 100% testável.
 */

/**
 * Expediente padrão. Os números vêm da grade da Agenda
 * (`apps/web/components/agenda/types.ts`, handoff §1: 07–20h), onde eram
 * constantes **de client** — o worker não tinha acesso a elas. Ficam
 * parametrizáveis em `availableSlots` para que virar coluna por clínica não
 * mude nenhum call site.
 */
export const OPENING_HOUR = 7;
export const CLOSING_HOUR = 20;

/** Granularidade da proposta, igual à do droppable da grade. */
export const SLOT_MIN = 30;

/** Duração assumida quando a consulta de origem não informa outra. */
export const DEFAULT_DURATION_MIN = 30;

/** Compromisso já existente na agenda, no mínimo que a checagem precisa. */
export interface BusySlot {
  id: string;
  startsAt: Date;
  durationMin: number;
  status: AppointmentStatus;
}

export interface SlotCandidate {
  startsAt: Date;
  durationMin: number;
}

/**
 * O compromisso ocupa espaço na agenda?
 *
 * `CANCELADO` e `FALTOU` não ocupam — o horário está livre de fato. Note que
 * `FALTOU` também é o único status que a rota do feed ICS exclui, o que
 * confirma a leitura: para o médico, ele não está mais na agenda.
 */
export function occupiesAgenda(status: AppointmentStatus): boolean {
  return status !== "CANCELADO" && status !== "FALTOU";
}

const endOf = (slot: { startsAt: Date; durationMin: number }): number =>
  slot.startsAt.getTime() + slot.durationMin * 60_000;

/**
 * Compromissos que colidem com o candidato.
 *
 * Sobreposição de meio-abertos: `[a, a+dur)` e `[b, b+dur)` colidem quando
 * `aInicio < bFim && bInicio < aFim`. Encostar não é colidir — uma consulta
 * que termina 14:30 não conflita com outra que começa 14:30.
 *
 * `ignoreId` existe para a remarcação: ao mover a consulta X, X não pode
 * conflitar consigo mesma.
 */
export function findConflicts(
  existing: readonly BusySlot[],
  candidate: SlotCandidate,
  options: { ignoreId?: string } = {},
): BusySlot[] {
  const candidateStart = candidate.startsAt.getTime();
  const candidateEnd = endOf(candidate);

  return existing.filter((slot) => {
    if (options.ignoreId && slot.id === options.ignoreId) return false;
    if (!occupiesAgenda(slot.status)) return false;
    return candidateStart < endOf(slot) && slot.startsAt.getTime() < candidateEnd;
  });
}

/** Atalho booleano de `findConflicts`. */
export function isSlotFree(
  existing: readonly BusySlot[],
  candidate: SlotCandidate,
  options: { ignoreId?: string } = {},
): boolean {
  return findConflicts(existing, candidate, options).length === 0;
}

export interface AvailableSlotsOptions {
  /** Duração da consulta a encaixar. */
  durationMin?: number;
  /** Instante atual — slot no passado nunca é proposto. */
  now?: Date;
  /** Consulta que está sendo movida (não conflita consigo mesma). */
  ignoreId?: string;
  openingHour?: number;
  closingHour?: number;
  slotMin?: number;
  timeZone?: string;
}

/**
 * Horários livres de um dia de calendário local, em instantes UTC.
 *
 * Regras: dentro do expediente, com a consulta **terminando** antes do
 * fechamento (com duração de 30min e fechamento às 20h, o último slot é
 * 19:30), sem colisão e nunca no passado.
 */
export function availableSlots(
  existing: readonly BusySlot[],
  date: string,
  options: AvailableSlotsOptions = {},
): Date[] {
  const {
    durationMin = DEFAULT_DURATION_MIN,
    now,
    ignoreId,
    openingHour = OPENING_HOUR,
    closingHour = CLOSING_HOUR,
    slotMin = SLOT_MIN,
    timeZone = CLINIC_TIMEZONE,
  } = options;

  if (durationMin <= 0 || slotMin <= 0 || closingHour <= openingHour) return [];

  const slots: Date[] = [];
  const lastStartMinute = closingHour * 60 - durationMin;

  for (let minute = openingHour * 60; minute <= lastStartMinute; minute += slotMin) {
    const hh = String(Math.floor(minute / 60)).padStart(2, "0");
    const mm = String(minute % 60).padStart(2, "0");

    // Passa pelo conversor de fuso: o dia local pode não ter essa hora de
    // parede (transição de horário de verão), e aí o slot simplesmente não existe.
    const startsAt = fromZonedWallClock(date, `${hh}:${mm}`, timeZone);
    if (!startsAt) continue;

    if (now && startsAt.getTime() <= now.getTime()) continue;
    if (!isSlotFree(existing, { startsAt, durationMin }, { ignoreId })) continue;

    slots.push(startsAt);
  }

  return slots;
}

/**
 * O horário pedido pelo paciente cai dentro do expediente (início e fim)?
 *
 * Separado de `availableSlots` porque a mensagem de volta é diferente: "a
 * clínica não atende nesse horário" não é a mesma coisa que "esse horário já
 * está ocupado".
 */
export function isWithinBusinessHours(
  candidate: SlotCandidate,
  options: { openingHour?: number; closingHour?: number; timeZone?: string } = {},
): boolean {
  const {
    openingHour = OPENING_HOUR,
    closingHour = CLOSING_HOUR,
    timeZone = CLINIC_TIMEZONE,
  } = options;

  const start = toZonedParts(candidate.startsAt, timeZone);
  const end = toZonedParts(new Date(endOf(candidate)), timeZone);

  const startMinute = start.hour * 60 + start.minute;
  const endMinute = end.hour * 60 + end.minute;

  // Consulta que atravessa a meia-noite sai do expediente por definição.
  if (end.date !== start.date) return false;

  return startMinute >= openingHour * 60 && endMinute <= closingHour * 60;
}
