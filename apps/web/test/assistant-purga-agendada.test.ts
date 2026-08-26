import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ✅ TRAVAS DO AGENDADOR DA PURGA (B415) — a rota que o Vercel Cron chama.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A TRAVA QUE IMPORTA É A DO `withTenant`, E ELA É CONTRAINTUITIVA
 *
 * O defeito que esta rota existe para NÃO cometer não produz erro nenhum: um
 * `deleteMany` cross-tenant feito com o cliente base apagaria **zero linhas e
 * devolveria 200**, porque `zyma_app` é NOBYPASSRLS e a política não casaria com
 * nada. Verde para sempre, conversa viva, promessa de 30 dias quebrada.
 *
 * Um teste que só olhasse "respondeu 200?" passaria no código defeituoso. Por
 * isso as travas abaixo olham **por onde a purga passou**: um `withTenant` por
 * clínica, com o id certo, e o cliente que `executarPurga` recebe tem de ser o
 * `tx` daquele escopo — nunca o `prisma` base.
 *
 * ⚠️ Mutação conferida: trocar `withTenant(id, tx => executarPurga(tx, …))` por
 * `executarPurga(prisma, …)` mata os dois primeiros casos.
 */

const h = vi.hoisted(() => ({
  clinicas: [] as { id: string }[],
  /** Cada chamada de `executarPurga`: de que tenant veio e com que cliente. */
  chamadas: [] as { tenantId: string; clienteDoTenant: boolean; aplicar: boolean }[],
  /** O que cada clínica devolve, por id. */
  resultado: {} as Record<string, { mensagens: number; conversasVazias: number }>,
  /** Empurra o relógio a cada clínica, para exercitar o orçamento de tempo. */
  msPorClinica: 0,
  erros: [] as { msg: string; dados: unknown }[],
  /** Cada chamada do saneamento de sessões de certificado (sprint 2, A6). */
  saneamentos: [] as { tenantId: string; clienteDoTenant: boolean }[],
  /** Quantas sessões o saneamento devolve por clínica. */
  sessoesSaneadasPorClinica: 0,
  /** Cada chamada da purga de 12 meses das sessões já saneadas. */
  apagamentos: [] as { tenantId: string; clienteDoTenant: boolean }[],
  /** Quantas linhas velhas a purga devolve por clínica. */
  sessoesApagadasPorClinica: 0,
}));

vi.mock("server-only", () => ({}));

const PRISMA_BASE = { organization: { findMany: async () => h.clinicas } };

