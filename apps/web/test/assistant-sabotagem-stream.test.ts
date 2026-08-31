import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * O PROVEDOR CAI NO MEIO DO STREAM (Sprint 4, feature 4.2 — AC-4.2.6).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O QUE O USUÁRIO JÁ LEU NÃO PODE SUMIR
 *
 * A regra, escrita na SPEC: *"a mensagem parcial é PERSISTIDA com marca de
 * incompleta, nunca some"*. E a razão está na frase seguinte dela — sumir com o
 * que o usuário já viu na tela é **pior que o erro**, porque ele fica sem saber
 * se o que leu valia. Ele recarrega a página, a resposta não está mais lá, e
 * agora ele não sabe se a informação estava certa, se chegou a existir, ou se
 * ele imaginou.
 *
 * O comportamento certo tem TRÊS partes, e este arquivo prova as três:
 *   1. o cliente recebe um evento de `erro` — ele fica sabendo na hora;
 *   2. o texto parcial vai para o BANCO, com `incomplete: true`;
 *   3. o `fim` do stream carrega a marca, para a interface pôr a tarja sem
 *      precisar reler o banco.
 *
 * ⚠️ Duas delas passariam sozinhas com o defeito dentro: um stream que só
 * emitisse o erro (sem persistir) e um que persistisse sem marcar. Por isso as
 * três, e por isso a asserção sobre o CONTEÚDO gravado, não só sobre a chamada.
 */

const h = vi.hoisted(() => ({
  gravadas: [] as Array<Record<string, unknown>>,
  bancoCaiAoGravar: false,
  escalados: [] as string[],
  falha: "provedor" as "provedor" | "contexto" | "pedido" | "nenhuma",
}));

vi.mock("server-only", () => ({}));

/** O texto que o usuário JÁ VIU na tela antes de o provedor cair. */
const PARCIAL = "Amanhã você tem 4 consultas. A primeira é às ";

vi.mock("@/lib/assistant/service", () => ({
  recusaDaPorta: async () => null,
  construirAssistente: () => ({
    ok: true as const,
    choice: "stub" as const,
    order: ["stub" as const],
    adapter: { converse: async () => ({}) },
  }),
  consumoDaMensagem: () => ({ kind: "assistant", tenantId: "t1", refId: "m1" }),
}));

vi.mock("@/lib/assistant/loop", () => ({
  executarLaco: async (entrada: { onEvento: (e: unknown) => void }) => {
    if (h.falha === "nenhuma") {
      entrada.onEvento({ tipo: "texto", texto: "Tudo certo por aqui." });
      return {
        texto: "Tudo certo por aqui.",
        passos: 1,
        incompleta: false,
        tetoAtingido: false,
        horariosSuspeitos: [], propostasCriadas: [],
        erro: null,
      };
    }
    /* O usuário viu isto na tela... */
    entrada.onEvento({ tipo: "texto", texto: PARCIAL });
    /* ...e então o provedor caiu. */
    const reason =
      h.falha === "contexto"
        ? "context_too_long"
        : h.falha === "pedido"
          ? "pedido_invalido"
          : "unavailable";
    entrada.onEvento({ tipo: "erro", reason });
    return { texto: PARCIAL, passos: 1, incompleta: true, tetoAtingido: false, erro: reason, horariosSuspeitos: [], propostasCriadas: [] };
  },
}));

vi.mock("@/lib/app-context", () => ({
  getApiContext: async () => ({
    ok: true as const,
    ctx: { tenantId: "t1", userId: "u1", memberRole: "ADMIN,MEDICO" },
  }),
  apiForbidden: () => new Response("forbidden", { status: 403 }),
}));

vi.mock("@/lib/rate-limit", () => ({ rateLimit: () => true }));
vi.mock("@/lib/ai-quota", () => ({
  consumeAssistantMessage: async () => ({ ok: true, reason: "consumed", used: 1 }),
}));

