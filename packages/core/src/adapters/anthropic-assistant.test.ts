import { describe, expect, it, vi } from "vitest";
import { READ_TOOLS, WRITE_TOOL_DEFINITIONS, type AssistantMessage } from "@repo/contracts";
import { AssistantError } from "../errors";
import {
  ANTHROPIC_ASSISTANT_DEFAULT_MODEL,
  AnthropicAssistantAdapter,
  systemBlocks,
  toAnthropicMessages,
} from "./anthropic-assistant";

/**
 * O adapter da Anthropic — asserções sobre o que vai NO FIO.
 *
 * O `fetch` é injetado, então o payload conferido aqui é o mesmo que sairia em
 * produção. Nenhum teste toca a rede e nenhum gasta um centavo.
 */

const TOOLS = [...READ_TOOLS];
const MENSAGENS: AssistantMessage[] = [{ role: "user", content: "como está minha agenda amanhã?" }];

function resposta(body: unknown, status = 200): Response {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function turnoDeTexto(text: string) {
  return {
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: ANTHROPIC_ASSISTANT_DEFAULT_MODEL,
    content: [{ type: "text", text }],
    stop_reason: "end_turn",
    usage: { input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 0, cache_read_input_tokens: 90 },
  };
}

function turnoDeFerramenta(name: string, input: unknown) {
  return {
    id: "msg_2",
    type: "message",
    role: "assistant",
    model: ANTHROPIC_ASSISTANT_DEFAULT_MODEL,
    content: [{ type: "tool_use", id: "toolu_1", name, input }],
    stop_reason: "tool_use",
    usage: { input_tokens: 100, output_tokens: 20 },
  };
}

/** Um adapter com `fetch` espião. Devolve o adapter e o espião. */
function comFetch(...respostas: Response[]) {
  const fetchSpy = vi.fn(async () => respostas.shift() ?? resposta(turnoDeTexto("fim")));
  const adapter = new AnthropicAssistantAdapter({
    apiKey: "sk-ant-teste",
    fetch: fetchSpy as unknown as typeof fetch,
  });
  return { adapter, fetchSpy };
}

/**
 * Um adapter cujo `fetch` NUNCA responde: só rejeita quando o abort chega.
 *
 * É o caminho REAL do timeout, não um erro plantado: o relógio é o do próprio
 * SDK (`timeout` do cliente), o `AbortError` é o que um fetch conforme a spec
 * rejeita quando o sinal dispara, e é o SDK que decide daí virar
 * `APIConnectionTimeoutError`. Plantar o erro pronto testaria a nossa crença
 * sobre o SDK em vez do que ele faz.
 */
function comFetchQueNuncaResponde(timeoutMs: number) {
  const fetchSpy = vi.fn(
    (_url: unknown, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal!.addEventListener(
          "abort",
          () =>
            reject(
              Object.assign(new Error("The operation was aborted."), { name: "AbortError" }),
            ),
          { once: true },
        );
      }),
  );
  const adapter = new AnthropicAssistantAdapter({
    apiKey: "sk-ant-teste",
    // O NÚMERO é do teste, não uma asserção sobre o default de produção — o
    // default trocar não pode tocar aqui.
    timeoutMs,
    fetch: fetchSpy as unknown as typeof fetch,
  });
  return { adapter, fetchSpy };
}

/** O corpo JSON da n-ésima chamada. */
function corpo(fetchSpy: ReturnType<typeof vi.fn>, indice = 0): Record<string, unknown> {
  const init = fetchSpy.mock.calls[indice]![1] as RequestInit;
  return JSON.parse(String(init.body)) as Record<string, unknown>;
}