vi.mock("@repo/db", () => ({
  ASSISTANT_RETENTION_DAYS: 30,
  prisma: PRISMA_BASE,
  withTenant: async (tenantId: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({ __tenant: tenantId }),
  executarPurga: async (
    cliente: { __tenant?: string },
    opcoes: { agora: Date; aplicar: boolean },
  ) => {
    const tenantId = cliente.__tenant ?? "(cliente base — NÃO escopado)";
    h.chamadas.push({
      tenantId,
      clienteDoTenant: typeof cliente.__tenant === "string",
      aplicar: opcoes.aplicar,
    });
    if (h.msPorClinica) vi.advanceTimersByTime(h.msPorClinica);
    const r = h.resultado[tenantId] ?? { mensagens: 0, conversasVazias: 0 };
    return { ...r, cutoff: new Date("2026-07-23T00:00:00.000Z"), aplicado: opcoes.aplicar };
  },
  /*
   * ⚠️ O saneamento das sessões de certificado PEGA CARONA nesta passada
   * (sprint 2 da SPEC-ICP-CERTILLION, achado A6 do gate de segurança): ela já
   * é a única rotina diária que enumera clínicas e entra em cada uma sob
   * `withTenant`, e uma rota nova exigiria uma entrada NOVA no Vercel Cron —
   * cujo modo de falha é SILÊNCIO.
   *
   * Registra o cliente recebido pela mesma razão que o `executarPurga` acima:
   * `SignatureSession` tem RLS e o `zyma_app` é NOBYPASSRLS, então chamar com
   * o cliente base apagaria ZERO linhas **devolvendo sucesso**.
   */
  sanitizarSessoesDeAssinatura: async (cliente: { __tenant?: string }) => {
    h.saneamentos.push({
      tenantId: cliente.__tenant ?? "(cliente base — NÃO escopado)",
      clienteDoTenant: typeof cliente.__tenant === "string",
    });
    return h.sessoesSaneadasPorClinica ?? 0;
  },
  /*
   * O segundo tempo da faxina: a linha JÁ SANEADA e velha demais para servir à
   * auditoria sai de vez (12 meses, decisão do dono em 25/08/2026).
   *
   * ⚠️ Registra o cliente pela MESMA razão dos dois acima — `deleteMany`
   * cross-tenant sob RLS apagaria zero linhas devolvendo sucesso.
   */
  apagarSessoesDeAssinaturaVelhas: async (cliente: { __tenant?: string }) => {
    h.apagamentos.push({
      tenantId: cliente.__tenant ?? "(cliente base — NÃO escopado)",
      clienteDoTenant: typeof cliente.__tenant === "string",
    });
    return h.sessoesApagadasPorClinica ?? 0;
  },
}));

vi.mock("@/lib/observability", () => ({
  captureIssue: () => {},
  log: {
    assistant: {
      info: () => {},
      warn: () => {},
      error: (msg: string, dados: unknown) => h.erros.push({ msg, dados }),
    },
  },
}));

vi.mock("@/lib/scribe-services", () => ({
  internalWorkerSecret: () => "segredo-de-dev",
}));

const { GET } = await import("@/app/api/worker/purge-assistant/route");

/** Pedido mínimo com o formato que a rota lê. */
function pedido(opcoes: { auth?: string; interno?: string; ensaio?: boolean } = {}) {
  const headers = new Map<string, string>();
  if (opcoes.auth) headers.set("authorization", opcoes.auth);
  if (opcoes.interno) headers.set("x-zyma-internal", opcoes.interno);
  return {
    headers: { get: (k: string) => headers.get(k) ?? null },
    nextUrl: { searchParams: new URLSearchParams(opcoes.ensaio ? "ensaio=1" : "") },
  } as never;
}

const AMBIENTE = { ...process.env };

beforeEach(() => {
  h.clinicas = [{ id: "t1" }, { id: "t2" }, { id: "t3" }];
  h.chamadas = [];
  h.resultado = {};
  h.msPorClinica = 0;
  h.erros = [];
  h.saneamentos = [];
  h.sessoesSaneadasPorClinica = 0;
  h.apagamentos = [];
  h.sessoesApagadasPorClinica = 0;
  process.env = { ...AMBIENTE, CRON_SECRET: "cron-ok", NODE_ENV: "production" } as never;
});

describe("agendador da purga do assistente", () => {
  it("@spec:AC-4.1.9 ☠️ purga DENTRO de withTenant, uma vez por clínica — o cliente base apagaria zero sem erro", async () => {
    const r = await GET(pedido({ auth: "Bearer cron-ok" }));
    expect(r.status).toBe(200);

    expect(h.chamadas.map((c) => c.tenantId)).toEqual(["t1", "t2", "t3"]);
    /*
     * ESTE é o caso que morre com a mutação. Sem ele, a rota podia chamar
     * `executarPurga(prisma, …)` e o teste seguiria verde — que é exatamente o
     * modo de falha silencioso que a rota existe para evitar.
     */
    expect(h.chamadas.every((c) => c.clienteDoTenant)).toBe(true);
  });

  it("@spec:AC-4.1.9 soma o que cada clínica apagou, e o total é o que sai na resposta", async () => {
    h.resultado = {
      t1: { mensagens: 4, conversasVazias: 1 },
      t3: { mensagens: 7, conversasVazias: 2 },
    };
    const corpo = await (await GET(pedido({ auth: "Bearer cron-ok" }))).json();

    expect(corpo).toMatchObject({
      ok: true,
      ensaio: false,
      clinicas: 3,
      mensagens: 11,
      conversasVazias: 3,
      truncado: false,
      retencaoDias: 30,
    });
    /* O corte vai na resposta para a rodada ser auditável sem abrir o log. */
    expect(corpo.cutoff).toBe("2026-07-23T00:00:00.000Z");
  });

  it("@spec:AC-4.1.9 `?ensaio=1` NÃO apaga — é o jeito de conferir contra produção sem risco", async () => {
    const corpo = await (await GET(pedido({ auth: "Bearer cron-ok", ensaio: true }))).json();
    expect(corpo.ensaio).toBe(true);
    expect(h.chamadas.every((c) => c.aplicar === false)).toBe(true);
  });

  it("☠️ em produção SEM `CRON_SECRET` a rota RECUSA — endpoint de DELETE não fica aberto por env esquecida", async () => {
    delete (process.env as Record<string, unknown>).CRON_SECRET;
    const r = await GET(pedido({ auth: "Bearer cron-ok" }));
    expect(r.status).toBe(401);
    expect(h.chamadas).toHaveLength(0);
  });

  it("☠️ e o atalho de desenvolvimento NÃO vale em produção", async () => {
    delete (process.env as Record<string, unknown>).CRON_SECRET;
    const r = await GET(pedido({ interno: "segredo-de-dev" }));
    expect(r.status).toBe(401);
    expect(h.chamadas).toHaveLength(0);
  });

  it("segredo errado é 401, e nenhuma clínica é tocada", async () => {
    const r = await GET(pedido({ auth: "Bearer chute" }));
    expect(r.status).toBe(401);
    expect(h.chamadas).toHaveLength(0);
  });

  it("sem cabeçalho nenhum é 401", async () => {
    expect((await GET(pedido())).status).toBe(401);
  });

  it("fora de produção, sem `CRON_SECRET`, o atalho interno roda — é como se testa à mão", async () => {
    process.env = { ...AMBIENTE, NODE_ENV: "development" } as never;
    delete (process.env as Record<string, unknown>).CRON_SECRET;
    const r = await GET(pedido({ interno: "segredo-de-dev" }));
    expect(r.status).toBe(200);
    expect(h.chamadas).toHaveLength(3);
  });

  it("☠️ estourar o orçamento de tempo PARA e AVISA — truncar em silêncio faria a varredura parecer completa", async () => {
    vi.useFakeTimers();
    try {
      /* Cada clínica gasta metade do orçamento: a terceira não entra. */
      h.msPorClinica = 130_000;
      const corpo = await (await GET(pedido({ auth: "Bearer cron-ok" }))).json();

      expect(corpo.truncado).toBe(true);
      expect(corpo.clinicas).toBe(2);
      /*
       * `error` e não `warn`, e o aviso NOMEIA quantas ficaram: a ordem das
       * clínicas é estável, então truncar sempre abandona as MESMAS — e é isso
       * que precisa saltar aos olhos, não o fato de ter truncado.
       */
      expect(h.erros).toHaveLength(1);
      expect(h.erros[0]?.dados).toMatchObject({ visitadas: 2, total: 3, faltaram: 1 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("sem clínica nenhuma, responde 200 com zero — e `cutoff` nulo, não inventado", async () => {
    h.clinicas = [];
    const corpo = await (await GET(pedido({ auth: "Bearer cron-ok" }))).json();
    expect(corpo).toMatchObject({ ok: true, clinicas: 0, mensagens: 0, truncado: false });
    expect(corpo.cutoff).toBeNull();
  });
});

/* ── O saneamento das sessões de certificado (sprint 2, achado A6) ─────── */

describe("o saneamento das sessões de certificado pega carona na passada", () => {
  it("🔴 roda uma vez por clínica, com o tx do withTenant", async () => {
    /*
     * Mesma armadilha do `executarPurga` acima, e o mesmo motivo:
     * `SignatureSession` tem RLS e o `zyma_app` é NOBYPASSRLS. Chamado com o
     * cliente BASE, o `updateMany` casaria com política nenhuma e devolveria
     * **zero linhas com sucesso** — o cron ficaria verde para sempre enquanto
     * o access token do PSC e o CPF do médico seguem no banco.
     */
    const { GET } = await import("@/app/api/worker/purge-assistant/route");
    await GET(pedido({ auth: "Bearer cron-ok" }));

    expect(h.saneamentos).toHaveLength(3);
    expect(h.saneamentos.map((s) => s.tenantId)).toEqual(["t1", "t2", "t3"]);
    expect(h.saneamentos.every((s) => s.clienteDoTenant)).toBe(true);
  });

  it("o total saneado sai na resposta", async () => {
    h.sessoesSaneadasPorClinica = 2;
    const { GET } = await import("@/app/api/worker/purge-assistant/route");
    const res = await GET(pedido({ auth: "Bearer cron-ok" }));
    const corpo = (await res.json()) as { sessoesDeAssinaturaSaneadas: number };

    /* 3 clínicas × 2 = 6. Um número que ninguém soma é um número que ninguém
       confere. */
    expect(corpo.sessoesDeAssinaturaSaneadas).toBe(6);
  });

  it("🔴 `?ensaio=1` NÃO saneia — dry-run não escreve", async () => {
    /*
     * O ensaio existe para conferir contra produção sem risco, e o saneamento
     * é destrutivo por natureza (o token não volta). Rodar em dry-run seria a
     * pior surpresa possível de uma ferramenta que promete não escrever.
     */
    const { GET } = await import("@/app/api/worker/purge-assistant/route");
    await GET(pedido({ auth: "Bearer cron-ok", ensaio: true }));

    expect(h.saneamentos).toHaveLength(0);
  });
});

describe("a purga de 12 meses das sessões já saneadas", () => {
  it("🔴 roda DEPOIS do saneamento, por clínica, com o tx do withTenant", async () => {
    /*
     * ☠️ A ORDEM É O PONTO, e ela não é estética: o `deleteMany` só alcança
     * linha SEM segredo. Rodar a purga ANTES do saneamento deixaria para o dia
     * seguinte exatamente a linha que acabou de ser limpa — e o atraso passaria
     * despercebido, porque no dia seguinte ela sai.
     */
    h.sessoesSaneadasPorClinica = 1;
    h.sessoesApagadasPorClinica = 2;
    const { GET } = await import("@/app/api/worker/purge-assistant/route");
    const res = await GET(pedido({ auth: "Bearer cron-ok" }));
    const corpo = (await res.json()) as { sessoesDeAssinaturaApagadas: number };

    expect(h.apagamentos).toHaveLength(3);
    expect(h.apagamentos.every((a) => a.clienteDoTenant)).toBe(true);
    expect(corpo.sessoesDeAssinaturaApagadas).toBe(6);
  });

  it("🔴 `?ensaio=1` não apaga nada", async () => {
    /* Apagar é irreversível: o ensaio existe para conferir contra produção sem
       risco, e um dry-run que apaga é a pior surpresa possível. */
    const { GET } = await import("@/app/api/worker/purge-assistant/route");
    await GET(pedido({ auth: "Bearer cron-ok", ensaio: true }));

    expect(h.apagamentos).toHaveLength(0);
  });
});
