import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  IntentExtractionResultSchema,
  // Mudou de casa na SPEC-ASSISTENTE-IA (sprint 1); o teste continua o mesmo.
  toStrictJsonSchema,
  type IntentExtractionRequest,
} from "@repo/contracts";
import { IntentError } from "../errors";
import { PRONTUARIO_FIELDS } from "./prompt";
import { INTENT_SYSTEM_PROMPT } from "./intent-prompt";
import { DEEPSEEK_DEFAULT_MODEL, DeepSeekIntentAdapter } from "./deepseek-intent";

type DeepSeekBody = {
  model: string;
  messages: { role: string; content: string }[];
  tools: {
    type: string;
    function: { name: string; strict: boolean; parameters: Record<string, unknown> };
  }[];
  tool_choice: { type: string; function: { name: string } };
  temperature: number;
  max_tokens: number;
};

type CapturedCall = { url: string; headers: Record<string, string>; body: DeepSeekBody };

/** Stub de fetch que captura a chamada e devolve `args` como tool_call. */
function stubFetch(args: string | undefined): CapturedCall[] {
  const calls: CapturedCall[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown, init?: RequestInit) => {
      calls.push({
        url: String(url),
        headers: (init?.headers ?? {}) as Record<string, string>,
        body: JSON.parse(String(init?.body)) as DeepSeekBody,
      });
      return {
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                tool_calls:
                  args === undefined
                    ? []
                    : [{ function: { name: "registrar_resposta_do_paciente", arguments: args } }],
              },
            },
          ],
        }),
      };
    }),
  );
  return calls;
}

const request: IntentExtractionRequest = {
  message: "pode mudar pra quinta de manhã?",
  today: "2026-07-21",
  now: "14:30",
  appointmentDate: "2026-07-22",
  appointmentTime: "09:00",
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("toStrictJsonSchema — exigências do strict mode", () => {
  const schema = toStrictJsonSchema(z.toJSONSchema(IntentExtractionResultSchema));
  const properties = schema.properties as Record<string, unknown>;
  const required = schema.required as string[];

  it("TODA propriedade é required — nenhum optional (o strict mode recusa)", () => {
    expect(required.sort()).toEqual(Object.keys(properties).sort());
    expect(required).toContain("date");
    expect(required).toContain("time");
    expect(required).toContain("period");
  });

  it("ausência de informação é null, não chave faltando", () => {
    expect(properties.date).toMatchObject({
      anyOf: [{ type: "string" }, { type: "null" }],
    });
  });

  it("additionalProperties: false no objeto raiz", () => {
    expect(schema.additionalProperties).toBe(false);
  });

  it("remove as chaves que o strict mode não aceita", () => {
    const raw = JSON.stringify(schema);
    expect(raw).not.toContain("$schema");
    // pattern/format quebrariam a chamada; o Zod ainda valida na volta.
    expect(raw).not.toContain("pattern");
    expect(raw).not.toContain("format");
  });

  it("preserva enum — é o que trava a intenção nos 4 valores", () => {
    expect(properties.intent).toMatchObject({
      enum: ["CONFIRMAR", "CANCELAR", "REMARCAR", "OUTRO"],
    });
  });
});

describe("DeepSeekIntentAdapter", () => {
  it("sem chave → IntentError na construção", () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "");
    expect(() => new DeepSeekIntentAdapter()).toThrow(IntentError);
  });

  it("usa deepseek-v4-flash, não os aliases descontinuados em 2026-07-24", async () => {
    const calls = stubFetch('{"intent":"CONFIRMAR","date":null,"time":null,"period":null,"ambiguous":false}');
    await new DeepSeekIntentAdapter({ apiKey: "k1" }).extract(request);

    expect(calls[0]?.body.model).toBe(DEEPSEEK_DEFAULT_MODEL);
    expect(calls[0]?.body.model).toBe("deepseek-v4-flash");
    expect(calls[0]?.body.model).not.toBe("deepseek-chat");
  });

  it("bate no endpoint /beta — é onde o strict mode vive", async () => {
    const calls = stubFetch('{"intent":"OUTRO","date":null,"time":null,"period":null,"ambiguous":true}');
    await new DeepSeekIntentAdapter({ apiKey: "k1" }).extract(request);

    expect(calls[0]?.url).toBe("https://api.deepseek.com/beta/chat/completions");
  });

  it("força a ferramenta com strict: true", async () => {
    const calls = stubFetch('{"intent":"OUTRO","date":null,"time":null,"period":null,"ambiguous":true}');
    await new DeepSeekIntentAdapter({ apiKey: "k1" }).extract(request);

    expect(calls[0]?.body.tool_choice).toEqual({
      type: "function",
      function: { name: "registrar_resposta_do_paciente" },
    });
    expect(calls[0]?.body.tools[0]?.function.strict).toBe(true);
    expect(calls[0]?.body.temperature).toBe(0);
  });

  it("chave viaja no header Authorization, nunca na URL", async () => {
    const calls = stubFetch('{"intent":"OUTRO","date":null,"time":null,"period":null,"ambiguous":true}');
    await new DeepSeekIntentAdapter({ apiKey: "segredo-nao-vaza" }).extract(request);

    expect(calls[0]?.headers.Authorization).toBe("Bearer segredo-nao-vaza");
    expect(calls[0]?.url).not.toContain("segredo-nao-vaza");
  });

  it("valida a resposta do modelo com o contrato", async () => {
    stubFetch(
      '{"intent":"REMARCAR","date":"2026-07-23","time":"09:00","period":null,"ambiguous":false}',
    );
    const result = await new DeepSeekIntentAdapter({ apiKey: "k1" }).extract(request);

    expect(result).toEqual({
      intent: "REMARCAR",
      date: "2026-07-23",
      time: "09:00",
      period: null,
      ambiguous: false,
    });
  });

  it("resposta que viola o contrato → IntentError (não passa adiante)", async () => {
    stubFetch('{"intent":"TALVEZ","date":null,"time":null,"period":null,"ambiguous":false}');
    await expect(new DeepSeekIntentAdapter({ apiKey: "k1" }).extract(request)).rejects.toThrow(
      IntentError,
    );
  });

  it("data fora do formato do contrato → IntentError", async () => {
    stubFetch(
      '{"intent":"REMARCAR","date":"23/07/2026","time":null,"period":null,"ambiguous":false}',
    );
    await expect(new DeepSeekIntentAdapter({ apiKey: "k1" }).extract(request)).rejects.toThrow(
      IntentError,
    );
  });

  it("sem tool_call → IntentError, nunca 'OUTRO' silencioso", async () => {
    stubFetch(undefined);
    await expect(new DeepSeekIntentAdapter({ apiKey: "k1" }).extract(request)).rejects.toThrow(
      IntentError,
    );
  });

  it("HTTP não-2xx → IntentError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 429, text: async () => "rate limited" })),
    );
    await expect(new DeepSeekIntentAdapter({ apiKey: "k1" }).extract(request)).rejects.toThrow(
      IntentError,
    );
  });

  /**
   * ☠️ O corpo do erro do provedor não entra na mensagem — B373, sprint 4 da
   * SPEC-PRE-PENTEST. O payload DESTE adapter é a resposta livre do paciente
   * confirmando consulta: dado pessoal, ainda que não clínico.
   *
   * ⚠️ Trava DESTE adapter. Cada um tem a sua — ver a razão no irmão do
   * `gemini-llm.test.ts`.
   */
  it("o corpo do erro do provedor NÃO entra na mensagem @spec:AC-4.1 @spec:AC-4.2", async () => {
    const corpoQueEcoaOPayload = JSON.stringify({
      error: { message: 'Invalid request: messages[1].content: "pode ser dia 12, sou a Maria"' },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 400, text: async () => corpoQueEcoaOPayload })),
    );

    const erro = (await new DeepSeekIntentAdapter({ apiKey: "k1" })
      .extract(request)
      .catch((e: unknown) => e)) as IntentError;

    expect(erro).toBeInstanceOf(IntentError);
    expect(erro.message).toContain("400");
    expect(erro.message).not.toContain("Maria");
    expect(erro.message).not.toContain("messages[1]");
    expect(JSON.stringify(erro.cause ?? null)).not.toContain("Maria");
  });
});