vi.mock("@repo/db", () => ({
  withTenant: async (_t: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      organization: { findUnique: async () => ({ name: "Clínica Teste" }) },
      assistantThread: {
        findFirst: async () => null,
        create: async () => ({ id: "th1" }),
        update: async () => ({ id: "th1" }),
      },
      assistantMessage: {
        findMany: async () => [],
        create: async (args: { data: Record<string, unknown> }) => {
          h.gravadas.push(args.data);
          /* B404: o banco cai ao gravar a RESPOSTA (a pergunta já entrou). */
          if (h.bancoCaiAoGravar && args.data.role === "assistant") {
            throw new Error("banco caiu");
          }
          return { id: `linha-${h.gravadas.length}` };
        },
      },
    }),
}));

vi.mock("@/lib/assistant/registry", () => ({ buildRegistry: () => [] }));
vi.mock("@/lib/assistant/surfaces", () => ({ resolverContexto: async () => ({ ok: false }) }));
vi.mock("@/lib/observability", () => ({
  captureIssue: async (_l: unknown, titulo: string) => {
    h.escalados.push(titulo);
  },
  log: { assistant: { info: () => {}, warn: () => {}, error: () => {} } },
}));

const { TEXTO_DA_RECUSA } = await import("@/components/assistant/estados");
const { POST } = await import("@/app/api/assistant/stream/route");

function pedido() {
  return new Request("http://localhost/api/assistant/stream", {
    method: "POST",
    body: JSON.stringify({ mensagem: "como está minha agenda?", threadId: null, superficie: null }),
  }) as never;
}

async function eventos(res: Response) {
  const texto = await res.text();
  return texto
    .split("\n\n")
    .filter((b) => b.startsWith("data: "))
    .map((b) => JSON.parse(b.slice(6)) as Record<string, unknown>);
}

/** A linha da RESPOSTA (a primeira gravada é a pergunta do usuário). */
const resposta = () => h.gravadas.find((g) => g.role === "assistant");

beforeEach(() => {
  h.gravadas.length = 0;
  h.escalados.length = 0;
  h.bancoCaiAoGravar = false;
  h.falha = "provedor";
});

