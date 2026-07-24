import { PRONTUARIO_EDIT_WINDOW_MIN } from "@repo/contracts";

/**
 * TRAVA DO PRONTUÁRIO e política de CANCELAMENTO (Épico 30) — funções puras.
 *
 * Vivem em `@repo/core` porque a mesma pergunta é feita em três lugares que
 * não podem discordar: a UI (oferece "editar" ou "adicionar adendo"), a action
 * de salvar edição (aceita ou recusa) e a action de adendo (exige que esteja
 * travado). Três cópias de uma regra com prazo é como um prontuário acaba
 * editável na tela e recusado no servidor — ou, pior, o contrário.
 */

export const EDIT_WINDOW_MS = PRONTUARIO_EDIT_WINDOW_MIN * 60_000;

export interface ProntuarioLockInput {
  /** Aprovação lógica do prontuário: é daqui que corre a janela. */
  signedAt: Date;
  /** Assinatura ICP, quando houver. Trava na hora, independente do relógio. */
  icpSignedAt?: Date | null;
}

export interface ProntuarioLockState {
  locked: boolean;
  /** O que a UI deve oferecer. */
  mode: "EDICAO" | "ADENDO";
  /** Por que travou — a UI explica em vez de só desabilitar o botão. */
  reason: "JANELA_ABERTA" | "PRAZO_EXPIRADO" | "ASSINADO_ICP";
  /** Instante em que a janela fecha (ou fechou). */
  closesAt: Date;
  /** Quanto falta, em ms. Zero quando já travou. */
  remainingMs: number;
}

/**
 * O prontuário ainda aceita edição direta?
 *
 * Duas coisas travam, e a ordem importa: **assinatura ICP trava na hora**,
 * mesmo dentro dos 30 minutos. Um PDF assinado digitalmente e um conteúdo que
 * ainda muda são coisas incompatíveis — a assinatura passaria a atestar um
 * texto que não é mais o assinado.
 *
 * ⚠️ A BORDA, que o DoD manda testar: travado quando `decorrido >= 30 min`.
 * Aos 29:59,999 ainda edita; aos 30:00,000 em ponto já é adendo. Escolhi o
 * fechado (`>=`) porque "depois de 30 minutos não aceita mais" é uma promessa
 * ao usuário sobre um prazo — e prazo de registro médico-legal se resolve a
 * favor da trava, nunca a favor da edição.
 */
export function prontuarioLock(
  entry: ProntuarioLockInput,
  now: Date,
): ProntuarioLockState {
  const closesAt = new Date(entry.signedAt.getTime() + EDIT_WINDOW_MS);

  if (entry.icpSignedAt) {
    return {
      locked: true,
      mode: "ADENDO",
      reason: "ASSINADO_ICP",
      closesAt,
      remainingMs: 0,
    };
  }

  const elapsed = now.getTime() - entry.signedAt.getTime();
  const locked = elapsed >= EDIT_WINDOW_MS;

  return {
    locked,
    mode: locked ? "ADENDO" : "EDICAO",
    reason: locked ? "PRAZO_EXPIRADO" : "JANELA_ABERTA",
    closesAt,
    // `Math.max(0, ...)` e não o valor cru: relógio adiantado no cliente daria
    // "faltam -3 minutos" na tela.
    remainingMs: Math.max(0, EDIT_WINDOW_MS - elapsed),
  };
}

/* ── Cancelamento de encontro ─────────────────────────────────────────── */

export interface CancellationInput {
  /** Existe `ProntuarioEntry`? Ou seja: o prontuário já foi APROVADO. */
  hasApprovedEntry: boolean;
  /** Já cancelado antes. */
  alreadyCanceled: boolean;
}

export interface CancellationOutcome {
  allowed: boolean;
  /** Motivo da recusa, quando `allowed` é falso. */
  error?: string;
  /**
   * O que fazer com o rascunho.
   * - `DESCARTAR`: nunca virou prontuário, então não há registro a preservar;
   * - `PRESERVAR`: já existe `ProntuarioEntry` — é registro clínico.
   */
  draftAction: "DESCARTAR" | "PRESERVAR";
  /** Frase mostrada no diálogo ANTES de confirmar. */
  warning: string;
}

/**
 * O que acontece ao cancelar — os dois casos de borda do Épico 30.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POLÍTICA (decidida neste épico, registrada aqui de propósito):
 *
 * **Encontro COM prontuário aprovado: o prontuário é PRESERVADO.** Ele é
 * registro clínico do que de fato aconteceu com o paciente; o CFM prevê
 * retificação por adendo, não apagamento. Cancelar o encontro registra que
 * aquele atendimento não se concretizou como previsto — não apaga a história.
 * Quem precisar corrigir o conteúdo usa adendo.
 *
 * **Encontro SEM prontuário aprovado: o rascunho é DESCARTADO.** Rascunho não
 * é registro médico-legal: é trabalho em andamento, e nunca foi assinado por
 * ninguém. Guardá-lo criaria um acervo de textos não revisados com aparência
 * de prontuário — pior do que não guardar.
 *
 * O que este código NÃO faz, em nenhum dos dois casos: apagar `ProntuarioEntry`
 * ou `Document`. A FK do adendo é `ON DELETE RESTRICT` justamente para o banco
 * recusar, caso alguém tente por outro caminho.
 * ─────────────────────────────────────────────────────────────────────────
 */
export function cancellationOutcome(input: CancellationInput): CancellationOutcome {
  if (input.alreadyCanceled) {
    return {
      allowed: false,
      error: "Este encontro já foi cancelado.",
      draftAction: "PRESERVAR",
      warning: "",
    };
  }

  if (input.hasApprovedEntry) {
    return {
      allowed: true,
      draftAction: "PRESERVAR",
      warning:
        "O prontuário já aprovado deste encontro será PRESERVADO — é registro clínico e não pode ser apagado. O encontro fica marcado como cancelado, com o motivo. Para corrigir o conteúdo, use adendo.",
    };
  }

  return {
    allowed: true,
    draftAction: "DESCARTAR",
    warning:
      "Este encontro ainda não tem prontuário aprovado. O rascunho será descartado e não entra no histórico do paciente. Não dá para desfazer.",
  };
}
