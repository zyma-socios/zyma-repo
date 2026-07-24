import type { AppointmentStatus, ThreadState } from "@repo/contracts";

/**
 * Quando disparar cada lembrete — e, principalmente, quando **não** disparar.
 *
 * Função pura: o sweeper varre a agenda e pergunta aqui. Toda a regra de
 * colisão entre os dois disparos mora neste arquivo, testável sem banco.
 */

/**
 * Antecedências, em horas.
 *
 * 24h serve para dar tempo de remarcar (e de a clínica preencher a vaga); 2h
 * serve para lembrar quem esqueceu. Nenhum documento do time fixava um número.
 */
export const REMINDER_LEAD_HOURS = [24, 2] as const;

/**
 * Atraso tolerado depois do horário-alvo.
 *
 * A janela existe por dois motivos. Primeiro, o cron não roda no instante
 * exato: sem folga, um lembrete cairia entre duas passadas e nunca sairia.
 * Segundo — e mais importante — ela impede o desastre de estreia: sem limite
 * superior, ligar a feature dispararia "lembrete de 24h" para TODA consulta
 * futura de uma vez, porque `agora >= inicio - 24h` é verdade para todas elas.
 */
export const REMINDER_WINDOW_MIN = 60;

/**
 * Acompanhamento pós-consulta, em horas **depois** do horário marcado.
 *
 * Negativo de propósito: `leadHours` é "quanto antes", então o valor negativo
 * expressa "depois" sem inventar um segundo eixo. O mesmo cálculo de janela e
 * a mesma trava de `sentLeads` valem para os dois casos — um follow-up é só
 * mais um marco já disparado daquela consulta.
 */
export const FOLLOWUP_LEAD_HOURS = -24;

export type ReminderTemplate = "LEMBRETE" | "LEMBRETE_CONFIRMADO" | "FOLLOWUP";

export type ReminderVerdict =
  | { send: true; template: ReminderTemplate }
  | {
      send: false;
      reason:
        | "FORA_DA_JANELA"
        | "JA_ENVIADO"
        | "CONSULTA_INATIVA"
        | "NEGOCIACAO_ABERTA"
        | "CONVERSA_ENCERRADA";
    };

export interface ReminderInput {
  appointment: { startsAt: Date; status: AppointmentStatus };
  /** Conversa existente para esta consulta, se já houve algum disparo. */
  thread: { state: ThreadState; sentLeads: readonly number[] } | null;
  /** Antecedência sendo avaliada (24 ou 2). */
  leadHours: number;
  now: Date;
  windowMin?: number;
}

/** Status em que não faz sentido lembrar ninguém de nada. */
function consultaAtiva(status: AppointmentStatus): boolean {
  return status === "AGENDADO" || status === "CONFIRMADO";
}

export function shouldSendReminder(input: ReminderInput): ReminderVerdict {
  const { appointment, thread, leadHours, now } = input;
  const windowMin = input.windowMin ?? REMINDER_WINDOW_MIN;

  const isFollowUp = leadHours < 0;

  if (isFollowUp) {
    // Acompanhamento só para quem foi de fato atendido. Quem cancelou ou
    // faltou receber "como você está?" seria constrangedor, não cuidadoso.
    if (appointment.status !== "CONCLUIDO") {
      return { send: false, reason: "CONSULTA_INATIVA" };
    }
  } else if (!consultaAtiva(appointment.status)) {
    return { send: false, reason: "CONSULTA_INATIVA" };
  }

  // Com leadHours negativo o alvo cai DEPOIS da consulta — mesma conta.
  const target = appointment.startsAt.getTime() - leadHours * 3600_000;
  const limite = target + windowMin * 60_000;
  const agora = now.getTime();

  if (agora < target || agora >= limite) {
    return { send: false, reason: "FORA_DA_JANELA" };
  }

  // Consulta já começou: lembrar agora só atrapalha. Não vale para o
  // acompanhamento, que por definição acontece depois.
  if (!isFollowUp && agora >= appointment.startsAt.getTime()) {
    return { send: false, reason: "FORA_DA_JANELA" };
  }

  if (thread) {
    if (thread.sentLeads.includes(leadHours)) {
      return { send: false, reason: "JA_ENVIADO" };
    }

    // Proposta pendente: outro template por cima confunde o paciente e
    // embaralha o context.id da resposta.
    if (thread.state === "AGUARDANDO_CONFIRMACAO") {
      return { send: false, reason: "NEGOCIACAO_ABERTA" };
    }

    // Um humano assumiu, ou o paciente cancelou: o bot não fala mais.
    if (thread.state === "ESCALADO" || thread.state === "CANCELADO") {
      return { send: false, reason: "CONVERSA_ENCERRADA" };
    }

    // Já confirmou: o segundo lembrete é informativo, sem pedir resposta.
    if (!isFollowUp && thread.state === "CONFIRMADO") {
      return { send: true, template: "LEMBRETE_CONFIRMADO" };
    }
  }

  return { send: true, template: isFollowUp ? "FOLLOWUP" : "LEMBRETE" };
}

/**
 * Antecedências pendentes para uma consulta, da maior para a menor.
 *
 * Ordem importa: se por algum motivo as duas caírem na mesma passada, manda a
 * de maior antecedência — é a que ainda dá tempo de remarcar.
 */
export function dueReminders(
  input: Omit<ReminderInput, "leadHours">,
  leads: readonly number[] = REMINDER_LEAD_HOURS,
): { leadHours: number; template: ReminderTemplate }[] {
  return [...leads]
    .sort((a, b) => b - a)
    .map((leadHours) => ({ leadHours, verdict: shouldSendReminder({ ...input, leadHours }) }))
    .filter((r): r is { leadHours: number; verdict: { send: true; template: ReminderTemplate } } =>
      r.verdict.send,
    )
    .map(({ leadHours, verdict }) => ({ leadHours, template: verdict.template }));
}
