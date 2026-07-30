import { describe, expect, it } from "vitest";
import { StructuredProntuarioSchema } from "@repo/contracts";
import type { LLMPort } from "../ports/llm";
import { PRONTUARIO_FIELDS } from "./prompt";
import { StubLLMAdapter } from "./stub-llm";

describe("StubLLMAdapter", () => {
  it("implementa o LLMPort e devolve os 13 campos do contrato", async () => {
    const port: LLMPort = new StubLLMAdapter();
    const result = await port.structure({ kind: "texto", transcript: "qualquer transcrição" });

    expect(() => StructuredProntuarioSchema.parse(result)).not.toThrow();
    for (const { key } of PRONTUARIO_FIELDS) {
      expect(result).toHaveProperty(key);
    }
  });

  it("campos de lista são arrays (contrato do Yan, não strings)", async () => {
    const port: LLMPort = new StubLLMAdapter();
    const result = await port.structure({ kind: "texto", transcript: "x" });

    expect(Array.isArray(result.medicacoesEmUso)).toBe(true);
    expect(Array.isArray(result.alergias)).toBe(true);
    expect(Array.isArray(result.hipotesesDiagnosticas)).toBe(true);
    expect(Array.isArray(result.prescricoes)).toBe(true);
  });

  it("é determinístico e separa sinaisVitais do exameFisico", async () => {
    const port: LLMPort = new StubLLMAdapter();
    const a = await port.structure({ kind: "texto", transcript: "a" });
    const b = await port.structure({ kind: "texto", transcript: "b", mode: "DITADO" });

    expect(a).toEqual(b);
    expect(a.sinaisVitais).toBeTruthy();
    expect(a.exameFisico).not.toContain("PA ");
  });
});
