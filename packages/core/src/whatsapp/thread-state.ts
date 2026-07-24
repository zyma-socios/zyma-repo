import type { ThreadState } from "@repo/contracts";

/**
 * Máquina de estados da conversa de lembrete.
 *
 * Existe para responder duas perguntas que o resto do fluxo não pode responder
 * sozinho: **o bot ainda deve falar?** e **esta mensagem já foi processada?**
 *
 * Reducer puro, no espírito de `prontuario/state-machine.ts`, mas aqui as
 * transições não cabem numa tabela declarativa em @repo/contracts: elas
 * dependem do contador de tentativas, então tabela e reducer divergiriam. A
 * fonte única é esta função.
 */

/**
 * Tentativas frustradas toleradas antes de entregar a conversa para um humano.
 *
 * Frustrada = não entendemos a resposta, o horário pedido estava ocupado, ou o
 * paciente recusou a proposta. Duas é o que o time definiu: uma repergunta é
 * cortesia, duas já é o bot insistindo com alguém que não está sendo atendido.
 */
export const MAX_ATTEMPTS = 2;

export type ThreadEvent =
  /** Resposta livre entendida como confirmação da consulta original. */
  | { kind: "CONFIRMOU" }
  /** Resposta livre entendida como cancelamento. */
  | { kind: "CANCELOU" }
  /** Pediu remarcação, horário está livre → proposta enviada, aguarda "sim". */
  | { kind: "PROPOSTA_ENVIADA" }
  /** Pediu remarcação, mas o horário está ocupado. */
  | { kind: "HORARIO_INDISPONIVEL" }
  /** Não deu para entender a resposta (ou veio ambígua: "semana que vem"). */
  | { kind: "NAO_ENTENDI" }
  /** "Sim" determinístico sobre uma proposta pendente. */
  | { kind: "PROPOSTA_ACEITA" }
  /** Recusou a proposta que fizemos. */
  | { kind: "PROPOSTA_RECUSADA" }
  /** Alguém da clínica assumiu, ou o paciente pediu para sair do canal. */
  | { kind: "ESCALAR" };

export interface ThreadSnapshot {
  readonly state: ThreadState;
  readonly attempts: number;
}

/** Estado da conversa recém-criada, no momento em que o lembrete sai. */
export const INITIAL_THREAD: ThreadSnapshot = {
  state: "AGUARDANDO_RESPOSTA",
  attempts: 0,
};

/**
 * Estados que absorvem qualquer evento posterior.
 *
 * CANCELADO e ESCALADO são definitivos: no primeiro não há mais consulta para
 * negociar; no segundo um humano assumiu e o bot voltar a falar por cima seria
 * pior que o silêncio.
 *
 * CONFIRMADO e REMARCADO **não** entram aqui de propósito — o paciente
 * confirma hoje e amanhã descobre que não pode. Reabrir é o comportamento
 * correto, e o teto de tentativas continua valendo porque `attempts` nunca
 * zera.
 */
export function isTerminalThread(state: ThreadState): boolean {
  return state === "CANCELADO" || state === "ESCALADO";
}

/** O bot ainda pode responder nesta conversa? */
export function isBotActive(state: ThreadState): boolean {
  return !isTerminalThread(state);
}

/**
 * Aplica um evento à conversa.
 *
 * Nunca lança: uma mensagem inesperada de paciente é entrada normal, não bug.
 * Evento fora de ordem vira tentativa frustrada, que é o caminho que leva à
 * escalação — exatamente o que se quer quando o bot se perdeu.
 *
 * `attempts` é **monotônico por consulta**: não zera entre o lembrete de 24h e
 * o de 2h, nem depois de uma remarcação bem-sucedida. Zerar devolveria ao
 * paciente um novo par de tentativas a cada disparo e recriaria o laço que o
 * teto existe para cortar.
 */
export function nextThread(current: ThreadSnapshot, event: ThreadEvent): ThreadSnapshot {
  // Terminal absorve tudo — inclusive reentrega da mesma mensagem pela Meta.
  if (isTerminalThread(current.state)) return current;

  if (event.kind === "ESCALAR") {
    return { state: "ESCALADO", attempts: current.attempts };
  }

  if (event.kind === "CONFIRMOU") {
    return { state: "CONFIRMADO", attempts: current.attempts };
  }

  if (event.kind === "CANCELOU") {
    return { state: "CANCELADO", attempts: current.attempts };
  }

  if (event.kind === "PROPOSTA_ENVIADA") {
    return { state: "AGUARDANDO_CONFIRMACAO", attempts: current.attempts };
  }

  if (event.kind === "PROPOSTA_ACEITA") {
    // Só vale sobre uma proposta pendente. "Sim" solto em outro estado é
    // protocolo quebrado: conta como tentativa frustrada em vez de gravar.
    if (current.state !== "AGUARDANDO_CONFIRMACAO") {
      return applyFailure(current);
    }
    return { state: "REMARCADO", attempts: current.attempts };
  }

  return applyFailure(current);
}

function applyFailure(current: ThreadSnapshot): ThreadSnapshot {
  const attempts = current.attempts + 1;

  if (attempts >= MAX_ATTEMPTS) {
    return { state: "ESCALADO", attempts };
  }

  // Uma proposta recusada volta a conversa para o começo da negociação.
  return { state: "AGUARDANDO_RESPOSTA", attempts };
}
