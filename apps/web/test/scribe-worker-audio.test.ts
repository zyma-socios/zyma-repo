import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ✅ TRAVA — O ÁUDIO DA CONSULTA É EFÊMERO, E NADA PROVAVA ISSO (B351).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O ACHADO
 *
 * O `evaluator` do sprint 15 removeu o `deleteObject(audioKey)` do ramo de
 * recusa por franquia e rodou a suíte inteira do `apps/web`: **445/445 verde**.
 * O worker do scribe não tinha um teste sequer — nem do descarte, nem do débito
 * de franquia, nem da porta de confiança.
 *
 * ⚠️ E O QUE SUMIA NA MUTAÇÃO NÃO É UM DETALHE DE IMPLEMENTAÇÃO. É áudio de
 * consulta médica: **dado pessoal sensível** (LGPD art. 5º, II), gravado com
 * paciente na sala. A arquitetura registra "áudio nunca persiste" e o worker
 * apaga em `finally` — sucesso ou falha. Era decisão declarada, escrita, e sem
 * ninguém guardando: qualquer refatoração do bloco podia levá-la embora em
 * silêncio, e o sintoma em produção seria áudio clínico acumulando no bucket.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * OS DOIS CAMINHOS DE DESCARTE, QUE SÃO DIFERENTES
 *
 * 1. **Recusa por franquia** — apaga ANTES de processar, num `catch` próprio, e
 *    devolve 200 para o QStash não reentregar (a recusa é definitiva no mês).
 *    O áudio some sem nunca ter ido para o ASR.
 * 2. **Processado (ou falhou no meio)** — apaga no `finally`, zera o `audioKey`
 *    no rascunho e grava a trilha. O transcript sobrevive para reprocessar sem
 *    áudio novo; o áudio, não.
 *
 * Os dois são testados, porque uma refatoração que unifique os dois ramos é
 * exatamente o tipo de mudança que perderia um deles.
 */

const h = vi.hoisted(() => ({
  quota: { ok: true } as { ok: boolean; reason?: string; limit?: number },
  apagados: [] as string[],
  falhaDoPipeline: null as Error | null,
  auditoria: [] as { action: string; metadata: unknown }[],
  draftsAtualizados: [] as Record<string, unknown>[],
  sessoes: [] as Record<string, unknown>[],
}));

vi.mock("server-only", () => ({}));

vi.mock("@repo/db", () => ({
  withTenant: async (_t: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      consultationSession: {
        update: async (args: { data: Record<string, unknown> }) => {
          h.sessoes.push(args.data);
          return args.data;
        },
      },
      prontuarioDraft: {
        update: async (args: { data: Record<string, unknown> }) => {
          h.draftsAtualizados.push(args.data);
          return args.data;
        },
      },
      auditLog: {
        create: async (args: { data: { action: string; metadata: unknown } }) => {
          h.auditoria.push({ action: args.data.action, metadata: args.data.metadata });
          return args.data;
        },
      },
    }),
}));

vi.mock("@/lib/ai-quota", () => ({
  consumeAiConsult: async () => h.quota,
}));

vi.mock("@/lib/scribe-services", () => ({
  internalWorkerSecret: () => "segredo-de-dev",
  buildStorage: () => ({
    deleteObject: async (chave: string) => {
      h.apagados.push(chave);
    },
  }),
  buildScribeService: () => ({
    processDraft: async () => {
      if (h.falhaDoPipeline) throw h.falhaDoPipeline;
    },
    failDraft: async () => {},
  }),
}));

const { POST } = await import("@/app/api/worker/scribe/route");

const CHAVE = "audio/t1/consulta-abc.webm";

function pedido(over: Record<string, unknown> = {}) {
  const corpo = JSON.stringify({
    tenantId: "t1",
    sessionId: "s1",
    draftId: "d1",
    audioKey: CHAVE,
    ...over,
  });
  return new Request("http://localhost:3000/api/worker/scribe", {
    method: "POST",
    headers: { "content-type": "application/json", "x-zyma-internal": "segredo-de-dev" },
    body: corpo,
  }) as unknown as Parameters<typeof POST>[0];
}

