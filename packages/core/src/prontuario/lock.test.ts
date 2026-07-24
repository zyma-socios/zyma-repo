import { describe, expect, it } from "vitest";
import {
  EDIT_WINDOW_MS,
  cancellationOutcome,
  prontuarioLock,
} from "./lock";

const APROVADO = new Date("2026-07-24T10:00:00.000Z");
/** `t` ms depois da aprovação. */
const em = (ms: number) => new Date(APROVADO.getTime() + ms);

describe("prontuarioLock — a janela de 30 minutos", () => {
  it("a janela é de 30 minutos", () => {
    expect(EDIT_WINDOW_MS).toBe(30 * 60_000);
  });

  it("logo após aprovar, edita direto", () => {
    const s = prontuarioLock({ signedAt: APROVADO }, em(0));
    expect(s).toMatchObject({
      locked: false,
      mode: "EDICAO",
      reason: "JANELA_ABERTA",
      remainingMs: EDIT_WINDOW_MS,
    });
  });

  /*
   * A BORDA EXATA — item explícito do DoD. Um teste em "29 min" e outro em
   * "31 min" passaria com qualquer comparação (>, >=, > por um segundo); só
   * estes dois fixam o milissegundo.
   */
  it("aos 29:59,999 AINDA edita", () => {
    const s = prontuarioLock({ signedAt: APROVADO }, em(EDIT_WINDOW_MS - 1));
    expect(s.locked).toBe(false);
    expect(s.mode).toBe("EDICAO");
    expect(s.remainingMs).toBe(1);
  });

  it("aos 30:00,000 em ponto JÁ é adendo", () => {
    const s = prontuarioLock({ signedAt: APROVADO }, em(EDIT_WINDOW_MS));
    expect(s.locked).toBe(true);
    expect(s.mode).toBe("ADENDO");
    expect(s.reason).toBe("PRAZO_EXPIRADO");
    expect(s.remainingMs).toBe(0);
  });

  it("muito depois segue travado, sem tempo negativo", () => {
    const s = prontuarioLock({ signedAt: APROVADO }, em(30 * 24 * 3_600_000));
    expect(s.locked).toBe(true);
    expect(s.remainingMs).toBe(0);
  });

  it("assinatura ICP trava NA HORA, mesmo dentro dos 30 minutos", () => {
    /*
     * Um PDF assinado digitalmente e um conteúdo que ainda muda são
     * incompatíveis: a assinatura passaria a atestar um texto que não é o
     * assinado. Por isso o ICP vence o relógio.
     */
    const s = prontuarioLock(
      { signedAt: APROVADO, icpSignedAt: em(60_000) },
      em(120_000), // 2 min depois de aprovar: janela ainda aberta pelo tempo
    );
    expect(s.locked).toBe(true);
    expect(s.mode).toBe("ADENDO");
    expect(s.reason).toBe("ASSINADO_ICP");
  });

  it("icpSignedAt nulo não trava", () => {
    const s = prontuarioLock({ signedAt: APROVADO, icpSignedAt: null }, em(1_000));
    expect(s.locked).toBe(false);
  });

  it("closesAt é sempre aprovação + 30 min, travado ou não", () => {
    const esperado = new Date(APROVADO.getTime() + EDIT_WINDOW_MS);
    expect(prontuarioLock({ signedAt: APROVADO }, em(0)).closesAt).toEqual(esperado);
    expect(prontuarioLock({ signedAt: APROVADO }, em(9e8)).closesAt).toEqual(esperado);
  });
});

describe("cancellationOutcome — os dois casos de borda", () => {
  it("SEM prontuário aprovado: descarta o rascunho", () => {
    const r = cancellationOutcome({ hasApprovedEntry: false, alreadyCanceled: false });
    expect(r.allowed).toBe(true);
    expect(r.draftAction).toBe("DESCARTAR");
    expect(r.warning).toMatch(/rascunho será descartado/i);
  });

  it("COM prontuário aprovado: PRESERVA o prontuário", () => {
    /*
     * A política do épico. Prontuário aprovado é registro clínico: o CFM prevê
     * retificação por adendo, não apagamento. Cancelar o encontro registra que
     * o atendimento não se concretizou — não apaga a história do paciente.
     */
    const r = cancellationOutcome({ hasApprovedEntry: true, alreadyCanceled: false });
    expect(r.allowed).toBe(true);
    expect(r.draftAction).toBe("PRESERVAR");
    expect(r.warning).toMatch(/preservado/i);
    expect(r.warning).toMatch(/adendo/i);
  });

  it("o aviso NUNCA promete apagar prontuário aprovado", () => {
    /*
     * Se alguém reescrever a copy prometendo exclusão, este teste quebra — e é
     * melhor quebrar aqui do que na primeira clínica que clicar.
     *
     * O regex olha a forma AFIRMATIVA ("será apagado"), não a palavra solta:
     * o texto atual diz "não pode ser apagado", que é o oposto da promessa e
     * precisa continuar passando.
     */
    const r = cancellationOutcome({ hasApprovedEntry: true, alreadyCanceled: false });
    expect(r.warning).not.toMatch(/(será|sera|vai ser) (apagad|exclu[íi]d|removid)/i);
    expect(r.warning).toMatch(/não pode ser apagado/i);
  });

  it("cancelar duas vezes não é permitido", () => {
    const r = cancellationOutcome({ hasApprovedEntry: false, alreadyCanceled: true });
    expect(r.allowed).toBe(false);
    expect(r.error).toBeTruthy();
  });

  it("já cancelado nunca sugere descartar de novo", () => {
    // Repetir o cancelamento não pode virar um segundo descarte de rascunho.
    expect(
      cancellationOutcome({ hasApprovedEntry: false, alreadyCanceled: true }).draftAction,
    ).toBe("PRESERVAR");
  });
});
