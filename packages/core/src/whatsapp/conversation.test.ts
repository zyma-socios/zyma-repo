import { describe, expect, it } from "vitest";
import type { IntentExtractionResult } from "@repo/contracts";
import type { BusySlot } from "../agenda/availability";
import { decideInbound, type ConversationInput } from "./conversation";
import { INITIAL_THREAD, type ThreadSnapshot } from "./thread-state";

/**
 * Horário local de São Paulo anotado ao lado de cada UTC (-03:00).
 * A consulta original é 22/07/2026 09:00 local = 12:00Z.
 */
const APPT_STARTS = new Date("2026-07-22T12:00:00Z");
const NOW = new Date("2026-07-21T17:30:00Z"); // 14:30 local, véspera

const intent = (over: Partial<IntentExtractionResult> = {}): IntentExtractionResult => ({
  intent: "OUTRO",
  date: null,
  time: null,
  period: null,
  ambiguous: true,
  ...over,
});

const busy = (id: string, iso: string, durationMin = 30): BusySlot => ({
  id,
  startsAt: new Date(iso),
  durationMin,
  status: "AGENDADO",
});

function input(over: Partial<ConversationInput> = {}): ConversationInput {
  return {
    message: "",
    intent: intent(),
    thread: INITIAL_THREAD,
    proposedStartsAt: null,
    baseStartsAt: null,
    appointment: {
      id: "appt-1",
      startsAt: APPT_STARTS,
      durationMin: 30,
      status: "AGENDADO",
    },
    busy: [],
    now: NOW,
    ...over,
  };
}

describe("confirmação e cancelamento", () => {
  it("confirma pela intenção", () => {
    const d = decideInbound(input({ message: "sim", intent: intent({ intent: "CONFIRMAR", ambiguous: false }) }));
    expect(d.kind).toBe("CONFIRMAR");
    expect(d.kind === "CONFIRMAR" && d.thread.state).toBe("CONFIRMADO");
  });

  it("cancela pela intenção", () => {
    const d = decideInbound(input({ message: "não posso", intent: intent({ intent: "CANCELAR", ambiguous: false }) }));
    expect(d.kind).toBe("CANCELAR");
    expect(d.kind === "CANCELAR" && d.thread.state).toBe("CANCELADO");
  });
});

describe("remarcação — proposta", () => {
  it("horário livre vira proposta aguardando o sim", () => {
    const d = decideInbound(
      input({
        message: "pode ser quinta às 15?",
        intent: intent({ intent: "REMARCAR", date: "2026-07-23", time: "15:00", ambiguous: false }),
      }),
    );

    expect(d.kind).toBe("PROPOR");
    if (d.kind !== "PROPOR") return;
    expect(d.startsAt.toISOString()).toBe("2026-07-23T18:00:00.000Z"); // 15:00 local
    expect(d.thread.state).toBe("AGUARDANDO_CONFIRMACAO");
    expect(d.thread.attempts).toBe(0); // negociar não é falhar
  });

  it("horário ocupado NÃO vira proposta", () => {
    const d = decideInbound(
      input({
        intent: intent({ intent: "REMARCAR", date: "2026-07-23", time: "15:00", ambiguous: false }),
        busy: [busy("outro", "2026-07-23T18:00:00Z")],
      }),
    );
    expect(d.kind).toBe("INDISPONIVEL");
  });

  it("horário fora do expediente é recusado com motivo próprio", () => {
    const d = decideInbound(
      input({
        intent: intent({ intent: "REMARCAR", date: "2026-07-23", time: "22:00", ambiguous: false }),
      }),
    );
    expect(d.kind).toBe("FORA_DO_EXPEDIENTE");
  });

  it("horário no passado é recusado", () => {
    const d = decideInbound(
      input({
        intent: intent({ intent: "REMARCAR", date: "2026-07-21", time: "09:00", ambiguous: false }),
      }),
    );
    expect(d.kind).toBe("PERGUNTAR");
  });

  it('"de manhã" sem hora vira o primeiro slot livre da manhã', () => {
    const d = decideInbound(
      input({
        message: "pode mudar pra quinta de manhã?",
        intent: intent({ intent: "REMARCAR", date: "2026-07-23", period: "MANHA", ambiguous: false }),
      }),
    );

    expect(d.kind).toBe("PROPOR");
    expect(d.kind === "PROPOR" && d.startsAt.toISOString()).toBe("2026-07-23T10:00:00.000Z"); // 07:00
  });

  it("manhã lotada é INDISPONIVEL, não 'não entendi'", () => {
    // Ocupa 07:00→12:00 local (10:00Z→15:00Z) inteiro.
    const cheia = Array.from({ length: 10 }, (_, i) =>
      busy(`b${i}`, new Date(Date.parse("2026-07-23T10:00:00Z") + i * 30 * 60_000).toISOString()),
    );

    const d = decideInbound(
      input({
        intent: intent({ intent: "REMARCAR", date: "2026-07-23", period: "MANHA", ambiguous: false }),
        busy: cheia,
      }),
    );
    expect(d.kind).toBe("INDISPONIVEL");
  });

  it("ambíguo pergunta de volta e NUNCA supõe horário", () => {
    const d = decideInbound(
      input({
        message: "dá pra mudar semana que vem?",
        intent: intent({ intent: "REMARCAR", ambiguous: true }),
      }),
    );
    expect(d.kind).toBe("PERGUNTAR");
    expect(d.kind === "PERGUNTAR" && d.thread.attempts).toBe(1);
  });
});

