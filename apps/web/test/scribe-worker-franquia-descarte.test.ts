import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProntuarioService } from "@repo/core";
import { AI_QUOTA_DRAFT_FAILURE } from "@repo/contracts";
import {
  ASRSabotavel,
  LLMSabotavel,
  RepositorioEmMemoria,
  StorageSabotavel,
  TrilhaEmMemoria,
} from "./support/scribe-em-memoria";

/**
 * ☠️ O ÓRFÃO DE PHI NO RAMO DE RECUSA POR FRANQUIA — regressão introduzida pelo
 * sprint 3 e consertada nele (F4 do `qa-tester`).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE FOI QUEBRADO, E POR QUEM
 *
 * Este sprint acrescentou a marcação do rascunho no ramo de recusa por franquia,
 * para a tela poder distinguir "acabou a franquia" de "o Deepgram caiu"
 * (critério 9). A marcação estava certa; a ORDEM estava errada:
 *
 *     data: { state: "FALHOU", errorMessage: ..., audioKey: null }   // ← dentro
 *     await buildStorage().deleteObject(audioKey).catch(...)          //   da tx
 *
 * O `audioKey` era zerado ANTES do `deleteObject`, e o `deleteObject` tinha o erro
 * engolido por `.catch`. Com o S3 recusando o DELETE (403), o resultado era:
 * objeto de áudio **no bucket**, ponteiro **nulo**, rota devolvendo 200.
 *
 * ⚠️ Áudio de consulta médica é dado pessoal sensível (LGPD art. 5º, II). Sem
 * ponteiro, ninguém encontra o objeto para apagar depois: não há reentrega, não há
 * prazo, não há dono. Antes desta mudança o ramo não zerava o `audioKey`, então o
 * caso era recuperável — a regressão trocou "recuperável" por "invisível". É o
 * assunto do B351, que gerou as seis travas de `scribe-worker-audio.test.ts`
 * (intocadas), e nenhuma delas cobria ESTE recorte: as duas coisas dando errado
 * juntas, recusa de franquia **e** descarte falhando.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * A REGRA, QUE AGORA É A MESMA NOS DOIS RAMOS
 *
 * **Apagar primeiro, zerar o ponteiro depois — e só se o apagar deu certo.**
 * Ponteiro para objeto que existe é recuperável; ponteiro nulo para objeto que
 * existe não é. O `finally` do caminho de processamento já fazia assim (a trava
 * está em `scribe-worker-asr-sabotagem.test.ts`, "descarte que falha não derruba o
 * rascunho pronto"); este arquivo cobra o mesmo do ramo de recusa.
 *
 * ⚠️ `state` e `errorMessage` continuam gravados de qualquer forma: eles não
 * dependem do storage, e o critério 9 depende deles.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A MUTAÇÃO QUE REPROVA (rodada, com saída no relatório)
 *
 * Voltar o `audioKey: null` para dentro da transação — isto é, restaurar
 * exatamente o código que este sprint tinha antes do conserto. O caso "S3 recusa o
 * DELETE" reprova, porque o ponteiro vira nulo com o objeto ainda no bucket.
 */

const h = vi.hoisted(() => ({
  quota: { ok: false, reason: "exhausted", limit: 50 } as {
    ok: boolean;
    reason?: string;
    limit?: number;
  },
  auditoria: [] as { action: string; metadata: unknown }[],
  sessoes: [] as Record<string, unknown>[],
  repo: null as unknown as RepositorioEmMemoria,
  trilha: null as unknown as TrilhaEmMemoria,
  storage: null as unknown as StorageSabotavel,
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
          await h.repo.updateDraft("d1", args.data);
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
  buildStorage: () => h.storage,
  buildScribeService: () =>
    new ProntuarioService({
      repo: h.repo,
      audit: h.trilha,
      asr: new ASRSabotavel(),
      llm: new LLMSabotavel(),
      storage: h.storage as never,
    }),
}));

const { POST } = await import("@/app/api/worker/scribe/route");

const CHAVE = "tmp-audio/t1/s1/1786000000000.webm";

function pedido() {
  return new Request("http://localhost:3000/api/worker/scribe", {
    method: "POST",
    headers: { "content-type": "application/json", "x-zyma-internal": "segredo-de-dev" },
    body: JSON.stringify({
      tenantId: "t1",
      sessionId: "s1",
      draftId: "d1",
      audioKey: CHAVE,
    }),
  }) as unknown as Parameters<typeof POST>[0];
}

beforeEach(() => {
  h.quota = { ok: false, reason: "exhausted", limit: 50 };
  h.auditoria = [];
  h.sessoes = [];
  h.repo = new RepositorioEmMemoria();
  h.trilha = new TrilhaEmMemoria();
  h.storage = new StorageSabotavel();
});

describe("recusa por franquia: o descarte do áudio e o ponteiro", () => {
  it("caminho normal: o áudio é apagado E o ponteiro é zerado depois", async () => {
    const r = await POST(pedido());

    expect(h.storage.apagados, "o áudio ficou no bucket").toContain(CHAVE);
    expect(h.repo.rascunhos.get("d1")?.audioKey, "ponteiro morto para objeto apagado").toBeNull();
    expect(h.repo.estado()).toBe("FALHOU");
    expect(r.status).toBe(200);
  });

  /**
   * ☠️ A TRAVA DA REGRESSÃO. O S3 recusa o DELETE: o objeto FICA no bucket, então
   * o ponteiro tem de ficar também. Zerá-lo aqui é criar áudio clínico órfão —
   * sem ponteiro, sem prazo, sem dono.
   */
  it("S3 recusa o DELETE: o áudio FICA, e o ponteiro FICA com ele", async () => {
    h.storage.falhaAoApagar = new Error("S3 recusou o DELETE (403)");

    const r = await POST(pedido());

    expect(h.storage.apagados, "o objeto não foi apagado — é isso que o cenário monta").toHaveLength(
      0,
    );
    expect(
      h.repo.rascunhos.get("d1")?.audioKey,
      "órfão de PHI: o objeto ficou no bucket e o ponteiro foi apagado",
    ).toBe(CHAVE);
    // ⚠️ E a rota não vira erro por causa disso: o QStash reentregar não apagaria
    // o objeto (a recusa por franquia é definitiva), só repetiria a negativa.
    expect(r.status).toBe(200);
  });

  /**
   * ⚠️ O CRITÉRIO 9 NÃO DEPENDE DO STORAGE. Mesmo com o descarte falhando, o
   * `state` e a `errorMessage` do rascunho têm de estar gravados — é deles que o
   * stream SSE deriva o `aiQuotaBlocked`, que é o que impede a tela de oferecer
   * "Tentar novamente" num mês em que ele não pode funcionar.
   */
  it("com o descarte falhando, a causa da falha continua registrada", async () => {
    h.storage.falhaAoApagar = new Error("S3 fora do ar");

    await POST(pedido());

    const rascunho = h.repo.rascunhos.get("d1");
    expect(rascunho?.state).toBe("FALHOU");
    expect(rascunho?.errorMessage).toBe(AI_QUOTA_DRAFT_FAILURE);
    expect(h.auditoria.some((l) => l.action === "scribe.blocked_by_quota")).toBe(true);
    expect(h.sessoes.some((s) => s.state === "FALHOU")).toBe(true);
  });
});
