import { describe, expect, it } from "vitest";
import {
  FOLLOWUP_LEAD_HOURS,
  REMINDER_LEAD_HOURS,
  REMINDER_WINDOW_MIN,
  dueReminders,
  shouldSendReminder,
  type ReminderInput,
} from "./reminder";

const STARTS = new Date("2026-07-23T12:00:00Z"); // 09:00 local
const minus = (hours: number, extraMin = 0) =>
  new Date(STARTS.getTime() - hours * 3600_000 + extraMin * 60_000);

function input(over: Partial<ReminderInput> = {}): ReminderInput {
  return {
    appointment: { startsAt: STARTS, status: "AGENDADO" },
    thread: null,
    leadHours: 24,
    now: minus(24),
    ...over,
  };
}

describe("janela de disparo", () => {
  it("dispara no instante do alvo", () => {
    expect(shouldSendReminder(input())).toEqual({ send: true, template: "LEMBRETE" });
  });

  it("dispara dentro da tolerância (o cron não roda no segundo exato)", () => {
    expect(shouldSendReminder(input({ now: minus(24, 30) })).send).toBe(true);
  });

  it("NÃO dispara antes da hora", () => {
    expect(shouldSendReminder(input({ now: minus(25) }))).toEqual({
      send: false,
      reason: "FORA_DA_JANELA",
    });
  });

  it("NÃO dispara depois que a janela fecha — é o que impede o desastre de estreia", () => {
    // Sem teto, ligar a feature mandaria lembrete de 24h para TODA consulta
    // futura de uma vez, porque "agora >= inicio - 24h" vale para todas.
    expect(shouldSendReminder(input({ now: minus(24, REMINDER_WINDOW_MIN + 1) }))).toEqual({
      send: false,
      reason: "FORA_DA_JANELA",
    });
    expect(shouldSendReminder(input({ now: minus(3) })).send).toBe(false);
  });

  it("NÃO dispara depois que a consulta começou", () => {
    expect(
      shouldSendReminder(input({ leadHours: 2, now: new Date(STARTS.getTime() + 60_000) })).send,
    ).toBe(false);
  });
});

describe("estado da consulta", () => {
  it("consulta cancelada ou concluída não gera lembrete", () => {
    for (const status of ["CANCELADO", "CONCLUIDO", "FALTOU"] as const) {
      expect(shouldSendReminder(input({ appointment: { startsAt: STARTS, status } }))).toEqual({
        send: false,
        reason: "CONSULTA_INATIVA",
      });
    }
  });
});

describe("colisão entre os dois disparos", () => {
  const at2h = { leadHours: 2, now: minus(2) };

  it("não reenvia o mesmo lead (sentLeads é a trava do envio duplo)", () => {
    expect(
      shouldSendReminder(
        input({ ...at2h, thread: { state: "AGUARDANDO_RESPOSTA", sentLeads: [2] } }),
      ),
    ).toEqual({ send: false, reason: "JA_ENVIADO" });
  });

  it("negociação aberta bloqueia o lembrete de 2h", () => {
    expect(
      shouldSendReminder(
        input({ ...at2h, thread: { state: "AGUARDANDO_CONFIRMACAO", sentLeads: [24] } }),
      ),
    ).toEqual({ send: false, reason: "NEGOCIACAO_ABERTA" });
  });

  it("conversa escalada ou cancelada não recebe mais nada", () => {
    for (const state of ["ESCALADO", "CANCELADO"] as const) {
      expect(shouldSendReminder(input({ ...at2h, thread: { state, sentLeads: [24] } }))).toEqual({
        send: false,
        reason: "CONVERSA_ENCERRADA",
      });
    }
  });

  it("quem já confirmou recebe o lembrete informativo, com template próprio", () => {
    expect(
      shouldSendReminder(input({ ...at2h, thread: { state: "CONFIRMADO", sentLeads: [24] } })),
    ).toEqual({ send: true, template: "LEMBRETE_CONFIRMADO" });
  });

  it("quem não respondeu o de 24h recebe o de 2h normalmente", () => {
    expect(
      shouldSendReminder(
        input({ ...at2h, thread: { state: "AGUARDANDO_RESPOSTA", sentLeads: [24] } }),
      ),
    ).toEqual({ send: true, template: "LEMBRETE" });
  });

  it("remarcado por WhatsApp continua elegível ao lembrete seguinte", () => {
    expect(
      shouldSendReminder(input({ ...at2h, thread: { state: "REMARCADO", sentLeads: [24] } })).send,
    ).toBe(true);
  });
});

