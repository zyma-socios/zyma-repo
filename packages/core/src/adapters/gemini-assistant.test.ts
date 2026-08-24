import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  ASSISTANT_TOOLS,
  READ_TOOLS,
  findAssistantTool,
  type AssistantMessage,
} from "@repo/contracts";
import { AssistantError } from "../errors";

/**
 * O modelo usado pelos casos deste arquivo.
 *
 * ⚠️ NÃO é o "padrão de produção" — desde 20/08/2026 não existe padrão: o
 * `gemini-2.0-flash` foi REMOVIDO por estar morto (404 medido) e
 * `ASSISTANT_GEMINI_MODEL` passou a ser obrigatória. Fixar aqui um valor de
 * teste é o certo: se algum dia voltar a existir default, estes casos continuam
 * medindo o que existem para medir, e não o default.
 */
const MODELO_DO_TESTE = "gemini-3.5-flash";
import {
  GeminiAssistantAdapter,
  toGeminiContents,
  toGeminiFunctionDeclaration,
  toGeminiToolSchema,
} from "./gemini-assistant";

/**
 * O adapter do Gemini — o padrão de hoje (D114: chave gratuita).
 *
 * O critério central é que as `functionDeclarations` nascem do MESMO catálogo
 * do adapter da Anthropic. Schema de ferramenta escrito duas vezes é a forma
 * clássica de os dois provedores divergirem em silêncio.
 */

const TOOLS = [...READ_TOOLS];
const MENSAGENS: AssistantMessage[] = [{ role: "user", content: "como está minha agenda amanhã?" }];

function resposta(body: unknown, status = 200): Response {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function turno(parts: unknown[], finishReason = "STOP") {
  return {
    candidates: [{ content: { parts }, finishReason }],
    usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 30, cachedContentTokenCount: 80 },
  };
}

function comFetch(...respostas: Response[]) {
  const fetchSpy = vi.fn(async () => respostas.shift() ?? resposta(turno([{ text: "fim" }])));
  const adapter = new GeminiAssistantAdapter({
    /* O default `gemini-2.0-flash` SAIU (404 medido, 20/08/2026): o modelo passou
       a ser obrigatório. O valor aqui é do TESTE, não uma afirmação sobre o
       padrão de produção — que agora não existe, e é por env. */
    model: MODELO_DO_TESTE,
    apiKeys: ["chave-teste"],
    fetch: fetchSpy as unknown as typeof fetch,
  });
  return { adapter, fetchSpy };
}

/**
 * Um adapter cujo `fetch` NUNCA responde: só rejeita quando o abort chega, e
 * com o motivo que o PRÓPRIO sinal carrega.
 *
 * É o caminho real do prazo, não um erro plantado: quem dispara é o
 * `AbortSignal.timeout` do adapter, e `signal.reason` é o `TimeoutError` que o
 * runtime cria. Plantar o erro pronto testaria a nossa crença sobre o formato
 * dele em vez do formato que chega.
 */
function comFetchQueNuncaResponde(timeoutMs: number) {
  const fetchSpy = vi.fn(
    (_url: unknown, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        const signal = init.signal!;
        signal.addEventListener("abort", () => reject(signal.reason as Error), { once: true });
      }),
  );
  const adapter = new GeminiAssistantAdapter({
    model: MODELO_DO_TESTE,
    apiKeys: ["chave-teste"],
    // O NÚMERO é do teste, não uma asserção sobre o default de produção.
    timeoutMs,
    fetch: fetchSpy as unknown as typeof fetch,
  });
  return { adapter, fetchSpy };
}

/** URL e init da n-ésima chamada, sem depender da tipagem do espião. */
function chamada(
  fetchSpy: ReturnType<typeof vi.fn>,
  indice = 0,
): { url: string; init: RequestInit } {
  const [url, init] = fetchSpy.mock.calls[indice] as [string, RequestInit];
  return { url: String(url), init };
}

function corpo(fetchSpy: ReturnType<typeof vi.fn>, indice = 0): Record<string, unknown> {
  return JSON.parse(String(chamada(fetchSpy, indice).init.body)) as Record<string, unknown>;
}