describe("provedor cai no meio do stream (AC-4.2.6)", () => {
  it("@spec:AC-4.2.6 o cliente recebe um evento de `erro`", async () => {
    const evs = await eventos(await POST(pedido()));
    const erro = evs.find((e) => e.t === "erro");
    expect(erro).toBeDefined();
    expect(erro!.codigo).toBe("provider");
  });

  it("@spec:AC-4.2.6 ☠️ a mensagem parcial é PERSISTIDA — ela nunca some", async () => {
    await eventos(await POST(pedido()));

    const linha = resposta();
    expect(linha, "a resposta parcial não foi gravada").toBeDefined();
    /*
     * O CONTEÚDO, não só a existência da linha. Uma gravação com `content: ""`
     * satisfaria "foi persistida" e perderia exatamente o que o critério
     * protege: o texto que o usuário leu.
     */
    expect(linha!.content).toBe(PARCIAL);
  });

  it("@spec:AC-4.2.6 e vai marcada como INCOMPLETA", async () => {
    await eventos(await POST(pedido()));
    expect(resposta()!.incomplete).toBe(true);
  });

  it("@spec:AC-4.2.6 o `fim` do stream também carrega a marca", async () => {
    /*
     * Para a interface pôr a tarja sem uma segunda ida ao banco. Sem isto, a
     * tela mostraria a resposta cortada como se estivesse inteira até o próximo
     * carregamento — que é o pior dos dois mundos: o usuário confia agora e
     * descobre depois.
     */
    const evs = await eventos(await POST(pedido()));
    const fim = evs.at(-1)!;
    expect(fim.t).toBe("fim");
    expect(fim.incompleta).toBe(true);
  });

  it("@spec:AC-4.2.6 a ordem é: texto → erro → fim", async () => {
    // O erro chega ANTES do fim, e o texto antes dos dois: o usuário vê a
    // resposta se formando, vê que parou, e só então o stream fecha.
    const evs = await eventos(await POST(pedido()));
    const tipos = evs.map((e) => e.t);
    expect(tipos.indexOf("texto")).toBeLessThan(tipos.indexOf("erro"));
    expect(tipos.indexOf("erro")).toBeLessThan(tipos.indexOf("fim"));
  });

  it("@spec:P6 contexto estourado tem código PRÓPRIO — não é 'o provedor caiu'", async () => {
    /*
     * `provider` significa "tente de novo"; `context_too_long` é o oposto —
     * tentar de novo com a mesma conversa falha igual. A interface precisa
     * dizer coisas diferentes, e a queda automática da D128 precisa NÃO
     * retentar. É o `P6`, decidido pelo dono em 20/08/2026.
     */
    h.falha = "contexto";
    const evs = await eventos(await POST(pedido()));
    expect(evs.find((e) => e.t === "erro")!.codigo).toBe("context_too_long");
    // E a parcial continua sendo salva — o motivo da queda não muda isso.
    expect(resposta()!.incomplete).toBe(true);
  });

  /**
   * 🔴 A METADE DE PRODUTO DA D158 — sem esta trava, ela some sem nada acender.
   *
   * ☠️ **Achado do `evaluator` na rodada 2 do sprint 8**: apagar o mapeamento em
   * `stream/route.ts` **compila** (a função recebe `reason: string` e tem
   * catch-all), a suíte fica **verde**, e o erro permanente cai em `provider` —
   * cujo texto convida a tentar de novo. Era exatamente o defeito que a D158
   * existe para fechar, voltando pela porta da interface.
   *
   * ⚠️ **`pedido_invalido` significa "o pedido está errado e insistir não
   * adianta"**, e a pessoa precisa ler isso em vez de "pode tentar de novo".
   * Mesmo desenho e mesma razão do irmão `context_too_long`, logo acima.
   */
  it("🔴 pedido inválido tem código PRÓPRIO — insistir não adianta (D158)", async () => {
    h.falha = "pedido";
    const evs = await eventos(await POST(pedido()));

    expect(evs.find((e) => e.t === "erro")!.codigo).toBe("pedido_invalido");
    // ⛔ E NÃO caiu no balde grosso, que é o que a trava impede.
    expect(evs.find((e) => e.t === "erro")!.codigo).not.toBe("provider");
    // A parcial continua salva — o motivo da queda não muda isso.
    expect(resposta()!.incomplete).toBe(true);
  });

  /**
   * ⚠️ E o texto que a pessoa lê NÃO oferece tentar de novo. Sem esta metade, o
   * código próprio chegaria à tela e a tela diria a mesma coisa de sempre.
   */
  it("⛔ e o texto de `pedido_invalido` não convida a insistir (D158)", async () => {
    expect(TEXTO_DA_RECUSA.pedido_invalido.podeTentarDeNovo).toBe(false);
    expect(TEXTO_DA_RECUSA.pedido_invalido.titulo).toBeTruthy();
    // Controle: o balde grosso oferece, e é essa a diferença.
    expect(TEXTO_DA_RECUSA.provider.podeTentarDeNovo).toBe(true);
  });

  it("☠️ turno SEM falha grava a resposta como completa — a guarda anti-vácuo", async () => {
    /*
     * Sem este caso, `incomplete: true` poderia ser o valor de TODA resposta
     * gravada — e os quatro casos acima passariam com a marca colada em
     * qualquer coisa, inclusive nas respostas inteiras. Aí a interface poria a
     * tarja de "interrompida" em tudo, e a tarja deixaria de significar algo.
     */
    h.falha = "nenhuma";
    const evs = await eventos(await POST(pedido()));

    expect(evs.some((e) => e.t === "erro")).toBe(false);
    expect(resposta()!.incomplete).toBe(false);
    expect(resposta()!.content).toBe("Tudo certo por aqui.");
    expect(evs.at(-1)!.incompleta).toBe(false);
  });

  it("a PERGUNTA do usuário também está gravada, e antes da resposta", async () => {
    // A conversa reabre com histórico (é o entregável do sprint). Uma resposta
    // sem a pergunta ao lado é um histórico que não se lê.
    await eventos(await POST(pedido()));
    expect(h.gravadas[0]!.role).toBe("user");
    expect(h.gravadas[0]!.content).toBe("como está minha agenda?");
    expect(h.gravadas[1]!.role).toBe("assistant");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * B404 — o BANCO cai ao gravar a resposta que a pessoa JÁ LEU
 * ═══════════════════════════════════════════════════════════════════════════ */

/**
 * ☠️ MESMO DANO DO AC-4.2.6, OUTRA CAUSA — e por isso ele não estava coberto.
 *
 * O critério cobre o PROVEDOR caindo no meio: ali o texto é parcial e É
 * persistido. Aqui o provedor entregou tudo e o BANCO caiu na hora de guardar.
 * Sem o `try/catch`, a exceção escapava do `start()` do `ReadableStream`:
 * `controller.close()` nunca rodava, o `fim` nunca chegava, o cliente fazia
 * `parcial: null` e **o texto sumia da tela**. Nada persistia, a franquia já
 * tinha sido debitada, e a exceção acontecia ANTES do `captureIssue` — invisível
 * nas duas pontas.
 */
describe("o banco cai ao GRAVAR (B404)", () => {
  beforeEach(() => {
    /* ⚠️ `"nenhuma"` e não `null`: o provedor entrega TUDO aqui. O que cai é o
       banco. Com o provedor falhando junto, o `captureIssue` da falha de
       provedor dispararia e a guarda anti-vácuo do fim deste bloco não
       conseguiria distinguir uma escalada da outra — ela pegou isso. */
    h.falha = "nenhuma";
    h.bancoCaiAoGravar = true;
  });

  it("☠️ o stream FECHA direito: o evento `fim` chega mesmo assim", async () => {
    const res = await POST(pedido());
    const evs = await eventos(res);
    expect(evs.map((e) => e.t)).toContain("fim");
  });

  it("☠️ e ele diz que NÃO guardou — é o que a interface mostra à pessoa", async () => {
    const evs = await eventos(await POST(pedido()));
    const fim = evs.find((e) => e.t === "fim");
    expect(fim?.guardada).toBe(false);
    /* Sem linha no banco não há id: `null` em vez de um id inventado. */
    expect(fim?.messageId).toBeNull();
  });

  it("☠️ a OPERAÇÃO enxerga — sem isto a falha só existia para quem olhava a tela", async () => {
    await eventos(await POST(pedido()));
    expect(h.escalados.join(" ")).toContain("NÃO foi gravada");
  });

  it("o texto que a pessoa leu foi ENTREGUE antes da queda", async () => {
    /* A garantia que sobra quando a persistência falha: o que ela leu, leu. */
    const evs = await eventos(await POST(pedido()));
    expect(evs.some((e) => e.t === "texto")).toBe(true);
  });

  it("☠️ com o banco SÃO, nada disso aparece — a guarda anti-vácuo", async () => {
    /*
     * Sem este caso, um `fim` que sempre dissesse `guardada: false` passaria em
     * todos os de cima, e a interface avisaria "não guardei" em toda resposta.
     */
    h.bancoCaiAoGravar = false;
    const evs = await eventos(await POST(pedido()));
    const fim = evs.find((e) => e.t === "fim");
    expect(fim?.guardada).toBeUndefined();
    expect(fim?.messageId).not.toBeNull();
    expect(h.escalados).toEqual([]);
  });
});