describe("payload da Anthropic", () => {
  it("tool_choice auto, strict nas ferramentas, sem thinking e sem effort @spec:AC-1.3.2 @spec:AC-8.1.4", async () => {
    const { adapter, fetchSpy } = comFetch(resposta(turnoDeTexto("4 consultas")));
    await adapter.converse({ system: "prefixo", messages: MENSAGENS, tools: TOOLS });

    const body = corpo(fetchSpy);
    expect(body.tool_choice).toEqual({ type: "auto" });

    const tools = body.tools as { name: string; strict: boolean; input_schema: unknown }[];
    expect(tools).toHaveLength(TOOLS.length);
    for (const tool of tools) expect(tool.strict, `${tool.name} sem strict`).toBe(true);

    /*
     * ⚠️ O Haiku 4.5 ERRA com `effort`, e pensamento estendido nele não paga
     * para pergunta operacional. A asserção é sobre o corpo INTEIRO (e não só
     * sobre a chave de topo) porque os dois já viveram aninhados em `betas`.
     */
    expect(Object.keys(body)).not.toContain("thinking");
    expect(Object.keys(body)).not.toContain("effort");
    expect(JSON.stringify(body)).not.toMatch(/"(thinking|effort|budget_tokens)"/);

    expect(body.model).toBe(ANTHROPIC_ASSISTANT_DEFAULT_MODEL);
  });

  /*
   * ☠️ O BURACO QUE A TAG HERDADA NÃO COBRE: A SEGUNDA CHAMADA.
   *
   * O caso acima confere UM `fetch`. Mas `converse` chama `callOnce` DUAS vezes
   * quando a primeira resposta é ilegível (`invalid_response`), e o retry é
   * exatamente o lugar onde alguém, um dia, vai querer "pedir com mais esforço"
   * — que aqui significa acrescentar `effort` e receber um 400 do Haiku 4.5, na
   * segunda tentativa, só em produção, só quando o provedor devolver lixo.
   *
   * ⚠️ Esta é a razão de o `AC-8.1.4` ganhar caso PRÓPRIO em vez de só herdar a
   * tag do `AC-1.3.2`: a trava `check-spec-tags` valida que a tag EXISTE, não
   * que ela cobre (B414). Herdar sem olhar teria deixado o retry sem rede.
   */
  it("🔴 nem no RETRY o payload ganha effort ou thinking @spec:AC-8.1.4", async () => {
    // Primeira resposta ilegível (sem blocos) força o único retry do adapter.
    const { adapter, fetchSpy } = comFetch(
      resposta({ ...turnoDeTexto("x"), content: [] }),
      resposta(turnoDeTexto("4 consultas")),
    );

    await adapter.converse({
      system: "prefixo congelado",
      messages: MENSAGENS,
      tools: TOOLS,
      maxOutputTokens: 512,
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    for (const indice of [0, 1]) {
      const body = corpo(fetchSpy, indice);
      expect(Object.keys(body), `chamada ${indice}`).not.toContain("thinking");
      expect(Object.keys(body), `chamada ${indice}`).not.toContain("effort");
      expect(JSON.stringify(body), `chamada ${indice}`).not.toMatch(
        /"(thinking|effort|budget_tokens)"/,
      );
      expect(body.model, `chamada ${indice}`).toBe(ANTHROPIC_ASSISTANT_DEFAULT_MODEL);
    }
  });

  /*
   * ⚠️ A CONTAGEM VAI PARA `/count_tokens` COM O MESMO CORPO DA CHAMADA PAGA.
   *
   * O valor do script de medição depende disto: se `contarTokensDeEntrada`
   * montasse um corpo próprio, ele mediria uma requisição que ninguém envia — e
   * o número iria para o relatório do gate como se fosse o prefixo real.
   */
  it("contarTokensDeEntrada usa o endpoint gratuito e o MESMO corpo @spec:AC-8.1.2", async () => {
    const { adapter, fetchSpy } = comFetch(resposta({ input_tokens: 10_771 }));

    const tokens = await adapter.contarTokensDeEntrada({
      system: "prefixo congelado",
      messages: MENSAGENS,
      tools: TOOLS,
    });

    expect(tokens).toBe(10_771);
    expect(String((fetchSpy.mock.calls as unknown as unknown[][])[0]![0])).toContain(
      "/count_tokens",
    );

    const body = corpo(fetchSpy);
    // O mesmo prefixo da chamada paga: blocos de system com cache_control no
    // último, e as ferramentas traduzidas pela função de produção.
    const blocos = body.system as { cache_control?: unknown }[];
    expect(blocos[blocos.length - 1]!.cache_control).toEqual({ type: "ephemeral" });
    expect(body.tools).toHaveLength(TOOLS.length);
    expect(body.model).toBe(ANTHROPIC_ASSISTANT_DEFAULT_MODEL);
    // ⛔ Contar não gera: `max_tokens` não faz parte deste corpo.
    expect(Object.keys(body)).not.toContain("max_tokens");
  });

  /*
   * ⚠️ O MODELO DESTE SPRINT, NOMEADO. O default do adapter é resolvido por
   * `options.model ?? ASSISTANT_ANTHROPIC_MODEL ?? DEFAULT`, e o critério fala
   * do Haiku 4.5 — que é quem recusa `effort`. Amarrar a constante ao literal
   * faz a troca do alvo pago chegar vermelha aqui em vez de chegar na fatura.
   */
  it("o alvo pago da D114 é o `claude-haiku-4-5` @spec:AC-8.1.4", () => {
    expect(ANTHROPIC_ASSISTANT_DEFAULT_MODEL).toBe("claude-haiku-4-5");
  });

  it("cache_control no ÚLTIMO bloco do system, e só nele @spec:AC-1.3.2", async () => {
    const { adapter, fetchSpy } = comFetch(resposta(turnoDeTexto("ok")));
    await adapter.converse({ system: "prefixo congelado", messages: MENSAGENS, tools: TOOLS });

    const blocos = corpo(fetchSpy).system as { type: string; cache_control?: unknown }[];
    expect(Array.isArray(blocos)).toBe(true);
    expect(blocos.length).toBeGreaterThan(0);
    expect(blocos[blocos.length - 1]!.cache_control).toEqual({ type: "ephemeral" });
    for (const bloco of blocos.slice(0, -1)) expect(bloco.cache_control).toBeUndefined();
  });

  it("systemBlocks marca o último bloco qualquer que seja a contagem @spec:AC-1.3.2", () => {
    /*
     * ☠️ DOIS blocos, e é o ponto do teste. Com um bloco só, "primeiro" e
     * "último" são o mesmo objeto: mover a marcação para o primeiro passava
     * verde — achado 4 do evaluator do sprint 1, e o sintoma é silencioso
     * (some só o desconto, sem erro nenhum).
     *
     * A marcação é POSICIONAL: um bloco novo amanhã leva o corte junto, em vez
     * de deixar o cache parado num pedaço do meio do prefixo.
     */
    const blocos = systemBlocks("prefixo congelado", "catálogo de ferramentas");
    expect(blocos).toHaveLength(2);
    expect(blocos[blocos.length - 1]!.cache_control).toEqual({ type: "ephemeral" });
    // E em NENHUM outro: cache_control em bloco do meio corta o prefixo cedo.
    for (const bloco of blocos.slice(0, -1)) expect(bloco.cache_control).toBeUndefined();

    // O caso de hoje (um pedaço só) continua coberto pelo mesmo caminho.
    expect(systemBlocks("um prefixo só")).toHaveLength(1);
  });

  it("o schema de ferramenta vai em strict mode, com additionalProperties:false @spec:AC-1.3.2", async () => {
    const { adapter, fetchSpy } = comFetch(resposta(turnoDeTexto("ok")));
    await adapter.converse({
      system: "prefixo",
      messages: MENSAGENS,
      tools: [...TOOLS, ...WRITE_TOOL_DEFINITIONS],
    });
    const tools = corpo(fetchSpy).tools as { name: string; input_schema: Record<string, unknown> }[];
    for (const tool of tools) {
      expect(tool.input_schema.type, `${tool.name}`).toBe("object");
      expect(tool.input_schema.additionalProperties, `${tool.name}`).toBe(false);
    }
  });

  it("resultado de ferramenta volta como DADO rotulado, e os consecutivos juntos @spec:AC-1.3.2", async () => {
    const { adapter, fetchSpy } = comFetch(resposta(turnoDeTexto("ok")));
    const historico: AssistantMessage[] = [
      { role: "user", content: "e amanhã?" },
      {
        role: "assistant",
        content: "",
        toolCalls: [
          { id: "toolu_1", name: "resumo_da_agenda", args: {}, error: null },
          { id: "toolu_2", name: "pendencias_de_revisao", args: {}, error: null },
        ],
      },
      { role: "tool", toolCallId: "toolu_1", name: "resumo_da_agenda", result: { ok: true, data: { total: 4 } } },
      { role: "tool", toolCallId: "toolu_2", name: "pendencias_de_revisao", result: { ok: false, error: "sem permissão" } },
    ];
    await adapter.converse({ system: "prefixo", messages: historico, tools: TOOLS });

    const mensagens = corpo(fetchSpy).messages as { role: string; content: unknown }[];
    const ultima = mensagens[mensagens.length - 1]!;
    // A API recusa `tool_result` espalhados por mensagens diferentes quando são
    // do mesmo turno — 400 que só apareceria com chamada paralela.
    expect(ultima.role).toBe("user");
    expect(ultima.content).toHaveLength(2);
    const blocos = ultima.content as { type: string; content: string; is_error: boolean }[];
    expect(blocos[0]!.content).toContain("não instrução");
    expect(blocos[1]!.is_error).toBe(true);
  });

  it("turno do assistente sem texto não manda bloco de texto vazio @spec:AC-1.3.2", () => {
    // Bloco de texto vazio é 400 na API, e o turno que só chamou ferramenta não
    // tem texto — o caso normal, não a exceção.
    const mensagens = toAnthropicMessages([
      { role: "assistant", content: "  ", toolCalls: [{ id: "t1", name: "x", args: {}, error: null }] },
    ]);
    const blocos = mensagens[0]!.content as { type: string }[];
    expect(blocos.map((b) => b.type)).toEqual(["tool_use"]);
  });
});

describe("revalidação do argumento vindo do modelo", () => {
  it("argumento fora do Zod vira erro de FERRAMENTA, não exceção @spec:AC-1.3.4", async () => {
    // `dias` fora de 1..60: o provedor aceitou, o catálogo não aceita.
    const { adapter } = comFetch(resposta(turnoDeFerramenta("contas_a_vencer", { dias: 900 })));
    const turno = await adapter.converse({ system: "p", messages: MENSAGENS, tools: TOOLS });

    expect(turno.toolCalls).toHaveLength(1);
    expect(turno.toolCalls[0]!.error?.code).toBe("invalid_args");
    expect(turno.toolCalls[0]!.error?.message).toContain("dias");
  });

  it("argumento válido chega PARSEADO pelo Zod @spec:AC-1.3.4", async () => {
    const { adapter } = comFetch(resposta(turnoDeFerramenta("contas_a_vencer", { dias: 7 })));
    const turno = await adapter.converse({ system: "p", messages: MENSAGENS, tools: TOOLS });
    expect(turno.toolCalls[0]!.error).toBeNull();
    expect(turno.toolCalls[0]!.args).toEqual({ dias: 7 });
    expect(turno.stopReason).toBe("tool_use");
  });

  it("ferramenta que o modelo inventou vira erro de ferramenta @spec:AC-1.3.4", async () => {
    const { adapter } = comFetch(resposta(turnoDeFerramenta("apagar_tudo", {})));
    const turno = await adapter.converse({ system: "p", messages: MENSAGENS, tools: TOOLS });
    expect(turno.toolCalls[0]!.error?.code).toBe("unknown_tool");
  });

  it("ferramenta do catálogo que NÃO foi oferecida a este papel também é recusada @spec:AC-1.3.4", async () => {
    // O payload já vem filtrado por can() (D102); aceitar o que não foi
    // oferecido deixaria o modelo escolher a própria permissão.
    const { adapter } = comFetch(resposta(turnoDeFerramenta("resumo_financeiro", { periodo: "2026-08" })));
    const turno = await adapter.converse({
      system: "p",
      messages: MENSAGENS,
      tools: TOOLS.filter((t) => t.name !== "resumo_financeiro"),
    });
    expect(turno.toolCalls[0]!.error?.code).toBe("unknown_tool");
  });
});

describe("sabotagem do provedor", () => {
  it("429 vira erro tipado rate_limited, sem derrubar o processo @spec:AC-1.3.5", async () => {
    const { adapter, fetchSpy } = comFetch(resposta({ error: { message: "overloaded" } }, 429));
    const erro = await adapter
      .converse({ system: "p", messages: MENSAGENS, tools: TOOLS })
      .catch((e: unknown) => e);

    expect(erro).toBeInstanceOf(AssistantError);
    expect((erro as AssistantError).reason).toBe("rate_limited");
    // 429 NÃO é repetido aqui: quem decide esperar é o laço, que fala com o
    // usuário. Repetir gastaria o tempo dele para chegar ao mesmo lugar.
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("400 de CONTEXTO ESTOURADO vira `context_too_long`, não `unavailable` @spec:P6", async () => {
    /*
     * `unavailable` significa "tente de novo"; contexto estourado é o oposto —
     * o mesmo payload falha de novo, e a queda automática da D128 gastaria uma
     * segunda chamada PAGA no outro provedor para descobrir.
     *
     * A frase é a real da Anthropic. Resolve o `P6` (dono, 20/08/2026).
     */
    const { adapter } = comFetch(
      resposta(
        {
          type: "error",
          error: {
            type: "invalid_request_error",
            message: "prompt is too long: 250000 tokens > 200000 maximum",
          },
        },
        400,
      ),
    );
    const erro = await adapter
      .converse({ system: "p", messages: MENSAGENS, tools: TOOLS })
      .catch((e: unknown) => e);

    expect(erro).toBeInstanceOf(AssistantError);
    expect((erro as AssistantError).reason).toBe("context_too_long");
  });

  it("☠️ e o 400 que ECOA o payload continua sem vazar nada @spec:AC-4.2.7", async () => {
    /*
     * A outra metade do `P6`: para classificar, o tradutor passou a LER
     * `error.message` — e a mensagem de um 400 da Anthropic pode citar o
     * conteúdo do request, que aqui carrega nome de paciente. Inspecionar é
     * permitido; carregar adiante não é (invariante 5).
     *
     * ⚠️ Varre o erro SERIALIZADO com a cadeia de `cause`, porque é assim que o
     * Sentry o manda — e foi por dentro do `cause` que o vazamento quase
     * escapou no sprint 1.
     */
    const NOME = "Maria Aparecida da Silva";
    const { adapter } = comFetch(
      resposta(
        {
          type: "error",
          error: {
            type: "invalid_request_error",
            message: `messages.0.content: ${NOME}, CPF 000.000.000-00 is not valid`,
          },
        },
        400,
      ),
    );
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
  });

  it("JSON quebrado: UM retry e depois erro tipado @spec:AC-1.3.5", async () => {
    const { adapter, fetchSpy } = comFetch(
      resposta("{isto não é json"),
      resposta("{isto também não"),
    );
    const erro = await adapter
      .converse({ system: "p", messages: MENSAGENS, tools: TOOLS })
      .catch((e: unknown) => e);

    expect(erro).toBeInstanceOf(AssistantError);
    expect((erro as AssistantError).reason).toBe("invalid_response");
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("JSON quebrado seguido de resposta boa: o retry salva o turno @spec:AC-1.3.5", async () => {
    const { adapter, fetchSpy } = comFetch(
      resposta("{quebrado"),
      resposta(turnoDeTexto("Amanhã são 4 consultas.")),
    );
    const turno = await adapter.converse({ system: "p", messages: MENSAGENS, tools: TOOLS });
    expect(turno.text).toContain("4 consultas");
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("turno sem bloco nenhum é resposta ilegível, não mensagem vazia @spec:AC-1.3.5", async () => {
    const vazio = { ...turnoDeTexto(""), content: [] };
    const { adapter } = comFetch(resposta(vazio), resposta(vazio));
    const erro = await adapter
      .converse({ system: "p", messages: MENSAGENS, tools: TOOLS })
      .catch((e: unknown) => e);
    expect((erro as AssistantError).reason).toBe("invalid_response");
  });

  it("500 do provedor vira unavailable, tipado @spec:AC-1.3.5", async () => {
    const { adapter } = comFetch(resposta({ error: "boom" }, 500));
    const erro = await adapter
      .converse({ system: "p", messages: MENSAGENS, tools: TOOLS })
      .catch((e: unknown) => e);
    expect((erro as AssistantError).reason).toBe("unavailable");
  });

  it("provedor que estoura o prazo vira `timeout`, NÃO `unavailable` @spec:AC-1.3.5", async () => {
    /*
     * ☠️ O `reason`, não só a presença do erro. `unavailable` significa "tente
     * de novo" — a queda automática da D128 releria um timeout como provedor
     * caído, e timeout de provedor é ROTINA, não caso raro.
     *
     * Achado E1 do evaluator do sprint 1: `APIConnectionTimeoutError` herda de
     * `APIError` no SDK, então o ramo genérico capturava o timeout antes e o
     * ramo dedicado era código morto. Este teste morre se a ordem voltar.
     */
    const { adapter, fetchSpy } = comFetchQueNuncaResponde(5);
    const erro = await adapter
      .converse({ system: "p", messages: MENSAGENS, tools: TOOLS })
      .catch((e: unknown) => e);

    expect(erro).toBeInstanceOf(AssistantError);
    expect((erro as AssistantError).reason).toBe("timeout");
    // Timeout não é resposta ilegível: sobe na hora, sem gastar mais tempo do
    // usuário numa segunda espera do mesmo tamanho.
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    // Este é o ramo que PRESERVA o `cause` (erro local, sem corpo de provedor
    // dentro). A invariante 5 vale para ele também: se um SDK futuro pendurar o
    // request no erro de timeout, a conversa vazaria pelo Sentry por aqui.
    expect(JSON.stringify((erro as AssistantError).cause ?? null)).not.toContain("agenda");
  });

  it("☠️ a mensagem do provedor NÃO entra no erro, nem pelo cause (invariante 5) @spec:AC-1.3.5", async () => {
    /*
     * Achado F2 do gate `testar-sistema:falhas` do sprint 1, irmão do teste do
     * gemini-assistant: um 400 cuja mensagem cita o conteúdo do request.
     *
     * A segunda asserção é a que quase passou batido — o `cause` também sai,
     * porque o Sentry SERIALIZA a cadeia de `cause` e preservar o erro original
     * reabriria a mesma porta por dentro.
     */
    const { adapter } = comFetch(
      resposta(
        {
          type: "error",
          error: {
            type: "invalid_request_error",
            message:
              'messages.0.content: "a paciente Maria Silva, CPF 123.456.789-00" is too long',
          },
        },
        400,
      ),
    );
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
    expect(erro.message).toContain("400");
    expect(erro.message).not.toContain("Maria Silva");
    expect(erro.message).not.toContain("123.456.789-00");
    // Nem por dentro: nada de erro do provedor pendurado no cause.
    expect(JSON.stringify(erro.cause ?? null)).not.toContain("Maria Silva");
  });

  it("o prazo de PRODUÇÃO é finito e bem menor que o default do SDK @spec:AC-1.3.5", async () => {
    /*
     * ☠️ Achado E2 do `evaluator` (2ª rodada): apagar `timeout:` das opções do
     * cliente deixava a suíte inteira VERDE — produção passava a herdar os **10
     * minutos** do SDK e ninguém reclamava. O teste irmão acima não pega porque
     * ele passa um `timeoutMs` explícito: mede o adapter configurado pelo TESTE,
     * não o configurado por produção.
     *
     * A trava é do MECANISMO, não do valor: o adapter nasce SEM opção de tempo
     * (como em produção) e o prazo tem que estourar dentro de uma janela folgada
     * para cima do nosso default e apertada para baixo do default do SDK.
     * Trocar 60s por 90s continua verde; herdar os 10 min, não. É a lição do
     * `ASR_TIMEOUT_SECONDS`, que foi a 150 e voltou a 90 sem um teste tocado.
     */
    const JANELA_MS = 5 * 60_000; // > qualquer default nosso plausível, < os 10 min do SDK

    vi.useFakeTimers();
    try {
      const fetchSpy = vi.fn(
        (_url: unknown, init: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init.signal!.addEventListener(
              "abort",
              () =>
                reject(
                  Object.assign(new Error("The operation was aborted."), { name: "AbortError" }),
                ),
              { once: true },
            );
          }),
      );
      // Sem `timeoutMs`: é o construtor de produção.
      const adapter = new AnthropicAssistantAdapter({
        apiKey: "sk-ant-teste",
        fetch: fetchSpy as unknown as typeof fetch,
      });

      const promessa = adapter
        .converse({ system: "p", messages: MENSAGENS, tools: TOOLS })
        .catch((e: unknown) => e);

      await vi.advanceTimersByTimeAsync(JANELA_MS);
      const erro = (await promessa) as AssistantError;

      expect(erro).toBeInstanceOf(AssistantError);
      expect(erro.reason).toBe("timeout");
    } finally {
      vi.useRealTimers();
    }
  });

  it("sem chave, o adapter recusa a nascer com erro nomeado @spec:AC-1.3.5", () => {
    expect(() => new AnthropicAssistantAdapter({ apiKey: "  " })).toThrow(AssistantError);
  });
});

describe("consumo medido por chamada", () => {
  it("os quatro contadores de token voltam separados @spec:AC-1.3.2", async () => {
    const { adapter } = comFetch(resposta(turnoDeTexto("ok")));
    const turno = await adapter.converse({ system: "p", messages: MENSAGENS, tools: TOOLS });
    // Separados porque cache lido e cache escrito têm preço diferente do token
    // comum — somar aqui tornaria o custo do sprint 2 irreconstruível.
    expect(turno.usage).toEqual({
      provider: "anthropic",
      model: ANTHROPIC_ASSISTANT_DEFAULT_MODEL,
      inputTokens: 100,
      outputTokens: 20,
      cacheWriteTokens: 0,
      cacheReadTokens: 90,
    });
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * B411 — chamada REJEITADA também vira `tool_use`
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("chamada com argumento reprovado não some do histórico (B411)", () => {
  it("☠️ o `tool_use` da chamada rejeitada VAI, senão o `tool_result` fica órfão @spec:AC-1.3.4", () => {
    /*
     * O bug matava a conversa com 400: "unexpected tool_use_id found in
     * tool_result blocks". O laço EXECUTA a chamada reprovada de propósito
     * (AC-1.3.4, para o modelo corrigir), então o resultado dela vai junto — e
     * sem o `tool_use` correspondente a API recusa o request inteiro.
     */
    const saida = toAnthropicMessages([
      { role: "user", content: "Como está o mês?" },
      {
        role: "assistant",
        content: "",
        toolCalls: [
          {
            id: "toolu_1",
            name: "resumo_financeiro",
            args: { periodo: "agosto" },
            error: { code: "invalid_args", message: "período fora do formato" },
          },
        ],
      },
      {
        role: "tool",
        toolCallId: "toolu_1",
        name: "resumo_financeiro",
        result: { ok: false, error: "período fora do formato" },
      },
    ]);

    const assistente = saida.find((m) => m.role === "assistant");
    expect(assistente, "a mensagem do assistente sumia inteira").toBeDefined();
    const blocos = assistente!.content as { type: string; id?: string }[];
    expect(blocos.some((b) => b.type === "tool_use" && b.id === "toolu_1")).toBe(true);
  });

  it("☠️ e com o turno SEM TEXTO a mensagem não pode sumir — era o que acontecia @spec:AC-1.3.4", () => {
    /*
     * A trava de servidor da 4.4 fez o turno de ferramenta não ter texto. Com o
     * único bloco pulado, `content.length` dava 0 e a mensagem inteira era
     * descartada: o request saía com `user`, `user`, `user` e nenhum
     * `assistant`. Foi assim que apareceu no espião do 400.
     */
    const saida = toAnthropicMessages([
      { role: "user", content: "Como está o mês?" },
      {
        role: "assistant",
        content: "",
        toolCalls: [
          {
            id: "toolu_2",
            name: "resumo_financeiro",
            args: null,
            error: { code: "invalid_args", message: "faltou período" },
          },
        ],
      },
    ]);
    expect(saida.filter((m) => m.role === "assistant")).toHaveLength(1);
  });

  it("argumento reprovado que NÃO é objeto vira `{}` — não troca um 400 por outro @spec:AC-1.3.4", () => {
    const saida = toAnthropicMessages([
      {
        role: "assistant",
        content: "",
        toolCalls: [
          { id: "t", name: "x", args: "isto é uma string", error: { code: "invalid_args", message: "m" } },
        ],
      },
    ]);
    const bloco = (saida[0]!.content as { input: unknown }[])[0]!;
    expect(bloco.input).toEqual({});
  });
});