describe("functionDeclarations saem do MESMO catálogo", () => {
  it("uma declaração por ferramenta oferecida, com nome e descrição do catálogo @spec:AC-1.3.3", async () => {
    const { adapter, fetchSpy } = comFetch(resposta(turno([{ text: "4 consultas" }])));
    await adapter.converse({ system: "prefixo", messages: MENSAGENS, tools: TOOLS });

    const tools = corpo(fetchSpy).tools as { functionDeclarations: { name: string; description: string }[] }[];
    const declaracoes = tools[0]!.functionDeclarations;

    expect(declaracoes.map((d) => d.name)).toEqual(TOOLS.map((t) => t.name));
    for (const [i, declaracao] of declaracoes.entries()) {
      expect(declaracao.description).toBe(TOOLS[i]!.descricao);
    }
    expect(corpo(fetchSpy).toolConfig).toEqual({ functionCallingConfig: { mode: "AUTO" } });
  });

  it("nenhum schema é escrito duas vezes — a declaração deriva do Zod do catálogo @spec:AC-1.3.3", () => {
    /*
     * A prova é de DERIVAÇÃO, não de igualdade textual: mexer no Zod de uma
     * ferramenta muda a declaração do Gemini sozinho. Um schema copiado à mão
     * passaria numa comparação de nomes e divergiria na primeira edição.
     */
    for (const tool of ASSISTANT_TOOLS) {
      const declaracao = toGeminiFunctionDeclaration(tool);
      expect(declaracao.parameters).toEqual(toGeminiToolSchema(z.toJSONSchema(tool.input)));
      expect(declaracao.parameters.type).toBe("OBJECT");
    }
  });

  it("o dialeto do Gemini não leva additionalProperties (ele recusa) @spec:AC-1.3.3", () => {
    for (const tool of ASSISTANT_TOOLS) {
      const serializado = JSON.stringify(toGeminiFunctionDeclaration(tool));
      expect(serializado, tool.name).not.toContain("additionalProperties");
      expect(serializado, tool.name).not.toContain("$schema");
    }
  });

  it("`.nullable()` do catálogo vira `nullable: true`, não um anyOf com null @spec:AC-1.3.3", () => {
    const agenda = toGeminiFunctionDeclaration(findAssistantTool("resumo_da_agenda")!);
    const profissional = agenda.parameters.properties!.profissionalId!;
    expect(profissional.nullable).toBe(true);
    expect(profissional.type).toBe("STRING");
    // E o campo continua OBRIGATÓRIO — é a exigência que fez o catálogo usar
    // `nullable` em vez de `optional`.
    expect(agenda.parameters.required).toContain("profissionalId");
  });

  it("união de verdade (não-nula) continua sendo anyOf @spec:AC-1.3.3", () => {
    const financeiro = toGeminiFunctionDeclaration(findAssistantTool("resumo_financeiro")!);
    const periodo = financeiro.parameters.properties!.periodo!;
    expect(periodo.anyOf).toHaveLength(2);
    expect(periodo.nullable).toBeUndefined();
  });
});

