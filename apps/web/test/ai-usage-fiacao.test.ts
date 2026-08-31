import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AiCallContext } from "@repo/core";

/**
 * ✅ A FIAÇÃO DO CONTEXTO DE CONSUMO (feature 2.3) — quem SABE o `refId` entrega
 * a quem MEDE.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE ARQUIVO EXISTE
 *
 * O adapter só sabe `provider`, `model` e `tokens`. O `refId` é conhecido lá
 * atrás, no worker — e o AC-2.3.1 exige que ele chegue. **Tirar o `draftId` da
 * chamada de `buildScribeService` não quebra teste nenhum de comportamento**: o
 * scribe continua funcionando, a consulta continua sendo processada, e as linhas
 * de consumo passam a nascer sem dono. É a classe de defeito que só aparece
 * meses depois, na hora de responder "de qual clínica veio este gasto?".
 *
 * A trava, então, é sobre a FIAÇÃO em si — o mesmo motivo do
 * `clinical-access-fiacao.test.ts`.
 */

const h = vi.hoisted(() => ({
  /** Contextos que o worker de importação entregou a `buildLLM`. */
  contextosDoImport: [] as (AiCallContext | null | undefined)[],
  /** Argumentos com que o worker do scribe construiu o service. */
  argsDoScribe: [] as unknown[][],
}));

vi.mock("server-only", () => ({}));

vi.mock("@repo/db", () => ({
  withTenant: async (_t: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      importedRecord: {
        update: async (args: { data: Record<string, unknown> }) => args.data,
        findUnique: async () => ({
          id: "imp1",
          fileKey: "importados/t1/laudo.pdf",
          mimeType: "application/pdf",
          pageCount: 1,
          patientId: "p1",
          extractionState: "PENDENTE",
        }),
      },
      consultationSession: { update: async () => ({}) },
      prontuarioDraft: { update: async () => ({}) },
      auditLog: { create: async () => ({}) },
    }),
}));

vi.mock("@/lib/ai-quota", () => ({
  consumeAiConsult: async () => ({ ok: true }),
  consumeAiImport: async () => ({ ok: true }),
  MAX_IMPORT_REPROCESS: 3,
}));

vi.mock("@/lib/scribe-lease", () => ({
  acquireScribeLease: async () => ({ ok: true }),
  releaseScribeLease: async () => {},
}));

vi.mock("@/lib/scribe-services", () => ({
  internalWorkerSecret: () => "segredo-de-dev",
  buildStorage: () => ({
    readObject: async () => Buffer.from("pdf-falso"),
    deleteObject: async () => {},
  }),
  buildLLM: (usage?: AiCallContext | null) => {
    h.contextosDoImport.push(usage);
    return { structure: async () => ({ queixaPrincipal: "dor" }) };
  },
  buildScribeService: (...args: unknown[]) => {
    h.argsDoScribe.push(args);
    return {
      processDraft: async () => {},
      failDraft: async () => {},
    };
  },
}));

const { POST: postImport } = await import("@/app/api/worker/import/route");
const { POST: postScribe } = await import("@/app/api/worker/scribe/route");

function pedido(url: string, body: unknown) {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-zyma-internal": "segredo-de-dev" },
    body: JSON.stringify(body),
  }) as unknown as Parameters<typeof postImport>[0];
}

beforeEach(() => {
  h.contextosDoImport.length = 0;
  h.argsDoScribe.length = 0;
});

describe("fiação do contexto de consumo de IA", () => {
  it("@spec:AC-2.3.1 o worker do scribe entrega o draftId a quem constrói o LLM", async () => {
    await postScribe(
      pedido("http://localhost:3000/api/worker/scribe", {
        tenantId: "t1",
        sessionId: "s1",
        draftId: "d1",
        audioKey: "audio/t1/s1.webm",
      }),
    );

    expect(h.argsDoScribe).toHaveLength(1);
    expect(h.argsDoScribe[0]).toEqual(["t1", "d1"]);
  });

  it("@spec:AC-2.3.1 o worker de importação entrega kind=ai_import e refId=importedRecordId", async () => {
    await postImport(
      pedido("http://localhost:3000/api/worker/import", {
        tenantId: "t1",
        importedRecordId: "imp1",
      }),
    );

    expect(h.contextosDoImport).toHaveLength(1);
    const ctx = h.contextosDoImport[0];
    expect(ctx).toMatchObject({ kind: "ai_import", tenantId: "t1", refId: "imp1" });
    // Sem sink não se mede nada — é o campo que liga a medição.
    expect(ctx?.sink).toBeTruthy();
    expect(typeof ctx?.precos).toBe("function");
  });
});
