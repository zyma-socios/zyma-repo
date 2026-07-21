import { describe, expect, it } from "vitest";
import { isAffirmative, isNegative, isOptOut, normalizeReply } from "./affirmation";

describe("normalizeReply", () => {
  it("tira acento, caixa e pontuação", () => {
    expect(normalizeReply("Sim, confirmo!")).toBe("sim confirmo");
    expect(normalizeReply("  ÓTIMO  ")).toBe("otimo");
    expect(normalizeReply("às 16")).toBe("as 16");
  });
});

describe("isAffirmative — o único predicado que destrava gravação", () => {
  it("aceita as formas puras de sim", () => {
    for (const reply of [
      "sim",
      "Sim",
      "SIM",
      "sim!",
      "  sim  ",
      "s",
      "confirmo",
      "Confirmo.",
      "pode ser",
      "ok",
      "OK!",
      "isso mesmo",
      "combinado",
      "beleza",
      "tudo bem",
      "estarei lá",
      "confirmo presença",
    ]) {
      expect(isAffirmative(reply), `esperava afirmativo: ${reply}`).toBe(true);
    }
  });

  it("aceita polegar sozinho, inclusive com tom de pele e repetido", () => {
    expect(isAffirmative("\u{1F44D}")).toBe(true);
    expect(isAffirmative("\u{1F44D}\u{1F3FD}")).toBe(true);
    expect(isAffirmative("\u{1F44D}\u{1F44D}")).toBe(true);
    expect(isAffirmative("\u{1F44C}")).toBe(true);
  });

  it("REJEITA contraproposta que começa com sim — o caso que grava o horário errado", () => {
    expect(isAffirmative("sim, mas às 16")).toBe(false);
    expect(isAffirmative("sim, pode ser quinta?")).toBe(false);
    expect(isAffirmative("sim mas só de manhã")).toBe(false);
    expect(isAffirmative("ok, mas prefiro outro dia")).toBe(false);
  });

  it("REJEITA sim condicionado a terceiro", () => {
    expect(isAffirmative("sim, se a doutora puder")).toBe(false);
    expect(isAffirmative("acho que sim")).toBe(false);
    expect(isAffirmative("sim?")).toBe(true); // "sim?" sozinho ainda é sim
    expect(isAffirmative("talvez sim talvez não")).toBe(false);
  });

  it("REJEITA negação e vazio", () => {
    expect(isAffirmative("não")).toBe(false);
    expect(isAffirmative("")).toBe(false);
    expect(isAffirmative(null)).toBe(false);
    expect(isAffirmative(undefined)).toBe(false);
    expect(isAffirmative("\u{1F44E}")).toBe(false);
  });
});

describe("isNegative", () => {
  it("reconhece recusa pura", () => {
    for (const reply of ["não", "nao", "Não.", "n", "não posso", "não vou poder", "cancelar"]) {
      expect(isNegative(reply), `esperava negativo: ${reply}`).toBe(true);
    }
  });

  it("não trata contraproposta como recusa — quem decide é o LLM", () => {
    expect(isNegative("não posso quinta, pode sexta?")).toBe(false);
    expect(isNegative("nesse horário não, mas às 16 sim")).toBe(false);
  });

  it("não confunde com afirmação", () => {
    expect(isNegative("sim")).toBe(false);
  });
});

describe("isOptOut — LGPD, vira consent.revoked", () => {
  it("reconhece pedido de sair do canal", () => {
    for (const reply of ["parar", "PARAR", "sair", "stop", "não quero receber", "descadastrar"]) {
      expect(isOptOut(reply), `esperava opt-out: ${reply}`).toBe(true);
    }
  });

  it('"cancelar" é cancelar a CONSULTA, não sair do canal', () => {
    expect(isOptOut("cancelar")).toBe(false);
    expect(isNegative("cancelar")).toBe(true);
  });
});