beforeEach(() => {
  h.quota = { ok: true };
  h.apagados = [];
  h.falhaDoPipeline = null;
  h.auditoria = [];
  h.draftsAtualizados = [];
  h.sessoes = [];
});

describe("o áudio da consulta não sobrevive ao worker", () => {
  /**
   * ☠️ A MUTAÇÃO DO `evaluator`. Remover o descarte do ramo de recusa deixava
   * 445/445 verde — e o áudio de uma consulta que NUNCA foi processada ficava
   * no bucket sem dono nem prazo.
   */
  it("franquia recusada: o áudio é apagado sem nunca ter sido processado", async () => {
    h.quota = { ok: false, reason: "limite_atingido", limit: 100 };

    const r = await POST(pedido());

    expect(h.apagados, "o áudio ficou no bucket").toContain(CHAVE);
    /* 200 de propósito: a recusa é definitiva no mês, e reentregar só repetiria
       a negativa — com o áudio já apagado, a reentrega não teria o que fazer. */
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: false });
    expect(h.auditoria.some((l) => l.action === "scribe.blocked_by_quota")).toBe(true);
  });

  /** ⚠️ E a sessão vai para FALHOU — senão a tela fica girando para sempre. */
  it("franquia recusada: a sessão fica FALHOU, e não pendurada", async () => {
    h.quota = { ok: false, reason: "limite_atingido" };

    await POST(pedido());

    expect(h.sessoes.some((s) => s.state === "FALHOU")).toBe(true);
  });

  it("caminho feliz: o áudio é apagado depois de processar", async () => {
    const r = await POST(pedido());

    expect(h.apagados).toContain(CHAVE);
    expect(r.status).toBe(200);
    expect(h.sessoes.some((s) => s.state === "PRONTA")).toBe(true);
  });

  /**
   * ☠️ O RAMO QUE MAIS IMPORTA: falhou no meio do pipeline. É a hora em que a
   * tentação de "guardar para reprocessar" aparece — e é justamente quando o
   * áudio já passou pelo ASR e virou transcript. O transcript sobrevive; o
   * áudio, não.
   */
  it("pipeline falhando: o áudio é apagado assim mesmo", async () => {
    h.falhaDoPipeline = new Error("Deepgram fora do ar");

    const r = await POST(pedido());

    expect(h.apagados, "áudio preservado depois de falha — é PHI no bucket").toContain(CHAVE);
    expect(r.status).toBe(200);
    expect(h.sessoes.some((s) => s.state === "FALHOU")).toBe(true);
  });

  /**
   * ⚠️ APAGAR DO BUCKET NÃO BASTA: o `audioKey` do rascunho tem de ser zerado.
   * Uma chave apontando para objeto inexistente é ponteiro morto que faz a
   * próxima pessoa acreditar que o áudio existe — e tentar buscá-lo.
   */
  it("o rascunho perde a referência ao áudio, não só o bucket", async () => {
    await POST(pedido());

    expect(h.draftsAtualizados.some((d) => d.audioKey === null)).toBe(true);
    expect(h.auditoria.some((l) => l.action === "draft.transitioned")).toBe(true);
  });

  /**
   * ⚠️ A PORTA. O `tenantId` do payload só é usado DEPOIS da validação de
   * confiança — sem esta trava, um POST anônimo escolheria o tenant.
   */
  it("sem o segredo, o worker recusa antes de olhar o payload", async () => {
    const anonimo = new Request("http://localhost:3000/api/worker/scribe", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tenantId: "t1", sessionId: "s1", draftId: "d1", audioKey: CHAVE }),
    }) as unknown as Parameters<typeof POST>[0];

    const r = await POST(anonimo);

    expect(r.status).toBe(401);
    expect(h.apagados, "tocou no storage antes de autenticar").toHaveLength(0);
    expect(h.auditoria, "gravou trilha para um pedido não confiável").toHaveLength(0);
  });
});
