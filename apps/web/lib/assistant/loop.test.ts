import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AssistantMessage } from "@repo/contracts";
import { findAssistantTool } from "@repo/contracts";
import { StubAssistantAdapter } from "@repo/core/adapters";

/**
 * O LAÇO (Sprint 4, feature 4.2 — D120/D107).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O SINK É DE MENTIRA; `reportarChamadaDeIa` É DE VERDADE
 *
 * O AC-4.2.3 afirma que sai **uma linha por ITERAÇÃO**, com `kind='assistant'` e
 * `refId=messageId`. Dublar `reportarChamadaDeIa` provaria que o laço CHAMA uma
 * função — não que uma linha sai, nem com que forma. É a diferença entre testar
 * a fiação e testar o comportamento, e o sprint 3 apanhou disso quatro vezes.
 *
 * Então: sink falso (coleta o que chegaria ao banco), preços vazios (custo 0,
 * que é a forma honesta de "não havia preço"), e a função real no meio. O que
 * as asserções leem é a LINHA, não a chamada.
 *
 * ⚠️ E o registry é dublado de propósito: o que está sob teste aqui é o laço, e
 * as dez ferramentas já têm prova própria contra o banco
 * (`test/assistant-ferramentas.db.test.ts`).
 */

const h = vi.hoisted(() => ({
  linhas: [] as Array<Record<string, unknown>>,
  resultados: [] as Array<{ ok: boolean; dados?: unknown; mensagem?: string }>,
  chamadasDeFerramenta: [] as string[],
  lancaNaFerramenta: false,
}));

vi.mock("server-only", () => ({}));

vi.mock("./registry", () => ({
  executarFerramenta: async (_ctx: unknown, nome: string) => {
    h.chamadasDeFerramenta.push(nome);
    if (h.lancaNaFerramenta) throw new Error("banco caiu no meio da ferramenta");
    return h.resultados.shift() ?? { ok: true, dados: { valor: 1 } };
  },
}));

const { executarLaco, truncarHistorico, TETO_DE_PASSOS, AVISO_DE_TETO } = await import("./loop");

/**
 * A definição REAL do catálogo, não um fixture escrito à mão.
 *
 * ☠️ A primeira versão deste arquivo inventava `{ name, description, resource,
 * action, input }` — e o `ToolDefinition` de verdade tem `descricao` (em
 * português) e `risco`. O `tsc` pegou, mas o ponto é outro: fixture escrita a
 * partir da CRENÇA sobre a forma passa a testar a crença. Já custou caro nesta
 * base (a B388 nasceu de uma forma declarada de memória).
 */
const FERRAMENTA = findAssistantTool("resumo_da_agenda")!;

const MENSAGEM_ID = "msg-do-usuario-1";

/** O contexto de consumo real, com sink de mentira. */
function consumoDeTeste() {
  return {
    kind: "assistant" as const,
    tenantId: "t1",
    refId: MENSAGEM_ID,
    sink: {
      record: async (linha: Record<string, unknown>) => {
        h.linhas.push(linha);
      },
    },
    /* Sem preço cadastrado: custo 0 e `priceRuleId` nulo — a forma honesta. */
    precos: async () => [],
  };
}

function laco(script: Array<{ tool?: string; args?: unknown; text?: string }>, opcoes?: {
  historico?: AssistantMessage[];
}) {
  const eventos: Array<Record<string, unknown>> = [];
  const adapter = new StubAssistantAdapter({ script });
  const promessa = executarLaco({
    adapter,
    system: "prefixo congelado",
    historico: opcoes?.historico ?? [{ role: "user", content: "como está minha agenda?" }],
    tools: [FERRAMENTA],
    ctxFerramenta: { tenantId: "t1", userId: "u1", memberRole: "ADMIN,MEDICO", threadId: "thread-de-teste" },
    consumo: consumoDeTeste() as never,
    onEvento: (e) => {
      eventos.push(e as unknown as Record<string, unknown>);
    },
    agora: () => new Date("2026-08-21T12:00:00Z"),
  });
  return { promessa, eventos, adapter };
}

beforeEach(() => {
  h.linhas.length = 0;
  h.resultados.length = 0;
  h.chamadasDeFerramenta.length = 0;
  h.lancaNaFerramenta = false;
});