describe("confirmação da proposta — só o sim determinístico grava", () => {
  const aguardando: ThreadSnapshot = { state: "AGUARDANDO_CONFIRMACAO", attempts: 0 };
  const proposto = new Date("2026-07-23T18:00:00Z"); // 15:00 local

  it('"sim" efetiva a remarcação', () => {
    const d = decideInbound(
      input({
        message: "sim",
        thread: aguardando,
        proposedStartsAt: proposto,
        baseStartsAt: APPT_STARTS,
      }),
    );

    expect(d.kind).toBe("REMARCAR");
    if (d.kind !== "REMARCAR") return;
    expect(d.startsAt.toISOString()).toBe("2026-07-23T18:00:00.000Z");
    expect(d.thread.state).toBe("REMARCADO");
  });

  it('"sim, mas às 16" NÃO efetiva — é contraproposta', () => {
    const d = decideInbound(
      input({
        message: "sim, mas às 16",
        thread: aguardando,
        proposedStartsAt: proposto,
        baseStartsAt: APPT_STARTS,
        intent: intent({ intent: "REMARCAR", date: "2026-07-23", time: "16:00", ambiguous: false }),
      }),
    );

    expect(d.kind).toBe("PROPOR");
    expect(d.kind === "PROPOR" && d.startsAt.toISOString()).toBe("2026-07-23T19:00:00.000Z");
  });

  it('"não" recusa a proposta e volta a negociar', () => {
    const d = decideInbound(
      input({ message: "não", thread: aguardando, proposedStartsAt: proposto, baseStartsAt: APPT_STARTS }),
    );
    expect(d.kind).toBe("PERGUNTAR");
    expect(d.kind === "PERGUNTAR" && d.thread.attempts).toBe(1);
  });

  it("médico mexeu na agenda no meio da conversa → proposta caduca, não grava", () => {
    const d = decideInbound(
      input({
        message: "sim",
        thread: aguardando,
        proposedStartsAt: proposto,
        // A proposta foi feita quando a consulta era 09:00; agora é 10:00.
        baseStartsAt: APPT_STARTS,
        appointment: {
          id: "appt-1",
          startsAt: new Date("2026-07-22T13:00:00Z"),
          durationMin: 30,
          status: "AGENDADO",
        },
      }),
    );

    expect(d.kind).toBe("PROPOSTA_OBSOLETA");
  });

  it("alguém ocupou o horário entre a proposta e o sim → não grava por cima", () => {
    const d = decideInbound(
      input({
        message: "sim",
        thread: aguardando,
        proposedStartsAt: proposto,
        baseStartsAt: APPT_STARTS,
        busy: [busy("outro", "2026-07-23T18:00:00Z")],
      }),
    );

    expect(d.kind).toBe("INDISPONIVEL");
  });

  it("a própria consulta não conta como conflito com ela mesma", () => {
    const d = decideInbound(
      input({
        message: "sim",
        thread: aguardando,
        proposedStartsAt: proposto,
        baseStartsAt: APPT_STARTS,
        busy: [busy("appt-1", "2026-07-23T18:00:00Z")],
      }),
    );
    expect(d.kind).toBe("REMARCAR");
  });
});

describe("escalação após 2 tentativas", () => {
  it("a segunda falha entrega a conversa para a clínica", () => {
    const primeira = decideInbound(input({ intent: intent({ intent: "OUTRO", ambiguous: true }) }));
    expect(primeira.kind).toBe("PERGUNTAR");

    const segunda = decideInbound(
      input({
        thread: primeira.kind === "PERGUNTAR" ? primeira.thread : INITIAL_THREAD,
        intent: intent({ intent: "OUTRO", ambiguous: true }),
      }),
    );

    expect(segunda.kind).toBe("ESCALAR");
    expect(segunda.kind === "ESCALAR" && segunda.thread.state).toBe("ESCALADO");
  });

  it("estourado o teto, o bot não manda mais a pergunta", () => {
    const d = decideInbound(
      input({
        thread: { state: "AGUARDANDO_RESPOSTA", attempts: 1 },
        intent: intent({ intent: "REMARCAR", date: "2026-07-23", time: "15:00", ambiguous: false }),
        busy: [busy("outro", "2026-07-23T18:00:00Z")],
      }),
    );
    expect(d.kind).toBe("ESCALAR");
  });
});

describe("silêncios corretos", () => {
  it("conversa já escalada é ignorada", () => {
    const d = decideInbound(input({ thread: { state: "ESCALADO", attempts: 2 }, message: "sim" }));
    expect(d.kind).toBe("IGNORAR");
  });

  it("consulta cancelada na agenda é ignorada", () => {
    const d = decideInbound(
      input({
        message: "sim",
        appointment: { id: "appt-1", startsAt: APPT_STARTS, durationMin: 30, status: "CANCELADO" },
      }),
    );
    expect(d.kind).toBe("IGNORAR");
  });
});

describe("opt-out tem precedência sobre qualquer negociação", () => {
  it('"parar" encerra o canal mesmo com proposta pendente', () => {
    const d = decideInbound(
      input({
        message: "parar",
        thread: { state: "AGUARDANDO_CONFIRMACAO", attempts: 0 },
        proposedStartsAt: new Date("2026-07-23T18:00:00Z"),
        baseStartsAt: APPT_STARTS,
      }),
    );

    expect(d.kind).toBe("OPT_OUT");
    expect(d.kind === "OPT_OUT" && d.thread.state).toBe("ESCALADO");
  });
});
