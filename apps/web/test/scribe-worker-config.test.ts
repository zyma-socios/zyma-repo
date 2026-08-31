import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ✅ TRAVA — ERRO DE CONFIGURAÇÃO NOSSO NÃO CUSTA COTA DO CLIENTE (B394).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O ACHADO, E A ORDEM QUE O PRODUZIU
 *
 * Quando o default do Gemini foi removido de propósito — para falhar alto sem
 * `GEMINI_MODEL` —, isso criou um `throw` na CONSTRUÇÃO do adapter. E a
 * construção morava, na rota do worker, DEPOIS de tudo que custa. Ordem medida
 * pelo gate `testar-sistema:falhas` (2ª rodada):
 *
 *   `consumeAiConsult`: 271  →  `acquireScribeLease`: 389
 *   →  `buildScribeService`: 415  →  `try`: 418
 *
 * Consequência de um erro de configuração **nosso**: a franquia do CLIENTE já
 * debitada, o lease preso por ~360s, o áudio não descartado e o rascunho sem ir
 * para FALHOU. E nada disso dentro do `try`.
 *
 * ✅ O que NÃO acontecia (medido, `chamouRede=false`): nenhuma chamada paga a
 * provedor — `buildScribeService` constrói ASR e LLM juntos e nenhum dos dois
 * construtores faz I/O. É exatamente isso que torna seguro subir a construção
 * para o topo do handler, e é o conserto.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE A ASSERÇÃO É "NÃO FOI CHAMADO", E NÃO "DEU ERRO"
 *
 * Envolver a construção num `try` também faria o handler falhar com elegância —
 * e teria deixado o defeito de pé, porque a cota já teria sido consumida e
 * `consumeAiConsult` é idempotente por `draftId`, **não reversível**. O dano da
 * B394 nunca foi o `throw` solto: foi o cliente pagar por um erro nosso.
 *
 * Por isso estes casos afirmam a ORDEM (ninguém debitou, ninguém pegou lease),
 * e não o desfecho. Um teste que só afirmasse "a rota falha" passaria verde com
 * o defeito inteiro dentro.
 */

const h = vi.hoisted(() => ({
  falhaDaConstrucao: null as Error | null,
  debitos: [] as string[],
  leases: [] as string[],
  apagados: [] as string[],
}));

vi.mock("server-only", () => ({}));

vi.mock("@repo/db", () => ({
  withTenant: async (_t: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      consultationSession: { update: async (a: { data: unknown }) => a.data },
      prontuarioDraft: { update: async (a: { data: unknown }) => a.data },
      auditLog: { create: async (a: { data: unknown }) => a.data },
    }),
}));

vi.mock("@/lib/ai-quota", () => ({
  consumeAiConsult: async (tenantId: string, draftId: string) => {
    h.debitos.push(`${tenantId}/${draftId}`);
    return { ok: true };
  },
}));

vi.mock("@/lib/scribe-lease", () => ({
  acquireScribeLease: async (tenantId: string, draftId: string) => {
    h.leases.push(`${tenantId}/${draftId}`);
    return { ok: true };
  },
  releaseScribeLease: async () => {},
  SCRIBE_LEASE_KIND: "scribe_lease",
}));

vi.mock("@/lib/scribe-services", () => ({
  internalWorkerSecret: () => "segredo-de-dev",
  buildStorage: () => ({
    deleteObject: async (chave: string) => {
      h.apagados.push(chave);
    },
  }),
  /* A falha do CONSTRUTOR — é isto que `GEMINI_MODEL` ausente produz hoje. */
  buildScribeService: () => {
    if (h.falhaDaConstrucao) throw h.falhaDaConstrucao;
    return {
      processDraft: async () => {},
      failDraft: async () => {},
    };
  },
}));

const { POST } = await import("@/app/api/worker/scribe/route");

function pedido() {
  return new Request("http://localhost:3000/api/worker/scribe", {
    method: "POST",
    headers: { "content-type": "application/json", "x-zyma-internal": "segredo-de-dev" },
    body: JSON.stringify({
      tenantId: "t1",
      sessionId: "s1",
      draftId: "d1",
      audioKey: "audio/t1/consulta-abc.webm",
    }),
  }) as unknown as Parameters<typeof POST>[0];
}

beforeEach(() => {
  h.falhaDaConstrucao = null;
  h.debitos = [];
  h.leases = [];
  h.apagados = [];
});

describe("B394 — a construção do serviço acontece ANTES de qualquer custo", () => {
  it("config quebrada: a franquia do cliente NÃO é debitada", async () => {
    h.falhaDaConstrucao = new Error("GEMINI_MODEL ausente");

    await expect(POST(pedido())).rejects.toThrow(/GEMINI_MODEL/);

    /* A asserção que É a B394: com o defeito de volta, `debitos` teria uma
       entrada e a cota do cliente teria ido embora por um erro nosso. */
    expect(h.debitos, "a franquia foi debitada por erro de configuração NOSSO").toEqual([]);
  });

  it("config quebrada: o lease NÃO é tomado — nada fica preso por ~360s", async () => {
    h.falhaDaConstrucao = new Error("GEMINI_MODEL ausente");

    await expect(POST(pedido())).rejects.toThrow();

    expect(h.leases, "o lease foi tomado e ficaria preso até expirar").toEqual([]);
  });

  it("com a config sã, débito e lease continuam acontecendo — na ordem de sempre", async () => {
    /*
     * ⚠️ O PAR OBRIGATÓRIO. Sem ele, "subir a construção" poderia ter virado
     * "não debitar nunca", e os dois casos acima passariam verdes enquanto o
     * produto deixaria de cobrar franquia de todo mundo. O caminho feliz precisa
     * continuar cobrando.
     */
    const r = await POST(pedido());

    expect(h.debitos).toEqual(["t1/d1"]);
    expect(h.leases).toEqual(["t1/d1"]);
    expect(r.status).toBe(200);
  });
});
