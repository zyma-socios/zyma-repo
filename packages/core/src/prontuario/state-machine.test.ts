import { describe, expect, it } from "vitest";
import type { DraftState } from "@repo/contracts";
import { InvalidTransitionError } from "../errors";
import { assertTransition, canTransition, isTerminal, nextStates } from "./state-machine";

const HAPPY_PATH: DraftState[] = [
  "GRAVANDO",
  "TRANSCREVENDO",
  "ESTRUTURANDO",
  "AGUARDANDO_REVISAO",
  "APROVADO",
];

describe("máquina de estados do ProntuarioDraft", () => {
  it("permite cada passo do caminho feliz", () => {
    for (let i = 0; i < HAPPY_PATH.length - 1; i++) {
      expect(canTransition(HAPPY_PATH[i]!, HAPPY_PATH[i + 1]!)).toBe(true);
    }
  });

  it("rejeita pular etapas (GRAVANDO → APROVADO)", () => {
    expect(canTransition("GRAVANDO", "APROVADO")).toBe(false);
    expect(() => assertTransition("GRAVANDO", "APROVADO")).toThrow(InvalidTransitionError);
  });

  it("rejeita voltar atrás (ESTRUTURANDO → GRAVANDO)", () => {
    expect(canTransition("ESTRUTURANDO", "GRAVANDO")).toBe(false);
  });

  it("APROVADO é terminal e imutável", () => {
    expect(isTerminal("APROVADO")).toBe(true);
    expect(nextStates("APROVADO")).toHaveLength(0);
    expect(canTransition("APROVADO", "AGUARDANDO_REVISAO")).toBe(false);
  });

  it("só o estado anterior correto destrava a aprovação", () => {
    expect(nextStates("AGUARDANDO_REVISAO")).toEqual(["APROVADO", "DESCARTADO"]);
    expect(canTransition("ESTRUTURANDO", "APROVADO")).toBe(false);
  });

  it("FALHOU permite retry do ponto certo, mas nunca aprovação direta", () => {
    expect(canTransition("TRANSCREVENDO", "FALHOU")).toBe(true);
    expect(canTransition("FALHOU", "ESTRUTURANDO")).toBe(true);
    expect(canTransition("FALHOU", "TRANSCREVENDO")).toBe(true);
    expect(canTransition("FALHOU", "APROVADO")).toBe(false);
  });

  it("DESCARTADO é terminal e alcançável de todo estado não-aprovado", () => {
    expect(isTerminal("DESCARTADO")).toBe(true);
    for (const from of ["GRAVANDO", "TRANSCREVENDO", "ESTRUTURANDO", "AGUARDANDO_REVISAO", "FALHOU"] as const) {
      expect(canTransition(from, "DESCARTADO")).toBe(true);
    }
    expect(canTransition("APROVADO", "DESCARTADO")).toBe(false);
  });
});
