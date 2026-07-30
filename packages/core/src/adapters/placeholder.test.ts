import { describe, expect, it } from "vitest";
import { DEMO_MARKER } from "@repo/contracts";
import { PlaceholderASRAdapter, PlaceholderLLMAdapter } from "./placeholder";

// Transcrição com todas as palavras-chave, para exercitar TODOS os campos do
// placeholder (que são condicionais por `has(...)`).
const FULL_TRANSCRIPT =
  "dor de cabeça cefaleia pressão losartana dipirona treze por oito rigidez paracetamol";

describe("PlaceholderLLMAdapter (B8) — todo campo com [DEMONSTRAÇÃO]", () => {
  it("prefixa todos os campos preenchidos", async () => {
    const r = await new PlaceholderLLMAdapter().structure({ kind: "texto", transcript: FULL_TRANSCRIPT });
    const textos: string[] = [];
    for (const v of Object.values(r)) {
      if (typeof v === "string") textos.push(v);
      else if (Array.isArray(v)) textos.push(...v);
    }
    expect(textos.length).toBeGreaterThan(0);
    for (const s of textos) expect(s).toContain(DEMO_MARKER);
  });
});

describe("PlaceholderASRAdapter (B8)", () => {
  it("a transcrição fictícia vem marcada", async () => {
    const r = await new PlaceholderASRAdapter().transcribe({ audioUrl: "x", language: "pt-BR" });
    expect(r.transcript).toContain(DEMO_MARKER);
  });
});
