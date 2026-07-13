import { describe, expect, it } from "vitest";
import {
  SCRIBE_DICTATION_PROMPT,
  SCRIBE_SYSTEM_PROMPT,
  scribeSystemPromptFromMode,
  scribeUserContent,
} from "./prompt";

describe("scribeSystemPromptFromMode (D4: modo tipado no request)", () => {
  it("DITADO seleciona o prompt de narração", () => {
    expect(scribeSystemPromptFromMode("DITADO")).toBe(SCRIBE_DICTATION_PROMPT);
  });

  it("sem modo (default) seleciona o prompt de diálogo", () => {
    expect(scribeSystemPromptFromMode(undefined)).toBe(SCRIBE_SYSTEM_PROMPT);
  });

  it("AMBIENTE explícito seleciona o prompt de diálogo", () => {
    expect(scribeSystemPromptFromMode("AMBIENTE")).toBe(SCRIBE_SYSTEM_PROMPT);
  });
});

describe("scribeUserContent (user message compartilhado entre adapters)", () => {
  it("sem hints: só a transcrição, sem bloco Contexto", () => {
    expect(scribeUserContent({ transcript: "olá" })).toBe("Transcrição:\nolá");
  });

  it("com hints: anexa o bloco Contexto, um hint por linha", () => {
    const content = scribeUserContent({
      transcript: "olá",
      hints: { especialidade: "cardiologia", retorno: "sim" },
    });
    expect(content).toBe(
      "Transcrição:\nolá\n\nContexto:\n- especialidade: cardiologia\n- retorno: sim",
    );
  });

  it("hints vazio ({}) não gera bloco Contexto", () => {
    expect(scribeUserContent({ transcript: "olá", hints: {} })).toBe("Transcrição:\nolá");
  });
});