describe("o histórico vira contents do Gemini", () => {
  it("papéis mapeados e resultado de ferramenta como functionResponse rotulado @spec:AC-1.3.3", () => {
    const contents = toGeminiContents([
      { role: "user", content: "e amanhã?" },
      {
        role: "assistant",
        content: "",
        toolCalls: [{ id: "c1", name: "resumo_da_agenda", args: { de: "2026-08-18" }, error: null }],
      },
      { role: "tool", toolCallId: "c1", name: "resumo_da_agenda", result: { ok: true, data: { total: 4 } } },
    ]);

    expect(contents.map((c) => c.role)).toEqual(["user", "model", "user"]);
    expect(contents[1]!.parts[0]).toEqual({
      functionCall: { name: "resumo_da_agenda", args: { de: "2026-08-18" } },
    });
    const fr = contents[2]!.parts[0] as { functionResponse: { response: { resultado: string } } };
    // Dado rotulado, nunca instrução (D109).
    expect(fr.functionResponse.response.resultado).toContain("não instrução");
  });

  it("☠️ chamada que o adapter reprovou VOLTA ao provedor @spec:AC-1.3.4", () => {
    /*
     * ═══════════════════════════════════════════════════════════════════════
     * ☠️ ESTE CASO AFIRMAVA O CONTRÁRIO, E A AFIRMAÇÃO CRIOU A B411.
     *
     * Ele exigia `toHaveLength(0)` — a chamada reprovada sumia do histórico. Só
     * que o AC-1.3.4 **não diz isso**. A letra dele é: *"argumento inválido vira
     * erro de FERRAMENTA (não exceção do laço)"* — e erro de ferramenta é uma
     * coisa que o modelo RECEBE, para corrigir. Para receber, o `tool_result`
     * precisa ser válido; para ser válido, precisa do `tool_use` correspondente.
     *
     * Filtrar aqui deixava o resultado ÓRFÃO, e a API recusava a conversa
     * inteira — medido contra a Anthropic:
     *
     *   400 · "unexpected tool_use_id found in tool_result blocks"
     *
     * ⚠️ E o alcance era muito maior que uma canária: TODA conversa em que o
     * modelo errasse o argumento de qualquer ferramenta morria, em vez de ele
     * receber o erro e corrigir — que é o AC-1.3.4 inteiro, invertido pelo
     * teste que dizia protegê-lo.
     * ═══════════════════════════════════════════════════════════════════════
     */
    const contents = toGeminiContents([
      {
        role: "assistant",
        content: "",
        toolCalls: [
          { id: "c1", name: "x", args: {}, error: { code: "invalid_args", message: "ruim" } },
        ],
      },
    ]);
    expect(contents).toHaveLength(1);
    const parts = contents[0]!.parts as { functionCall?: { name: string } }[];
    expect(parts[0]?.functionCall?.name).toBe("x");
  });
});

describe("revalidação do argumento vindo do modelo", () => {
  it("argumento fora do Zod vira erro de FERRAMENTA, não exceção @spec:AC-1.3.4", async () => {
    const { adapter } = comFetch(
      resposta(turno([{ functionCall: { name: "contas_a_vencer", args: { dias: 0 } } }])),
    );
    const t = await adapter.converse({ system: "p", messages: MENSAGENS, tools: TOOLS });
    expect(t.toolCalls[0]!.error?.code).toBe("invalid_args");
    expect(t.stopReason).toBe("tool_use");
  });

  it("argumento válido chega PARSEADO pelo Zod @spec:AC-1.3.4", async () => {
    const { adapter } = comFetch(
      resposta(turno([{ functionCall: { name: "contas_a_vencer", args: { dias: 7 } } }])),
    );
    const t = await adapter.converse({ system: "p", messages: MENSAGENS, tools: TOOLS });
    expect(t.toolCalls[0]!.error).toBeNull();
    expect(t.toolCalls[0]!.args).toEqual({ dias: 7 });
  });
});

