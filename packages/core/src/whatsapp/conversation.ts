import type { AppointmentStatus, IntentExtractionResult } from "@repo/contracts";
import {
  CLOSING_HOUR,
  OPENING_HOUR,
  availableSlots,
  isSlotFree,
  isWithinBusinessHours,
  type BusySlot,
} from "../agenda/availability";
import { CLINIC_TIMEZONE, fromZonedWallClock, toZonedParts } from "../time/sao-paulo";
import { isAffirmative, isNegative, isOptOut } from "./affirmation";
import { nextThread, type ThreadSnapshot } from "./thread-state";

/**
 * Decisão sobre uma mensagem recebida do paciente.
 *
 * Função **pura**: recebe o estado e devolve o que deve acontecer. Não escreve
 * no banco, não chama a Meta, não monta texto. Quem executa é a camada web —
 * e o texto vem de `lib/whatsapp-copy.ts`, que é ativo do Dudu e não pode
 * morar no core.
 *
 * Essa separação é o que torna o fluxo inteiro testável sem banco, sem
 * credencial e sem rede: todos os caminhos difíceis (paciente propôs horário
 * ocupado, médico mexeu na agenda no meio da conversa, resposta ambígua,
 * segunda tentativa frustrada) são exercitados aqui.
 */

/** Faixas de parede usadas quando o paciente diz só o período. */
export const PERIOD_WINDOWS = {
  MANHA: { from: OPENING_HOUR, to: 12 },
  TARDE: { from: 12, to: 18 },
  NOITE: { from: 18, to: CLOSING_HOUR },
} as const;

export type ConversationDecision =
  /** Não fazer nada (conversa encerrada, mensagem fora de contexto). */
  | { kind: "IGNORAR"; reason: string }
  /** Paciente pediu para sair do canal — revogar consentimento e parar. */
  | { kind: "OPT_OUT"; thread: ThreadSnapshot }
  /** Confirma a consulta no horário atual. */
  | { kind: "CONFIRMAR"; thread: ThreadSnapshot }
  /** Cancela a consulta. */
  | { kind: "CANCELAR"; thread: ThreadSnapshot }
  /** Horário livre: propor e aguardar o "sim". */
  | { kind: "PROPOR"; startsAt: Date; thread: ThreadSnapshot }
  /** "Sim" sobre proposta válida: gravar a remarcação. */
  | { kind: "REMARCAR"; startsAt: Date; thread: ThreadSnapshot }
  /** Horário pedido está ocupado — pedir outro. */
  | { kind: "INDISPONIVEL"; thread: ThreadSnapshot }
  /** Horário pedido está fora do expediente da clínica. */
  | { kind: "FORA_DO_EXPEDIENTE"; thread: ThreadSnapshot }
  /** Não deu para entender, ou faltou informação — perguntar de volta. */
  | { kind: "PERGUNTAR"; thread: ThreadSnapshot }
  /** A proposta caducou porque a agenda mudou — recomeçar. */
  | { kind: "PROPOSTA_OBSOLETA"; thread: ThreadSnapshot }
  /** Teto de tentativas estourado: entregar para um humano da clínica. */
  | { kind: "ESCALAR"; thread: ThreadSnapshot };

export interface ConversationInput {
  /** Texto cru recebido. */
  message: string;
  /** Saída do IntentPort para esta mensagem. */
  intent: IntentExtractionResult;
  thread: ThreadSnapshot;
  /** Horário proposto aguardando confirmação, quando houver. */
  proposedStartsAt: Date | null;
  /**
   * `startsAt` da consulta no momento em que a proposta foi feita. Se
   * divergir agora, alguém mexeu na agenda durante a conversa.
   */
  baseStartsAt: Date | null;
  appointment: {
    id: string;
    startsAt: Date;
    durationMin: number;
    status: AppointmentStatus;
  };
  /** Consultas do MESMO profissional que possam colidir. */
  busy: readonly BusySlot[];
  now: Date;
  timeZone?: string;
  openingHour?: number;
  closingHour?: number;
}

/** Aplica o evento de falha e traduz o resultado em decisão. */
function fail(
  input: ConversationInput,
  kind: "INDISPONIVEL" | "FORA_DO_EXPEDIENTE" | "PERGUNTAR" | "PROPOSTA_OBSOLETA",
  event: Parameters<typeof nextThread>[1],
): ConversationDecision {
  const thread = nextThread(input.thread, event);

  // O teto de tentativas venceu: a mensagem de "pergunte de novo" não sai.
  if (thread.state === "ESCALADO") return { kind: "ESCALAR", thread };

  return { kind, thread } as ConversationDecision;
}

