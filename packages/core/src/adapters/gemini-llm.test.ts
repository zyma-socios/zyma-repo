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

/**
 * Modelo EXPLÍCITO em todo construtor: o adapter não tem padrão, e a ausência
 * é `LLMError` no construtor (20/08/2026). O valor aqui é só um id plausível —
 * nenhum teste deste arquivo fala com a API de verdade.
 */
const MODELO = "gemini-3.5-flash-lite";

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
    /* Afirma QUAL das duas checagens do construtor disparou: sem isto, o dia em
       que a checagem de chave sumir este teste continua verde pela checagem de
       modelo, que também lança aqui. */
    expect(() => new GeminiLLMAdapter()).toThrow(/nenhuma chave de API/);
  });

  /**
   * ═════════════════════════════════════════════════════════════════════════
   * ☠️ NÃO HÁ MODELO PADRÃO — e a falta dele é erro de ARRANQUE.
   *
   * O padrão em código apodreceu DUAS vezes (`gemini-2.0-flash`, e antes dele o
   * comentário culpava o `gemini-2.5-flash`); em 20/08/2026 o `2.0-flash` estava
   * dando 404 no `generateContent` e derrubou uma consulta real. A troca é
   * deliberada: sem `GEMINI_MODEL`, produção quebra no arranque em vez de
   * quebrar no meio da consulta, depois de o ASR já ter sido pago.
   *
   * Esta trava mora em `@repo/core` porque é aqui que a decisão mora — quem
   * rodar só a suíte deste pacote precisa ser avisado (regra do `AGENTS.md`:
   * *trava mora no pacote onde o comportamento mora*).
   * ═════════════════════════════════════════════════════════════════════════
   */
  it("sem `model` e sem GEMINI_MODEL → LLMError na construção, com o próximo passo junto", () => {
    /* ☠️ `undefined`, NÃO `""`. Esta trava nasceu INVERTIDA com `stubEnv(…, "")`:
       string vazia não é nullish, o `??` para nela e o ramo do padrão nunca é
       executado — o teste ficava VERDE com `?? "gemini-2.0-flash"` de volta no
       construtor, que é exatamente a mutação que ele existe para matar.
       `vi.stubEnv(nome, undefined)` APAGA a variável; é o único jeito de o
       terceiro operando do `??` chegar a rodar. */
    vi.stubEnv("GEMINI_MODEL", undefined);

    const erro = (() => {
      try {
        new GeminiLLMAdapter({ apiKeys: ["k1"] });
        return null;
      } catch (e) {
        return e as LLMError;
      }
    })();

    expect(erro).toBeInstanceOf(LLMError);
    const msg = erro!.message;
    // (1) o que setar
    expect(msg).toContain("GEMINI_MODEL");
    // (2) como descobrir os válidos
    expect(msg).toContain("https://generativelanguage.googleapis.com/v1beta/models");
    // (3) a armadilha: ListModels não prova generateContent
    expect(msg).toContain("ListModels");
    expect(msg).toContain("generateContent");
    // (4) e não lança um padrão de volta disfarçado de sugestão obrigatória
    expect(msg).toContain("Não existe padrão em código");
  });

  it("string em branco NÃO conta como modelo (GEMINI_MODEL='   ')", () => {
    vi.stubEnv("GEMINI_MODEL", "   ");
    expect(() => new GeminiLLMAdapter({ apiKeys: ["k1"] })).toThrow(/modelo não definido/);
  });

  it("GEMINI_MODEL do ambiente é o modelo usado na URL (o outro sentido da trava)", async () => {
    vi.stubEnv("GEMINI_MODEL", "gemini-3.1-flash-lite");
    const calls = stubFetch("{}");

    await new GeminiLLMAdapter({ apiKeys: ["k1"] }).structure({ kind: "texto", transcript: "t" });

    expect(calls[0]?.url).toContain("gemini-3.1-flash-lite:generateContent");
  });

  it("`model` nas opções vence a env", async () => {
    vi.stubEnv("GEMINI_MODEL", "gemini-3.1-flash-lite");
    const calls = stubFetch("{}");

    await new GeminiLLMAdapter({ apiKeys: ["k1"], model: "gemini-3.5-flash" }).structure({
      kind: "texto",
      transcript: "t",
    });

    expect(calls[0]?.url).toContain("gemini-3.5-flash:generateContent");
  });

  it("mode DITADO envia o prompt de narração; sem modo, o de diálogo", async () => {
    const calls = stubFetch('{"queixaPrincipal":"dor de cabeça"}');
    const adapter = new GeminiLLMAdapter({ apiKeys: ["k1"], model: MODELO });

    await adapter.structure({ kind: "texto", transcript: "t", mode: "DITADO" });
    await adapter.structure({ kind: "texto", transcript: "t" });

    expect(calls[0]?.body.systemInstruction.parts[0]?.text).toBe(SCRIBE_DICTATION_PROMPT);
    expect(calls[1]?.body.systemInstruction.parts[0]?.text).toBe(SCRIBE_SYSTEM_PROMPT);
  });

  it("transcript + hints entram no user message compartilhado", async () => {
    const calls = stubFetch("{}");
    await new GeminiLLMAdapter({ apiKeys: ["k1"], model: MODELO }).structure({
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
    const result = await new GeminiLLMAdapter({ apiKeys: ["k1"], model: MODELO }).structure({
      kind: "texto",
      transcript: "t",
    });

    expect(result.queixaPrincipal).toBe("dor");
    expect(result.medicacoesEmUso).toEqual(["losartana 50 mg"]);
  });

  it("chave viaja no header x-goog-api-key (não na URL), com round-robin", async () => {
    const calls = stubFetch("{}");
    const adapter = new GeminiLLMAdapter({ apiKeys: ["k1", "k2"], model: MODELO });

    await adapter.structure({ kind: "texto", transcript: "t" });
    await adapter.structure({ kind: "texto", transcript: "t" });
    await adapter.structure({ kind: "texto", transcript: "t" });

    expect(calls.map((c) => c.headers["x-goog-api-key"])).toEqual(["k1", "k2", "k1"]);
    expect(calls[0]?.url).not.toContain("k1");
  });

  it("resposta sem candidato/texto → LLMError (não prontuário vazio 'válido')", async () => {
    stubFetch(undefined);
    await expect(
      new GeminiLLMAdapter({ apiKeys: ["k1"], model: MODELO }).structure({ kind: "texto", transcript: "t" }),
    ).rejects.toThrow(LLMError);
  });

  it("HTTP não-2xx → LLMError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 400, text: async () => "INVALID_ARGUMENT" })),
    );
    await expect(
      new GeminiLLMAdapter({ apiKeys: ["k1"], model: MODELO }).structure({ kind: "texto", transcript: "t" }),
    ).rejects.toThrow(LLMError);
  });

  /**
   * ☠️ O CORPO DO ERRO NÃO ENTRA NA MENSAGEM — B373, sprint 4 da SPEC-PRE-PENTEST.
   *
   * Este é o pior dos sites do lote: o `LLMPort` serve o SCRIBE e a IMPORTAÇÃO, o
   * payload é ditado clínico e prontuário importado, e está em produção. A API do
   * Google ECOA o conteúdo enviado em 400 de schema — o corpo abaixo é a forma
   * real que ela devolve.
   *
   * ⚠️ A trava é DESTE adapter e não vale pelos irmãos: cada um tem a sua, porque
   * o gate do sprint 1 da SPEC-ASSISTENTE-IA publicou uma linha verde
   * generalizando um teste que exercia um adapter só, e foi assim que o E1 passou.
   */
  it("o corpo do erro do provedor NÃO entra na mensagem @spec:AC-4.1 @spec:AC-4.2", async () => {
    const corpoQueEcoaOPayload = JSON.stringify({
      error: {
        code: 400,
        message:
          'Invalid JSON payload received. Unknown name "x" at contents[0].parts[0].text: "paciente Maria Silva, CPF 123.456.789-00, queixa de dor torácica"',
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 400, text: async () => corpoQueEcoaOPayload })),
    );

    const erro = (await new GeminiLLMAdapter({ apiKeys: ["k1"], model: MODELO })
      .structure({ kind: "texto", transcript: "t" })
      .catch((e: unknown) => e)) as LLMError;

    expect(erro).toBeInstanceOf(LLMError);
    // O status fica: é o que diz ONDE olhar.
    expect(erro.message).toContain("400");
    // O corpo, não.
    expect(erro.message).not.toContain("Maria Silva");
    expect(erro.message).not.toContain("123.456.789-00");
    expect(erro.message).not.toContain("dor torácica");
    expect(erro.message).not.toContain("contents[0]");
    // Nem por dentro: o Sentry serializa a cadeia de `cause`.
    expect(JSON.stringify(erro.cause ?? null)).not.toContain("Maria Silva");
  });
});