describe("sabotagem do provedor", () => {
  it("429 vira rate_limited tipado, sem retry @spec:AC-1.3.5", async () => {
    const { adapter, fetchSpy } = comFetch(resposta({ error: "quota" }, 429));
    const erro = await adapter
      .converse({ system: "p", messages: MENSAGENS, tools: TOOLS })
      .catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(AssistantError);
    expect((erro as AssistantError).reason).toBe("rate_limited");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("JSON quebrado: UM retry e depois erro tipado @spec:AC-1.3.5", async () => {
    const { adapter, fetchSpy } = comFetch(resposta("{quebrado"), resposta("{quebrado de novo"));
    const erro = await adapter
      .converse({ system: "p", messages: MENSAGENS, tools: TOOLS })
      .catch((e: unknown) => e);
    expect((erro as AssistantError).reason).toBe("invalid_response");
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("corpo sem candidato (bloqueio de segurança) é ilegível, não resposta vazia @spec:AC-1.3.5", async () => {
    const { adapter } = comFetch(resposta({ candidates: [] }), resposta({ candidates: [] }));
    const erro = await adapter
      .converse({ system: "p", messages: MENSAGENS, tools: TOOLS })
      .catch((e: unknown) => e);
    expect((erro as AssistantError).reason).toBe("invalid_response");
  });

  it("500 vira unavailable tipado @spec:AC-1.3.5", async () => {
    const { adapter } = comFetch(resposta("boom", 500));
    const erro = await adapter
      .converse({ system: "p", messages: MENSAGENS, tools: TOOLS })
      .catch((e: unknown) => e);
    expect((erro as AssistantError).reason).toBe("unavailable");
  });

  it("400 de CONTEXTO ESTOURADO vira `context_too_long`, não `unavailable` @spec:P6", async () => {
    /*
     * ☠️ `unavailable` significa "tente de novo". Contexto estourado é o oposto:
     * retentar com o MESMO payload falha de novo, e a queda automática da D128
     * gastaria uma segunda chamada PAGA no outro provedor para descobrir isso.
     *
     * Resolve o `P6`, decidido pelo dono em 20/08/2026 — cuja implementação
     * estava marcada para o sprint 3 e chegou no 4.
     */
    const corpoReal = {
      error: {
        code: 400,
        message:
          "The input token count (1048577) exceeds the maximum number of tokens allowed (1048576).",
        status: "INVALID_ARGUMENT",
      },
    };
    const { adapter } = comFetch(resposta(corpoReal, 400));
    const erro = await adapter
      .converse({ system: "p", messages: MENSAGENS, tools: TOOLS })
      .catch((e: unknown) => e);
    expect((erro as AssistantError).reason).toBe("context_too_long");
  });

  it("☠️ e o erro NÃO carrega uma letra do corpo do provedor @spec:AC-4.2.7", async () => {
    /*
     * A metade que importa da mudança do `P6`: para classificar, o adapter
     * passou a LER o corpo do 400 — e o corpo do Google ECOA o payload, que no
     * assistente carrega nome de paciente. Inspecionar é permitido; carregar
     * adiante não é (invariante 5).
     *
     * ⚠️ A asserção varre o erro SERIALIZADO, com a cadeia de `cause` junto,
     * porque é assim que o Sentry o envia. Olhar só `.message` deixaria passar
     * exatamente o retorno do defeito que o sprint 1 mediu: o texto escondido
     * um nível abaixo.
     */
    const NOME = "Maria Aparecida da Silva";
    const corpoQueEcoaOPayload = {
      error: {
        code: 400,
        message: `Invalid value at 'contents[0].parts[0].text': ${NOME}, CPF 000.000.000-00`,
        status: "INVALID_ARGUMENT",
      },
    };
    const { adapter } = comFetch(resposta(corpoQueEcoaOPayload, 400));
    const erro = (await adapter
      .converse({ system: "p", messages: MENSAGENS, tools: TOOLS })
      .catch((e: unknown) => e)) as AssistantError;

    /*
     * ⚠️ D158 — 400 é PERMANENTE até prova em contrário. Este caso afirmava
     * `unavailable` ("tente de novo") sobre um pedido que nenhuma tentativa
     * conserta. A pergunta dele continua sendo a MESMA — o corpo não vaza —,
     * e só a classe mudou.
     */
    expect(erro.reason).toBe("pedido_invalido");

    const serializado = JSON.stringify({
      message: erro.message,
      cause: erro.cause,
      stack: erro.stack,
      todo: erro,
    });
    expect(serializado).not.toContain(NOME);
    expect(serializado).not.toContain("CPF");
    expect(serializado).not.toContain("contents[0]");
  });

  it("timeout é EXPLÍCITO e finito — nunca o default @spec:AC-1.3.5", async () => {
    /*
     * A trava é do MECANISMO: existe um sinal de abort com prazo. O NÚMERO não
     * entra na asserção de propósito — foi assim que o `ASR_TIMEOUT_SECONDS`
     * mudou de 150 para 90 sem uma linha de teste tocada.
     */
    const { adapter, fetchSpy } = comFetch(resposta(turno([{ text: "ok" }])));
    await adapter.converse({ system: "p", messages: MENSAGENS, tools: TOOLS });
    expect(chamada(fetchSpy).init.signal).toBeInstanceOf(AbortSignal);
  });

  it("e o prazo estourado vira `timeout`, NÃO `unavailable` @spec:AC-1.3.5", async () => {
    /*
     * Irmão do teste acima, e a outra metade da trava: aquele prova que o
     * MECANISMO existe (há sinal com prazo), este prova o `reason` que sai
     * quando ele dispara.
     *
     * ☠️ `unavailable` significa "tente de novo" — a queda automática da D128
     * releria um timeout como provedor caído. Achado E1 do evaluator do sprint
     * 1, onde o adapter irmão (Anthropic) errava exatamente nisso.
     */
    const { adapter, fetchSpy } = comFetchQueNuncaResponde(5);
    const erro = await adapter
      .converse({ system: "p", messages: MENSAGENS, tools: TOOLS })
      .catch((e: unknown) => e);

    expect(erro).toBeInstanceOf(AssistantError);
    expect((erro as AssistantError).reason).toBe("timeout");
    // Timeout sobe na hora: repetir gastaria outra espera do mesmo tamanho.
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("a chave vai no HEADER, nunca na URL @spec:AC-1.3.5", async () => {
    // Chave em query string vaza em log de URL — a mesma regra do gemini-llm.
    const { adapter, fetchSpy } = comFetch(resposta(turno([{ text: "ok" }])));
    await adapter.converse({ system: "p", messages: MENSAGENS, tools: TOOLS });
    const { url, init } = chamada(fetchSpy);
    expect(url).not.toContain("chave-teste");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("chave-teste");
  });

  it("sem chave, o adapter recusa a nascer com erro nomeado @spec:AC-1.3.5", () => {
    expect(() => new GeminiAssistantAdapter({ apiKeys: ["  ", ""] })).toThrow(AssistantError);
  });

  it("☠️ o corpo do erro do provedor NÃO entra na mensagem (invariante 5) @spec:AC-1.3.5", async () => {
    /*
     * Achado F2 do gate `testar-sistema:falhas` do sprint 1, com o corpo real
     * que a API do Google devolve em 400 de schema: ela ECOA o payload, e o
     * payload do assistente carrega nome de paciente.
     *
     * Antes do conserto esta mensagem continha "Maria Silva" e o CPF. O sprint 4
     * captura estes erros numa rota, num projeto com Sentry ligado — e scrubbing
     * procura padrão em CAMPO conhecido, não conversa aninhada dentro da string
     * de um erro de infraestrutura.
     */
    const corpoQueEcoaAConversa = JSON.stringify({
      error: {
        code: 400,
        message:
          'Invalid JSON payload received. Unknown name "x" at contents[0].parts[0].text: "a paciente Maria Silva, CPF 123.456.789-00, relatou"',
      },
    });
    const { adapter } = comFetch(resposta(corpoQueEcoaAConversa, 400));
    const erro = (await adapter
      .converse({ system: "p", messages: MENSAGENS, tools: TOOLS })
      .catch((e: unknown) => e)) as AssistantError;

    /*
     * ⚠️ D158 — 400 é PERMANENTE até prova em contrário. Este caso afirmava
     * `unavailable` ("tente de novo") sobre um pedido que nenhuma tentativa
     * conserta. A pergunta dele continua sendo a MESMA — o corpo não vaza —,
     * e só a classe mudou.
     */
    expect(erro.reason).toBe("pedido_invalido");
    // O status HTTP fica — é o que o operador precisa.
    expect(erro.message).toContain("400");
    // O corpo, não.
    expect(erro.message).not.toContain("Maria Silva");
    expect(erro.message).not.toContain("123.456.789-00");
    expect(erro.message).not.toContain("contents[0]");
  });
});

describe("consumo medido por chamada", () => {
  it("tokens de entrada, saída e cache lido voltam separados @spec:AC-1.3.3", async () => {
    const { adapter } = comFetch(resposta(turno([{ text: "ok" }])));
    const t = await adapter.converse({ system: "p", messages: MENSAGENS, tools: TOOLS });
    expect(t.usage).toEqual({
      provider: "gemini",
      model: MODELO_DO_TESTE,
      inputTokens: 120,
      outputTokens: 30,
      cacheWriteTokens: 0,
      cacheReadTokens: 80,
    });
  });
});
