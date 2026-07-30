import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { StructuredProntuarioSchema } from "@repo/contracts";
import { LLMError } from "../errors";
import {
  PRONTUARIO_FIELDS,
  SCRIBE_DICTATION_PROMPT,
  SCRIBE_SYSTEM_PROMPT,
} from "./prompt";
import { GeminiLLMAdapter, toGeminiSchema } from "./gemini-llm";

type GeminiBody = {
  systemInstruction: { parts: { text: string }[] };
  contents: { role: string; parts: { text: string }[] }[];
  generationConfig: { responseMimeType: string; responseSchema: unknown };
};

type CapturedCall = { url: string; headers: Record<string, string>; body: GeminiBody };

/** Stub de fetch que captura as chamadas e devolve `text` como candidato. */
function stubFetch(text: string | undefined): CapturedCall[] {
  const calls: CapturedCall[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown, init?: RequestInit) => {
      calls.push({
        url: String(url),
        headers: (init?.headers ?? {}) as Record<string, string>,
        body: JSON.parse(String(init?.body)) as GeminiBody,
      });
      return {
        ok: true,
        json: async () => ({
          candidates: text === undefined ? [] : [{ content: { parts: [{ text }] } }],
        }),
      };
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("toGeminiSchema (responseSchema derivado do contrato Zod)", () => {
  const schema = toGeminiSchema(z.toJSONSchema(StructuredProntuarioSchema));

  it("objeto raiz com as 13 keys na ordem canônica do contrato", () => {
    expect(schema.type).toBe("OBJECT");
    expect(schema.propertyOrdering).toEqual(PRONTUARIO_FIELDS.map((f) => f.key));
  });

  it("listas viram ARRAY de STRING; textos viram STRING", () => {
    expect(schema.properties?.medicacoesEmUso).toMatchObject({
      type: "ARRAY",
      items: { type: "STRING" },
    });
    expect(schema.properties?.queixaPrincipal?.type).toBe("STRING");
  });

  it("13 campos opcionais: sem required; sem campos que o v1beta rejeita", () => {
    expect(schema.required).toBeUndefined();
    const raw = JSON.stringify(schema);
    expect(raw).not.toContain("$schema");
    expect(raw).not.toContain("additionalProperties");
  });

  it("preserva as descriptions clínicas do contrato", () => {
    expect(schema.properties?.evolucao?.description).toContain("retorno");
  });
});

describe("GeminiLLMAdapter", () => {
  it("sem chave (opções e GEMINI_API_KEYS vazios) → LLMError na construção", () => {
    vi.stubEnv("GEMINI_API_KEYS", "");
    expect(() => new GeminiLLMAdapter()).toThrow(LLMError);
  });

  it("mode DITADO envia o prompt de narração; sem modo, o de diálogo", async () => {
    const calls = stubFetch('{"queixaPrincipal":"dor de cabeça"}');
    const adapter = new GeminiLLMAdapter({ apiKeys: ["k1"] });

    await adapter.structure({ kind: "texto", transcript: "t", mode: "DITADO" });
    await adapter.structure({ kind: "texto", transcript: "t" });

    expect(calls[0]?.body.systemInstruction.parts[0]?.text).toBe(SCRIBE_DICTATION_PROMPT);
    expect(calls[1]?.body.systemInstruction.parts[0]?.text).toBe(SCRIBE_SYSTEM_PROMPT);
  });

  it("transcript + hints entram no user message compartilhado", async () => {
    const calls = stubFetch("{}");
    await new GeminiLLMAdapter({ apiKeys: ["k1"] }).structure({
      kind: "texto",
      transcript: "paciente com tosse",
      hints: { especialidade: "pneumo" },
    });

    expect(calls[0]?.body.contents[0]?.parts[0]?.text).toBe(
      "Transcrição:\npaciente com tosse\n\nContexto:\n- especialidade: pneumo",
    );
  });

  it("valida com o schema e devolve o JSON estruturado do modelo", async () => {
    stubFetch('{"queixaPrincipal":"dor","medicacoesEmUso":["losartana 50 mg"]}');
    const result = await new GeminiLLMAdapter({ apiKeys: ["k1"] }).structure({
      kind: "texto",
      transcript: "t",
    });

    expect(result.queixaPrincipal).toBe("dor");
    expect(result.medicacoesEmUso).toEqual(["losartana 50 mg"]);
  });

  it("chave viaja no header x-goog-api-key (não na URL), com round-robin", async () => {
    const calls = stubFetch("{}");
    const adapter = new GeminiLLMAdapter({ apiKeys: ["k1", "k2"] });

    await adapter.structure({ kind: "texto", transcript: "t" });
    await adapter.structure({ kind: "texto", transcript: "t" });
    await adapter.structure({ kind: "texto", transcript: "t" });

    expect(calls.map((c) => c.headers["x-goog-api-key"])).toEqual(["k1", "k2", "k1"]);
    expect(calls[0]?.url).not.toContain("k1");
  });

  it("resposta sem candidato/texto → LLMError (não prontuário vazio 'válido')", async () => {
    stubFetch(undefined);
    await expect(
      new GeminiLLMAdapter({ apiKeys: ["k1"] }).structure({ kind: "texto", transcript: "t" }),
    ).rejects.toThrow(LLMError);
  });

  it("HTTP não-2xx → LLMError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 400, text: async () => "INVALID_ARGUMENT" })),
    );
    await expect(
      new GeminiLLMAdapter({ apiKeys: ["k1"] }).structure({ kind: "texto", transcript: "t" }),
    ).rejects.toThrow(LLMError);
  });
});