export function decideInbound(input: ConversationInput): ConversationDecision {
  const { thread, message, appointment } = input;
  const timeZone = input.timeZone ?? CLINIC_TIMEZONE;

  // Conversa encerrada (cancelada ou já com um humano) absorve tudo.
  if (thread.state === "CANCELADO" || thread.state === "ESCALADO") {
    return { kind: "IGNORAR", reason: "conversa encerrada" };
  }

  // Consulta que já não existe mais: responder seria pior que silêncio.
  if (appointment.status === "CANCELADO") {
    return { kind: "IGNORAR", reason: "consulta cancelada na agenda" };
  }

  // LGPD antes de tudo: pedido de sair do canal não vira negociação.
  if (isOptOut(message)) {
    return { kind: "OPT_OUT", thread: nextThread(thread, { kind: "ESCALAR" }) };
  }

  // ── Há uma proposta pendente: só um "sim" puro a efetiva ────────────────
  if (thread.state === "AGUARDANDO_CONFIRMACAO" && input.proposedStartsAt) {
    if (isAffirmative(message)) {
      // O médico arrastou a consulta na agenda enquanto conversávamos? Então a
      // proposta foi feita sobre um estado que não existe mais.
      const moved =
        input.baseStartsAt !== null &&
        input.baseStartsAt.getTime() !== appointment.startsAt.getTime();

      if (moved) {
        return fail(input, "PROPOSTA_OBSOLETA", { kind: "NAO_ENTENDI" });
      }

      // Alguém pode ter ocupado o horário entre a proposta e o "sim".
      const free = isSlotFree(
        input.busy,
        { startsAt: input.proposedStartsAt, durationMin: appointment.durationMin },
        { ignoreId: appointment.id },
      );

      if (!free) {
        return fail(input, "INDISPONIVEL", { kind: "HORARIO_INDISPONIVEL" });
      }

      return {
        kind: "REMARCAR",
        startsAt: input.proposedStartsAt,
        thread: nextThread(thread, { kind: "PROPOSTA_ACEITA" }),
      };
    }

    if (isNegative(message)) {
      return fail(input, "PERGUNTAR", { kind: "PROPOSTA_RECUSADA" });
    }
    // Não é sim nem não: cai no tratamento de intenção (contraproposta).
  }

  // ── Intenção extraída da resposta livre ─────────────────────────────────
  if (input.intent.intent === "CONFIRMAR") {
    return { kind: "CONFIRMAR", thread: nextThread(thread, { kind: "CONFIRMOU" }) };
  }

  if (input.intent.intent === "CANCELAR") {
    return { kind: "CANCELAR", thread: nextThread(thread, { kind: "CANCELOU" }) };
  }

  if (input.intent.intent !== "REMARCAR" || input.intent.ambiguous) {
    return fail(input, "PERGUNTAR", { kind: "NAO_ENTENDI" });
  }

  const resolved = resolveTarget(input, timeZone);

  if (resolved.reason === "SEM_HORARIO") {
    // "Semana que vem" sem dia: há intenção, falta horário. Perguntar, jamais supor.
    return fail(input, "PERGUNTAR", { kind: "NAO_ENTENDI" });
  }

  if (resolved.reason === "PERIODO_LOTADO") {
    // Pediu "de manhã" e a manhã acabou: é indisponibilidade, não incompreensão.
    return fail(input, "INDISPONIVEL", { kind: "HORARIO_INDISPONIVEL" });
  }

  const target = resolved.startsAt;
  const candidate = { startsAt: target, durationMin: appointment.durationMin };

  if (
    !isWithinBusinessHours(candidate, {
      openingHour: input.openingHour,
      closingHour: input.closingHour,
      timeZone,
    })
  ) {
    return fail(input, "FORA_DO_EXPEDIENTE", { kind: "HORARIO_INDISPONIVEL" });
  }

  if (target.getTime() <= input.now.getTime()) {
    return fail(input, "PERGUNTAR", { kind: "NAO_ENTENDI" });
  }

  if (!isSlotFree(input.busy, candidate, { ignoreId: appointment.id })) {
    return fail(input, "INDISPONIVEL", { kind: "HORARIO_INDISPONIVEL" });
  }

  return {
    kind: "PROPOR",
    startsAt: target,
    thread: nextThread(thread, { kind: "PROPOSTA_ENVIADA" }),
  };
}

type ResolvedTarget =
  | { reason: null; startsAt: Date }
  /** Faltou informação para montar um instante. */
  | { reason: "SEM_HORARIO" }
  /** O período pedido existe, mas não tem vaga. */
  | { reason: "PERIODO_LOTADO" };

/**
 * Instante pretendido a partir do que o modelo extraiu.
 *
 * Sem data não há proposta: hora solta ("às 16") poderia ser hoje, amanhã ou
 * na semana que vem, e escolher por conta própria é exatamente o erro que
 * marcaria o paciente no dia errado.
 */
function resolveTarget(input: ConversationInput, timeZone: string): ResolvedTarget {
  const { date, time, period } = input.intent;
  if (!date) return { reason: "SEM_HORARIO" };

  if (time) {
    const startsAt = fromZonedWallClock(date, time, timeZone);
    return startsAt ? { reason: null, startsAt } : { reason: "SEM_HORARIO" };
  }

  if (!period) return { reason: "SEM_HORARIO" };

  // Só o período: oferece o primeiro horário livre dentro da faixa.
  const window = PERIOD_WINDOWS[period];
  const openingHour = Math.max(window.from, input.openingHour ?? OPENING_HOUR);
  const closingHour = Math.min(window.to, input.closingHour ?? CLOSING_HOUR);

  const slots = availableSlots(input.busy, date, {
    durationMin: input.appointment.durationMin,
    now: input.now,
    ignoreId: input.appointment.id,
    openingHour,
    closingHour,
    timeZone,
  });

  const first = slots[0];
  if (!first) return { reason: "PERIODO_LOTADO" };

  // Confere que o slot caiu mesmo dentro da faixa pedida — a janela do período
  // pode ter sido recortada pelo expediente da clínica.
  const parts = toZonedParts(first, timeZone);
  if (parts.hour < window.from || parts.hour >= window.to) {
    return { reason: "PERIODO_LOTADO" };
  }

  return { reason: null, startsAt: first };
}
