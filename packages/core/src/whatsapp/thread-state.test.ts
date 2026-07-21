import { describe, expect, it } from "vitest";
import {
  INITIAL_THREAD,
  MAX_ATTEMPTS,
  isBotActive,
  isTerminalThread,
  nextThread,
  type ThreadEvent,
  type ThreadSnapshot,
} from "./thread-state";

const at = (state: ThreadSnapshot["state"], attempts = 0): ThreadSnapshot => ({ state, attempts });

const run = (start: ThreadSnapshot, ...events: ThreadEvent["kind"][]): ThreadSnapshot =>
  events.reduce<ThreadSnapshot>((snap, kind) => nextThread(snap, { kind } as ThreadEvent), start);

describe("caminhos felizes", () => {
  it("confirma a consulta original", () => {
    expect(run(INITIAL_THREAD, "CONFIRMOU")).toEqual(at("CONFIRMADO"));
  });

  it("cancela", () => {
    expect(run(INITIAL_THREAD, "CANCELOU")).toEqual(at("CANCELADO"));
  });

  it("remarca: proposta enviada → sim → REMARCADO", () => {
    const proposed = run(INITIAL_THREAD, "PROPOSTA_ENVIADA");
    expect(proposed).toEqual(at("AGUARDANDO_CONFIRMACAO"));
    expect(run(proposed, "PROPOSTA_ACEITA")).toEqual(at("REMARCADO"));
  });

  it("propor horário não gasta tentativa — negociar não é falhar", () => {
    expect(run(INITIAL_THREAD, "PROPOSTA_ENVIADA").attempts).toBe(0);
  });
});

describe("teto de tentativas", () => {
  it("primeira falha reabre a conversa, segunda escala", () => {
    const first = run(INITIAL_THREAD, "NAO_ENTENDI");
    expect(first).toEqual(at("AGUARDANDO_RESPOSTA", 1));

    const second = run(first, "NAO_ENTENDI");
    expect(second).toEqual(at("ESCALADO", 2));
  });

  it("escala com MAX_ATTEMPTS falhas, qualquer que seja o motivo", () => {
    expect(run(INITIAL_THREAD, "HORARIO_INDISPONIVEL", "NAO_ENTENDI").state).toBe("ESCALADO");
    expect(run(INITIAL_THREAD, "PROPOSTA_ENVIADA", "PROPOSTA_RECUSADA", "NAO_ENTENDI").state).toBe(
      "ESCALADO",
    );
    expect(MAX_ATTEMPTS).toBe(2);
  });

  it("attempts NÃO zera depois de sucesso — senão o laço volta", () => {
    const afterFailure = run(INITIAL_THREAD, "NAO_ENTENDI");
    const afterSuccess = run(afterFailure, "PROPOSTA_ENVIADA", "PROPOSTA_ACEITA");
    expect(afterSuccess).toEqual(at("REMARCADO", 1));

    // A próxima falha já estoura o teto, mesmo com remarcação bem-sucedida no meio.
    expect(run(afterSuccess, "NAO_ENTENDI").state).toBe("ESCALADO");
  });

  it("proposta recusada devolve à negociação e conta tentativa", () => {
    const proposed = run(INITIAL_THREAD, "PROPOSTA_ENVIADA");
    expect(run(proposed, "PROPOSTA_RECUSADA")).toEqual(at("AGUARDANDO_RESPOSTA", 1));
  });
});

describe('"sim" fora de ordem não grava nada', () => {
  it("PROPOSTA_ACEITA sem proposta pendente vira tentativa frustrada", () => {
    const stray = nextThread(INITIAL_THREAD, { kind: "PROPOSTA_ACEITA" });
    expect(stray.state).not.toBe("REMARCADO");
    expect(stray).toEqual(at("AGUARDANDO_RESPOSTA", 1));
  });
});

describe("estados terminais absorvem eventos", () => {
  it("conversa escalada não volta a ser dirigida pelo bot", () => {
    const escalated = at("ESCALADO", 2);
    for (const kind of [
      "CONFIRMOU",
      "CANCELOU",
      "PROPOSTA_ENVIADA",
      "PROPOSTA_ACEITA",
      "NAO_ENTENDI",
    ] as const) {
      expect(nextThread(escalated, { kind })).toEqual(escalated);
    }
    expect(isBotActive("ESCALADO")).toBe(false);
  });

  it("cancelada é definitiva", () => {
    const cancelled = at("CANCELADO");
    expect(nextThread(cancelled, { kind: "CONFIRMOU" })).toEqual(cancelled);
    expect(isTerminalThread("CANCELADO")).toBe(true);
  });

  it("reentrega do MESMO evento em estado terminal é no-op (idempotência)", () => {
    const escalated = at("ESCALADO", 2);
    expect(nextThread(nextThread(escalated, { kind: "NAO_ENTENDI" }), { kind: "NAO_ENTENDI" })).toEqual(
      escalated,
    );
  });
});

describe("confirmado e remarcado permanecem reabríveis", () => {
  it("paciente que confirmou pode cancelar depois", () => {
    expect(isTerminalThread("CONFIRMADO")).toBe(false);
    expect(run(at("CONFIRMADO"), "CANCELOU")).toEqual(at("CANCELADO"));
  });

  it("paciente que remarcou pode pedir de novo, sob o mesmo teto", () => {
    expect(isTerminalThread("REMARCADO")).toBe(false);
    expect(run(at("REMARCADO", 1), "PROPOSTA_ENVIADA").state).toBe("AGUARDANDO_CONFIRMACAO");
  });
});

describe("ESCALAR manual", () => {
  it("leva a ESCALADO de qualquer estado ativo, sem gastar tentativa", () => {
    expect(run(INITIAL_THREAD, "ESCALAR")).toEqual(at("ESCALADO", 0));
    expect(run(at("AGUARDANDO_CONFIRMACAO", 1), "ESCALAR")).toEqual(at("ESCALADO", 1));
  });
});
