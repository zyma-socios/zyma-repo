import { DRAFT_STATE_TRANSITIONS, type DraftState } from "@repo/contracts";
import { InvalidTransitionError } from "../errors";

/** A transição `from → to` é permitida pela máquina de estados? */
export function canTransition(from: DraftState, to: DraftState): boolean {
  return DRAFT_STATE_TRANSITIONS[from].includes(to);
}

/** Lança InvalidTransitionError se a transição não for permitida. */
export function assertTransition(from: DraftState, to: DraftState): void {
  if (!canTransition(from, to)) {
    throw new InvalidTransitionError(from, to);
  }
}

/** Estado terminal (sem transições de saída) — APROVADO. */
export function isTerminal(state: DraftState): boolean {
  return DRAFT_STATE_TRANSITIONS[state].length === 0;
}

/** Próximos estados válidos a partir de `from`. */
export function nextStates(from: DraftState): readonly DraftState[] {
  return DRAFT_STATE_TRANSITIONS[from];
}