/**
 * CRITÉRIO DE ACEITE: nada clínico sai da Zyma pelo canal do WhatsApp — nem
 * para o paciente, nem para o provedor de LLM. Este teste é a prova; sem ele o
 * guardrail seria promessa.
 */
describe("guardrail: o que é enviado ao modelo", () => {
  it("manda SÓ a mensagem do paciente e o contexto de calendário", async () => {
    const calls = stubFetch('{"intent":"OUTRO","date":null,"time":null,"period":null,"ambiguous":true}');
    await new DeepSeekIntentAdapter({ apiKey: "k1" }).extract(request);

    const [system, user] = calls[0]!.body.messages;
    expect(system?.content).toBe(INTENT_SYSTEM_PROMPT);
    expect(user?.content).toBe(
      [
        "Mensagem do paciente:\npode mudar pra quinta de manhã?",
        "",
        "Contexto:",
        "- hoje: 2026-07-21",
        "- agora: 14:30",
        "- consulta marcada para: 2026-07-22 às 09:00",
      ].join("\n"),
    );
  });

  it("nenhum campo do prontuário aparece no corpo da requisição", async () => {
    const calls = stubFetch('{"intent":"OUTRO","date":null,"time":null,"period":null,"ambiguous":true}');
    await new DeepSeekIntentAdapter({ apiKey: "k1" }).extract(request);

    const raw = JSON.stringify(calls[0]?.body);
    for (const { key } of PRONTUARIO_FIELDS) {
      expect(raw, `campo clínico vazou: ${key}`).not.toContain(key);
    }
  });

  it("o contrato de entrada não tem onde carregar identidade do paciente", () => {
    // Se alguém adicionar patientId/name/phone ao request, este teste quebra —
    // é o ponto em que a decisão de vazar dado precisaria ser explícita.
    const keys = Object.keys(request).sort();
    expect(keys).toEqual(["appointmentDate", "appointmentTime", "message", "now", "today"]);
  });
});