describe("acompanhamento pós-consulta", () => {
  const depois = (horas: number) => new Date(STARTS.getTime() + horas * 3600_000);
  const followUp = (over: Partial<ReminderInput> = {}) =>
    input({
      leadHours: FOLLOWUP_LEAD_HOURS,
      appointment: { startsAt: STARTS, status: "CONCLUIDO" },
      now: depois(24),
      ...over,
    });

  it("dispara 24h DEPOIS da consulta, com template próprio", () => {
    expect(shouldSendReminder(followUp())).toEqual({ send: true, template: "FOLLOWUP" });
  });

  it("só para quem foi atendido — cancelou ou faltou não recebe", () => {
    for (const status of ["CANCELADO", "FALTOU", "AGENDADO", "CONFIRMADO"] as const) {
      expect(
        shouldSendReminder(followUp({ appointment: { startsAt: STARTS, status } })),
      ).toEqual({ send: false, reason: "CONSULTA_INATIVA" });
    }
  });

  it("não dispara antes da hora nem depois da janela", () => {
    expect(shouldSendReminder(followUp({ now: depois(12) })).send).toBe(false);
    expect(shouldSendReminder(followUp({ now: depois(48) })).send).toBe(false);
  });

  it("o fato de a consulta já ter começado NÃO bloqueia (é o ponto do follow-up)", () => {
    // A mesma guarda que barra lembrete depois do início não pode valer aqui.
    expect(shouldSendReminder(followUp()).send).toBe(true);
  });

  it("sentLeads impede reenviar o acompanhamento", () => {
    expect(
      shouldSendReminder(
        followUp({ thread: { state: "CONFIRMADO", sentLeads: [24, 2, FOLLOWUP_LEAD_HOURS] } }),
      ),
    ).toEqual({ send: false, reason: "JA_ENVIADO" });
  });

  it("quem já confirmou recebe FOLLOWUP, não o template de lembrete", () => {
    expect(
      shouldSendReminder(followUp({ thread: { state: "CONFIRMADO", sentLeads: [24, 2] } })),
    ).toEqual({ send: true, template: "FOLLOWUP" });
  });

  it("conversa escalada ou cancelada não recebe acompanhamento", () => {
    for (const state of ["ESCALADO", "CANCELADO"] as const) {
      expect(shouldSendReminder(followUp({ thread: { state, sentLeads: [24] } })).send).toBe(false);
    }
  });

  it("negociação aberta bloqueia — não se interrompe uma proposta pendente", () => {
    expect(
      shouldSendReminder(
        followUp({ thread: { state: "AGUARDANDO_CONFIRMACAO", sentLeads: [24] } }),
      ),
    ).toEqual({ send: false, reason: "NEGOCIACAO_ABERTA" });
  });

  it("é negativo de propósito: expressa 'depois' no mesmo eixo do 'antes'", () => {
    expect(FOLLOWUP_LEAD_HOURS).toBeLessThan(0);
  });
});

describe("dueReminders", () => {
  it("as duas antecedências configuradas são 24h e 2h", () => {
    expect([...REMINDER_LEAD_HOURS]).toEqual([24, 2]);
  });

  it("devolve só o lead da janela corrente", () => {
    expect(dueReminders({ ...input(), now: minus(24) })).toEqual([
      { leadHours: 24, template: "LEMBRETE" },
    ]);
    expect(dueReminders({ ...input(), now: minus(2) })).toEqual([
      { leadHours: 2, template: "LEMBRETE" },
    ]);
  });

  it("fora de qualquer janela não devolve nada", () => {
    expect(dueReminders({ ...input(), now: minus(10) })).toEqual([]);
  });

  it("prioriza a maior antecedência se as duas caírem juntas", () => {
    // Consulta daqui a 2h com janela larga o bastante para as duas.
    const soon = new Date("2026-07-23T12:00:00Z");
    const result = dueReminders({
      appointment: { startsAt: soon, status: "AGENDADO" },
      thread: null,
      now: new Date(soon.getTime() - 2 * 3600_000),
      windowMin: 24 * 60,
    });
    expect(result[0]?.leadHours).toBe(24);
  });
});