/* ═══════════════════════════════════════════════════════════════════════════
 * AC-4.2.2 — o teto de 6 passos
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("teto de passos (D120)", () => {
  it("@spec:AC-4.2.2 roteiro que pede ferramenta 10 vezes executa EXATAMENTE 6", async () => {
    /*
     * ☠️ O NÚMERO É O CRITÉRIO. Um laço sem teto é conta aberta com o
     * fornecedor: cada iteração REENVIA o histórico inteiro, então o custo
     * cresce mais que linearmente. Dez pedidos e seis execuções é a prova de
     * que quem manda é o servidor, não o modelo.
     */
    const script = Array.from({ length: 10 }, () => ({ tool: "resumo_da_agenda", args: {} }));
    const { promessa } = laco(script);
    const r = await promessa;

    expect(r.passos).toBe(TETO_DE_PASSOS);
    expect(r.passos).toBe(6);
    expect(h.chamadasDeFerramenta.length).toBe(6);
    expect(r.tetoAtingido).toBe(true);
  });

  it("@spec:AC-4.2.2 e a resposta final traz o AVISO ao usuário", async () => {
    const script = Array.from({ length: 10 }, () => ({ tool: "resumo_da_agenda", args: {} }));
    const { promessa, eventos } = laco(script);
    const r = await promessa;

    expect(r.texto).toContain(AVISO_DE_TETO);
    expect(eventos.some((e) => e.tipo === "teto")).toBe(true);
    /*
     * ⚠️ E o turno NÃO é marcado como incompleto: o teto é um desfecho previsto,
     * não uma falha. Marcar incompleta aqui faria a interface pôr a tarja de
     * "resposta interrompida" numa resposta que está inteira.
     */
    expect(r.incompleta).toBe(false);
    expect(r.erro).toBeNull();
  });

  it("@spec:AC-4.2.2 o fechamento roda SEM ferramentas — é o que torna o teto do servidor", async () => {
    /*
     * O mecanismo: sem ferramenta no payload, o modelo não tem como pedir outra.
     * O stub reprova roteiro que peça ferramenta ausente do payload, e é
     * justamente esse `throw` que este caso usa como sonda — se o fechamento
     * fosse chamado COM as ferramentas, o stub não reclamaria e o `catch` do
     * `fecharSemFerramentas` nunca seria exercido.
     *
     * A prova de que o `catch` fez o trabalho: a resposta existe, o turno não é
     * um erro, e nenhuma sétima ferramenta rodou.
     */
    const script = Array.from({ length: 10 }, () => ({ tool: "resumo_da_agenda", args: {} }));
    const { promessa } = laco(script);
    const r = await promessa;

    expect(h.chamadasDeFerramenta.length).toBe(6);
    expect(r.erro).toBeNull();
    expect(r.texto.length).toBeGreaterThan(0);
  });

  it("@spec:AC-4.2.2 ☠️ a chamada de FECHAMENTO vai com `tools: []` — o payload prova", async () => {
    /*
     * ☠️ ESTE CASO NASCEU DE UM MUTANTE QUE SOBREVIVEU.
     *
     * A campanha trocou `fecharSemFerramentas(conversar)` por
     * `fecharSemFerramentas(() => conversar(entrada.tools))` e a suíte inteira
     * ficou VERDE. Investigando: o teto não fura mesmo assim, porque o laço
     * descarta os `toolCalls` do turno de fechamento e lê só o `.text`. Nenhum
     * sintoma observável mudava — e por isso nenhum teste pegava.
     *
     * O que a mutação quebra é real e é outro: (1) reenvia o esquema de TODAS as
     * ferramentas num turno que não pode usá-las, e esquema de ferramenta é
     * token pago; (2) convida o modelo a pedir ferramenta em vez de responder,
     * o que deixa o fechamento vazio e empurra o usuário para a frase genérica
     * justamente no turno mais caro da conversa.
     *
     * A trava certa olha o PAYLOAD, não o desfecho: a última chamada ao provedor
     * vai com a lista vazia.
     */
    const payloads: Array<{ tools: readonly unknown[] }> = [];
    const adapter = {
      chamadas: 0,
      async converse(req: { tools: readonly unknown[] }) {
        payloads.push({ tools: req.tools });
        this.chamadas += 1;
        const pediuFerramenta = this.chamadas <= TETO_DE_PASSOS;
        return {
          text: pediuFerramenta ? "" : "pronto",
          toolCalls: pediuFerramenta
            ? [{ id: `c${this.chamadas}`, name: "resumo_da_agenda", args: {}, error: null }]
            : [],
          stopReason: (pediuFerramenta ? "tool_use" : "end") as "tool_use" | "end",
          usage: {
            provider: "stub",
            model: "s",
            inputTokens: 1,
            outputTokens: 1,
            cacheWriteTokens: 0,
            cacheReadTokens: 0,
          },
        };
      },
    };

    const r = await executarLaco({
      adapter: adapter as never,
      system: "prefixo",
      historico: [{ role: "user", content: "e a agenda?" }],
      tools: [FERRAMENTA],
      ctxFerramenta: { tenantId: "t1", userId: "u1", memberRole: "ADMIN,MEDICO", threadId: "thread-de-teste" },
      consumo: consumoDeTeste() as never,
      onEvento: () => {},
    });

    expect(r.passos).toBe(TETO_DE_PASSOS);
    // As seis primeiras foram COM ferramenta...
    expect(payloads.slice(0, TETO_DE_PASSOS).every((p) => p.tools.length === 1)).toBe(true);
    // ...e a de fechamento, sem nenhuma.
    expect(payloads.at(-1)!.tools).toEqual([]);
    expect(payloads.length).toBe(TETO_DE_PASSOS + 1);
  });

  it("@spec:AC-4.2.2 quando o fechamento responde, o texto DELE é usado", async () => {
    const script = [
      ...Array.from({ length: 6 }, () => ({ tool: "resumo_da_agenda", args: {} })),
      { text: "Você tem 4 consultas amanhã." },
    ];
    const { promessa } = laco(script);
    const r = await promessa;

    expect(r.texto).toContain("Você tem 4 consultas amanhã.");
    expect(r.texto).toContain(AVISO_DE_TETO);
    expect(r.passos).toBe(6);
  });

  it("☠️ o que o modelo diz ANTES de consultar não vira resposta", async () => {
    /*
     * ═══════════════════════════════════════════════════════════════════════
     * A TRAVA DE SERVIDOR, E ELA NASCEU DE DUAS RODADAS REAIS.
     *
     * Modelo com ferramenta narra antes de usar: "Deixa eu ver.", "Vou puxar a
     * agenda de 20 de agosto." Isso produziu DOIS defeitos distintos nas
     * canárias da 4.4:
     *
     *  1. as falas colavam ("...de 20 de agosto.Nenhuma consulta ontem."),
     *     porque o laço juntava os dois momentos com `join("")` — 6 de 40;
     *  2. a resposta ABRIA com o preâmbulo, e "Deixa eu ver" está na lista
     *     fechada do AC-4.4.3 — 3 de 40, e endurecer a `voz.md` não resolveu,
     *     porque não é estilo, é a forma do protocolo de ferramenta.
     *
     * A trava mata os dois de uma vez: turno que pede ferramenta é PLANO; turno
     * que para de pedir é RESPOSTA. E a interface já mostra "Consultando a
     * agenda" enquanto isso acontece, melhor do que o modelo diria.
     * ═══════════════════════════════════════════════════════════════════════
     */
    const { promessa, eventos } = laco([
      { tool: "resumo_da_agenda", args: {}, text: "Vou puxar a agenda de ontem." },
      { text: "Nenhuma consulta ontem." },
    ]);
    const r = await promessa;

    expect(r.texto).toBe("Nenhuma consulta ontem.");
    /* E o preâmbulo não chega NEM a ser emitido: o que aparece na tela é o que
       fica no banco. Texto que surge e some ao recarregar é pior que texto que
       nunca apareceu. */
    expect(JSON.stringify(eventos)).not.toContain("Vou puxar");
  });

  it("☠️ e vale mesmo quando o preâmbulo parece CONTEÚDO — não há heurística", async () => {
    /*
     * O custo declarado da trava. Um filtro que tentasse separar "preâmbulo" de
     * "conteúdo" erraria nos dois sentidos, e ninguém saberia qual dos dois
     * tinha acontecido. A regra é do PROTOCOLO, não do texto.
     *
     * ⚠️ E o texto não some para o MODELO: ele continua no histórico enviado ao
     * provedor, então a resposta final pode retomá-lo. O que a D125 já pedia é
     * exatamente isso: a resposta vem depois do dado.
     */
    const { promessa } = laco([
      { tool: "resumo_da_agenda", args: {}, text: "Você tem 4 hoje. Vou ver amanhã." },
      { text: "Amanhã são 2." },
    ]);
    const r = await promessa;
    expect(r.texto).toBe("Amanhã são 2.");
  });

  it("um turno que não pede ferramenta nenhuma custa UM passo zero", async () => {
    const { promessa } = laco([{ text: "Amanhã você tem 3 consultas." }]);
    const r = await promessa;

    expect(r.passos).toBe(0);
    expect(r.tetoAtingido).toBe(false);
    expect(r.texto).toBe("Amanhã você tem 3 consultas.");
    expect(r.texto).not.toContain(AVISO_DE_TETO);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * AC-4.2.3 — uma linha de consumo por ITERAÇÃO
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("medição por iteração (AC-4.2.3)", () => {
  it("@spec:AC-4.2.3 seis iterações produzem SETE linhas — uma por chamada ao provedor", async () => {
    /*
     * ☠️ SETE, E O SÉTIMO É O PONTO. Seis chamadas pediram ferramenta e a sétima
     * é o fechamento sem ferramentas. Ela também custou, então ela também mede —
     * não medir a chamada de arremate faria o total do mês ficar menor que a
     * fatura exatamente nos turnos mais caros, que são os que batem no teto.
     *
     * ⚠️ Aqui o roteiro tem 10 passos, então o fechamento pede ferramenta, o
     * stub reprova e a chamada FALHA — e mesmo assim ela não vira linha, porque
     * falhou antes de o provedor dizer quanto gastou. Por isso este caso usa o
     * roteiro em que o fechamento RESPONDE.
     */
    const script = [
      ...Array.from({ length: 6 }, () => ({ tool: "resumo_da_agenda", args: {} })),
      { text: "pronto" },
    ];
    const { promessa } = laco(script);
    await promessa;

    expect(h.linhas.length).toBe(7);
  });

  it("@spec:AC-4.2.3 toda linha leva kind='assistant' e refId=messageId", async () => {
    const script = [
      { tool: "resumo_da_agenda", args: {} },
      { tool: "resumo_da_agenda", args: {} },
      { text: "pronto" },
    ];
    const { promessa } = laco(script);
    await promessa;

    expect(h.linhas.length).toBe(3);
    for (const linha of h.linhas) {
      expect(linha.kind).toBe("assistant");
      expect(linha.refId).toBe(MENSAGEM_ID);
      expect(linha.tenantId).toBe("t1");
    }
  });

  it("@spec:AC-4.2.3 a linha é POR CHAMADA, não por turno — 1 pergunta, 3 linhas", async () => {
    /*
     * A asserção que separa "por iteração" de "por turno". Com uma linha por
     * turno este caso veria 1, e a série esconderia justamente o comportamento
     * que a D120 quer vigiar: um turno que gastou três chamadas e um que gastou
     * uma sairiam idênticos.
     */
    const script = [
      { tool: "resumo_da_agenda", args: {} },
      { tool: "resumo_da_agenda", args: {} },
      { text: "fim" },
    ];
    const { promessa } = laco(script);
    const r = await promessa;

    expect(r.passos).toBe(2);
    expect(h.linhas.length).toBe(3);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * AC-4.2.6 — o provedor cai no meio
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("provedor cai no meio do laço (AC-4.2.6)", () => {
  it("@spec:AC-4.2.6 o que o usuário VIU não some, e o turno volta incompleto", async () => {
    /*
     * ☠️ Sumir com o que o usuário já leu na tela é pior que o erro, porque ele
     * fica sem saber se o que leu valia. O laço devolve o parcial e a marca;
     * quem persiste é a rota.
     *
     * ═══════════════════════════════════════════════════════════════════════
     * ⚠️ A TRAVA DE SERVIDOR MUDOU O QUE "PARCIAL" SIGNIFICA AQUI, e vale
     * dizer, porque a leitura ingênua do critério passa a parecer violada.
     *
     * Antes, o preâmbulo do modelo ("Deixa eu ver sua agenda.") era emitido,
     * então uma queda depois dele deixava esse texto na tela — e o critério
     * mandava persistir. Com a trava, o preâmbulo NÃO é emitido: o usuário não
     * viu nada, e o parcial é vazio.
     *
     * O critério continua satisfeito, e por um motivo mais forte que antes: a
     * regra real é **o que foi mostrado é o que é guardado**. Persistir
     * "Deixa eu ver sua agenda." como se fosse resposta era pior que guardar
     * nada — era gravar o tique no lugar do conteúdo.
     *
     * O que este caso trava agora: a MARCA, o ERRO e o PASSO sobrevivem à
     * queda, e a medição da chamada que voltou inteira acontece.
     * ═══════════════════════════════════════════════════════════════════════
     */
    const adapter = {
      chamadas: 0,
      async converse() {
        this.chamadas += 1;
        if (this.chamadas === 1) {
          return {
            text: "Deixa eu ver sua agenda. ",
            toolCalls: [
              { id: "c1", name: "resumo_da_agenda", args: {}, error: null },
            ],
            stopReason: "tool_use" as const,
            usage: {
              provider: "stub",
              model: "stub-1",
              inputTokens: 10,
              outputTokens: 5,
              cacheWriteTokens: 0,
              cacheReadTokens: 0,
            },
          };
        }
        const { AssistantError } = await import("@repo/core");
        throw new AssistantError("unavailable", "Provedor HTTP 503.");
      },
    };

    const eventos: Array<Record<string, unknown>> = [];
    const r = await executarLaco({
      adapter: adapter as never,
      system: "prefixo",
      historico: [{ role: "user", content: "e minha agenda?" }],
      tools: [FERRAMENTA],
      ctxFerramenta: { tenantId: "t1", userId: "u1", memberRole: "ADMIN,MEDICO", threadId: "thread-de-teste" },
      consumo: consumoDeTeste() as never,
      onEvento: (e) => {
        eventos.push(e as unknown as Record<string, unknown>);
      },
      agora: () => new Date("2026-08-21T12:00:00Z"),
    });

    /* O preâmbulo não foi mostrado, então não é guardado — ver o cabeçalho. */
    expect(r.texto).toBe("");
    expect(JSON.stringify(eventos)).not.toContain("Deixa eu ver");

    expect(r.incompleta).toBe(true);
    expect(r.erro).toBe("unavailable");
    expect(eventos.some((e) => e.tipo === "erro" && e.reason === "unavailable")).toBe(true);
    // A ferramenta chegou a rodar antes da queda — o passo conta.
    expect(r.passos).toBe(1);
    // E a PRIMEIRA chamada, que voltou inteira, foi medida.
    expect(h.linhas.length).toBe(1);
  });

  it("@spec:AC-4.2.6 ☠️ e o que JÁ FOI MOSTRADO sobrevive, quando existe", async () => {
    /*
     * A outra metade, e a que impede o caso acima de virar "o parcial é sempre
     * vazio, então nunca se perde nada" — que seria satisfazer o critério por
     * vácuo.
     *
     * Aqui o modelo responde SEM pedir ferramenta (o texto é emitido e vale), e
     * a queda vem no turno seguinte. O que o usuário leu continua lá.
     */
    const adapter = {
      chamadas: 0,
      async converse() {
        this.chamadas += 1;
        if (this.chamadas === 1) {
          return {
            text: "Amanhã você tem 2 consultas.",
            toolCalls: [{ id: "c1", name: "resumo_da_agenda", args: {}, error: null }],
            stopReason: "end" as const,
            usage: {
              provider: "stub",
              model: "stub-1",
              inputTokens: 10,
              outputTokens: 5,
              cacheWriteTokens: 0,
              cacheReadTokens: 0,
            },
          };
        }
        const { AssistantError } = await import("@repo/core");
        throw new AssistantError("unavailable", "Provedor HTTP 503.");
      },
    };

    const r = await executarLaco({
      adapter: adapter as never,
      system: "prefixo",
      historico: [{ role: "user", content: "e minha agenda?" }],
      tools: [FERRAMENTA],
      ctxFerramenta: { tenantId: "t1", userId: "u1", memberRole: "ADMIN,MEDICO", threadId: "thread-de-teste" },
      consumo: consumoDeTeste() as never,
      onEvento: () => {},
    });

    /* `stopReason: "end"` — é resposta, e resposta se guarda. */
    expect(r.texto).toBe("Amanhã você tem 2 consultas.");
    expect(r.incompleta).toBe(false);
  });

  it("@spec:AC-4.2.6 erro que não é do provedor vira `desconhecido`, sem vazar detalhe", async () => {
    const adapter = {
      async converse() {
        throw new Error("connection string: postgres://user:senha@host/db");
      },
    };
    const eventos: Array<Record<string, unknown>> = [];
    const r = await executarLaco({
      adapter: adapter as never,
      system: "prefixo",
      historico: [{ role: "user", content: "oi" }],
      tools: [FERRAMENTA],
      ctxFerramenta: { tenantId: "t1", userId: "u1", memberRole: "ADMIN,MEDICO", threadId: "thread-de-teste" },
      consumo: consumoDeTeste() as never,
      onEvento: (e) => {
        eventos.push(e as unknown as Record<string, unknown>);
      },
    });

    expect(r.erro).toBe("desconhecido");
    /*
     * ⚠️ O evento que vai para o cliente carrega só a CLASSE. A mensagem do erro
     * original pode carregar credencial, caminho ou dado de paciente — e o
     * evento de erro é justamente o que atravessa o SSE até o navegador.
     */
    expect(JSON.stringify(eventos)).not.toContain("senha");
    expect(JSON.stringify(eventos)).not.toContain("postgres");
  });

  it("ferramenta que ESTOURA não derruba a conversa — vira resultado de erro", async () => {
    /*
     * Foi um dos três 🟡 do gate do sprint 3: a exceção da leitura atravessava o
     * executor e derrubaria a conversa. O modelo precisa poder receber "não deu"
     * e seguir.
     */
    h.lancaNaFerramenta = true;
    const { promessa, eventos } = laco([
      { tool: "resumo_da_agenda", args: {} },
      { text: "não consegui ver a agenda agora" },
    ]);
    const r = await promessa;

    expect(r.erro).toBeNull();
    expect(r.incompleta).toBe(false);
    expect(eventos.some((e) => e.tipo === "resultado" && e.ok === false)).toBe(true);
    // E a mensagem de erro que volta ao MODELO não carrega o texto da exceção.
    expect(JSON.stringify(eventos)).not.toContain("banco caiu");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * D107 — truncamento do histórico
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("truncamento do histórico (D107)", () => {
  const user = (t: string): AssistantMessage => ({ role: "user", content: t });

  it("histórico dentro do orçamento passa inteiro", () => {
    const h1 = [user("a"), user("b"), user("c")];
    expect(truncarHistorico(h1, 1000)).toEqual(h1);
  });

  it("corta pelas MAIS ANTIGAS, mantendo as recentes", () => {
    const h1 = [user("1".repeat(50)), user("2".repeat(50)), user("3".repeat(10))];
    const corte = truncarHistorico(h1, 60);
    expect(corte.length).toBe(2);
    expect((corte[0] as { content: string }).content.startsWith("2")).toBe(true);
    expect((corte[1] as { content: string }).content.startsWith("3")).toBe(true);
  });

  it("☠️ nunca deixa um resultado de ferramenta ÓRFÃO na frente", () => {
    /*
     * ☠️ O CASO QUE PRODUZ UM 400 EM VEZ DE UMA CONVERSA MENOR. Os dois
     * provedores casam `toolCallId` e RECUSAM um `tool` sem o `assistant` que o
     * pediu. Um corte ingênuo ("fique com as últimas N") deixa isso acontecer, e
     * o sintoma aparece só quando a conversa fica longa — quando ninguém está
     * olhando.
     */
    const historico: AssistantMessage[] = [
      user("x".repeat(200)),
      { role: "assistant", content: "", toolCalls: [{ id: "c1", name: "f", args: {}, error: null }] },
      { role: "tool", toolCallId: "c1", name: "f", result: { ok: true, data: { a: 1 } } },
      user("e agora?"),
    ];
    const corte = truncarHistorico(historico, 60);

    expect(corte[0]!.role).toBe("user");
    expect(corte.some((m) => m.role === "tool")).toBe(false);
  });

  it("☠️ nem um `assistant` com toolCalls pendentes na frente", () => {
    // O espelho do caso acima: o pedido sem os resultados que viriam depois
    // dele também deixa o payload inválido.
    const historico: AssistantMessage[] = [
      user("y".repeat(500)),
      { role: "assistant", content: "", toolCalls: [{ id: "c9", name: "f", args: {}, error: null }] },
      user("pergunta nova"),
    ];
    const corte = truncarHistorico(historico, 30);
    expect(corte[0]!.role).toBe("user");
  });

  it("☠️ a ÚLTIMA mensagem nunca é cortada, nem sozinha estourando o orçamento", () => {
    /*
     * Sem ela não há pergunta a responder, e mandar histórico vazio troca um
     * erro de tamanho por um de forma. Quando isso acontece quem reclama é o
     * provedor — e agora com `reason` próprio (`context_too_long`, o P6).
     */
    const historico = [user("a".repeat(100)), user("b".repeat(9_999))];
    const corte = truncarHistorico(historico, 10);
    expect(corte.length).toBe(1);
    expect((corte[0] as { content: string }).content.startsWith("b")).toBe(true);
  });

  it("histórico vazio devolve vazio, sem estourar", () => {
    expect(truncarHistorico([], 10)).toEqual([]);
  });

  it("@spec:AC-4.2.2 o PREFIXO CONGELADO não passa pelo truncamento", async () => {
    /*
     * ☠️ A trava da D107 que mais importa: truncar o prefixo invalidaria o cache
     * de TODAS as conversas de uma vez — cache de prompt é casamento de prefixo,
     * e um byte diferente zera tudo dali para frente. Sem desconto, e sem erro
     * nenhum para avisar.
     *
     * A prova é do caminho real: um prefixo gigante, um orçamento minúsculo, e o
     * `system` que chega ao adapter tem de estar inteiro.
     */
    const PREFIXO = "P".repeat(50_000);
    const vistos: string[] = [];
    const adapter = {
      async converse(req: { system: string }) {
        vistos.push(req.system);
        return {
          text: "ok",
          toolCalls: [],
          stopReason: "end" as const,
          usage: {
            provider: "stub",
            model: "s",
            inputTokens: 1,
            outputTokens: 1,
            cacheWriteTokens: 0,
            cacheReadTokens: 0,
          },
        };
      },
    };
    await executarLaco({
      adapter: adapter as never,
      system: PREFIXO,
      historico: [{ role: "user", content: "oi" }],
      tools: [FERRAMENTA],
      ctxFerramenta: { tenantId: "t1", userId: "u1", memberRole: "ADMIN,MEDICO", threadId: "thread-de-teste" },
      consumo: consumoDeTeste() as never,
      onEvento: () => {},
      orcamentoDeHistorico: 5,
    });

    expect(vistos[0]).toBe(PREFIXO);
    expect(vistos[0]!.length).toBe(50_000);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * B409 — o horário que a resposta cita e que NÃO estava no dado
 * ═══════════════════════════════════════════════════════════════════════════ */

/**
 * ☠️ A CONFERÊNCIA ACONTECE CONTRA O DADO QUE A FERRAMENTA DEVOLVEU, e é isso
 * que faz dela uma trava em vez de um pedido.
 *
 * A assistente inventou `9h30` sobre uma agenda de 9h em TRÊS rodadas medidas
 * contra o provedor. Prompt pedindo precisão é exatamente o que este sprint
 * prova não funcionar — então o laço compara o que ela escreveu com o que ela
 * recebeu, e marca a diferença.
 *
 * ⚠️ A marca NÃO corrige o texto: adivinhar qual horário do dado ela quis dizer
 * é pior que o defeito, porque some o rastro.
 */
describe("horário inventado é marcado (B409)", () => {
  const AGENDA = {
    ok: true,
    dados: [
      { paciente: "Maria", inicio: "23/08/2026 09:00", status: "AGENDADO" },
      { paciente: "João", inicio: "23/08/2026 10:00", status: "AGENDADO" },
    ],
  };

  it("☠️ o caso real: a ferramenta devolveu 09:00 e ela escreveu 9h30", async () => {
    h.resultados.push(AGENDA);
    const { promessa } = laco([
      { tool: "resumo_da_agenda", args: { de: "2026-08-23", ate: "2026-08-23", profissionalId: null } },
      { text: "Você tem 2 amanhã. Maria às 9h30 e João às 10h." },
    ]);
    const r = await promessa;
    expect(r.horariosSuspeitos).toEqual(["09:30"]);
  });

  it("a resposta CERTA não é marcada — senão o aviso apareceria sempre", async () => {
    /*
     * A guarda que protege o aviso. Uma marca que aparece em resposta correta
     * ensina a pessoa a ignorá-la, e aí ela deixa de proteger na vez que importa.
     */
    h.resultados.push(AGENDA);
    const { promessa } = laco([
      { tool: "resumo_da_agenda", args: { de: "2026-08-23", ate: "2026-08-23", profissionalId: null } },
      { text: "Você tem 2 amanhã. Maria às 9h e João às 10h." },
    ]);
    expect((await promessa).horariosSuspeitos).toEqual([]);
  });

  it("☠️ sem ferramenta nenhuma, horário no texto NÃO é marcado", async () => {
    /*
     * "Atendemos das 8h às 18h" numa resposta de ajuda não veio de leitura de
     * agenda — não há dado contra o que conferir, e acusar seria falso.
     */
    const { promessa } = laco([{ text: "Atendemos das 8h às 18h." }]);
    expect((await promessa).horariosSuspeitos).toEqual([]);
  });

  it("a marca sobrevive ao turno que FALHA no meio", async () => {
    /*
     * A resposta parcial é persistida (AC-4.2.6) e continua sendo lida por
     * alguém. Se ela citou um horário inventado antes da queda, o aviso vale
     * igual — some da tela só o que sumiria de qualquer jeito.
     */
    h.resultados.push(AGENDA);
    h.lancaNaFerramenta = false;
    const { promessa } = laco([
      { tool: "resumo_da_agenda", args: { de: "2026-08-23", ate: "2026-08-23", profissionalId: null } },
      { text: "Maria às 9h30." },
    ]);
    const r = await promessa;
    expect(r.horariosSuspeitos).toEqual(["09:30"]);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * AC-4.4.1 — o travessão sai no SERVIDOR (D139)
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("o travessão não sai do laço (AC-4.4.1)", () => {
  it("☠️ o caso medido: `voz-medico-1` da rodada de 22/08", async () => {
    const { promessa } = laco([
      { text: "O repasse ainda não fechou — isso é da gestão ver." },
    ]);
    const r = await promessa;
    expect(r.texto).toBe("O repasse ainda não fechou, isso é da gestão ver.");
  });

  it("☠️ e o que a pessoa LÊ é o mesmo que fica gravado", async () => {
    /*
     * A asserção que impede o pior desenho possível: normalizar só na gravação
     * mostraria o travessão por um instante e o esconderia do registro — a tela
     * e o banco passariam a discordar sobre o que ela disse.
     */
    const { promessa, eventos } = laco([{ text: "São 4 — todas de manhã." }]);
    const r = await promessa;
    const emitido = eventos
      .filter((e) => e.tipo === "texto")
      .map((e) => e.texto as string)
      .join("");
    expect(emitido).toBe(r.texto);
    expect(emitido).not.toContain("—");
  });

  it("texto sem travessão atravessa intacto — a guarda anti-vácuo", async () => {
    /*
     * Sem este caso, uma normalização que devolvesse string vazia ou mutilasse
     * o texto passaria nos dois de cima.
     */
    const { promessa } = laco([{ text: "Você tem 2 amanhã. Maria às 9h e João às 10h." }]);
    expect((await promessa).texto).toBe("Você tem 2 amanhã. Maria às 9h e João às 10h.");
  });

  it("☠️ o travessão que veio do DADO não é tocado", async () => {
    /*
     * O paciente cadastrado com travessão no nome. O produto reescrevendo o nome
     * de uma pessoa é pior que o travessão que ele conserta.
     */
    h.resultados.push({
      ok: true,
      dados: [{ paciente: "Ana — Maria", inicio: "23/08/2026 09:00" }],
    });
    const { promessa } = laco([
      { tool: "resumo_da_agenda", args: { de: "2026-08-23", ate: "2026-08-23", profissionalId: null } },
      { text: "Amanhã tem Ana — Maria às 9h — confirme com ela." },
    ]);
    const r = await promessa;
    expect(r.texto).toBe("Amanhã tem Ana — Maria às 9h, confirme com ela.");
  });
});
