import { beforeEach, describe, expect, it, vi } from "vitest";
import { IMPORT_EXTRACTION_FAILURE } from "@repo/contracts";
import { LLMError } from "@repo/core";

/**
 * ☠️ `extractionError` NÃO CARREGA O PRONTUÁRIO — B373, sprint 4 da
 * SPEC-PRE-PENTEST.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O CAMPO QUE A B373 NÃO REGISTRAVA
 *
 * A B373 nasceu com três adapters. `ImportedRecord.extractionError` não estava
 * nela — apareceu quando se perguntou "quem MAIS produz este padrão?" em vez de
 * trabalhar pela lista.
 *
 * O caminho é o mesmo do rascunho, e o payload é pior: o worker de importação
 * chama `buildLLM`, logo o MESMO `gemini-llm` cujo 400 ecoa o conteúdo enviado
 * — e o que ele envia são páginas de prontuário importado. O `extractionError`
 * mora em `IMPORTED_METADATA`, o lado servido a quem não pode ler conteúdo.
 *
 * ⚠️ E o motivo de este arquivo existir agora: os 42 rascunhos do banco de dev
 * têm ZERO `errorMessage`, o que quer dizer que **o caminho de falha nunca foi
 * exercitado**. Conserto em caminho virgem é o que passa verde e quebra em
 * produção — então aqui ele é forçado, não presumido.
 */

const h = vi.hoisted(() => ({
  /** Erro que o LLM lança em TODAS as tentativas. */
  erroDoLlm: null as Error | null,
  /** O que foi gravado em `extractionError`. */
  escritas: [] as Record<string, unknown>[],
}));

vi.mock("server-only", () => ({}));

vi.mock("@repo/db", () => ({
  withTenant: async (_t: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      importedRecord: {
        update: async (args: { data: Record<string, unknown> }) => {
          h.escritas.push(args.data);
          return args.data;
        },
        findUnique: async () => ({
          id: "imp1",
          tenantId: "t1",
          fileKey: "importados/t1/laudo.pdf",
          mimeType: "application/pdf",
          pageCount: 1,
          extractionState: "PENDENTE",
        }),
      },
    }),
}));

vi.mock("@/lib/ai-quota", () => ({
  consumeAiConsult: async () => ({ ok: true }),
  consumeAiImport: async () => ({ ok: true }),
  MAX_IMPORT_REPROCESS: 3,
}));

vi.mock("@/lib/scribe-services", () => ({
  internalWorkerSecret: () => "segredo-de-dev",
  buildStorage: () => ({
    readObject: async () => Buffer.from("pdf-falso"),
  }),
  buildLLM: () => ({
    structure: async () => {
      if (h.erroDoLlm) throw h.erroDoLlm;
      return {};
    },
  }),
}));

const { POST } = await import("@/app/api/worker/import/route");

function pedido() {
  return new Request("http://localhost:3000/api/worker/import", {
    method: "POST",
    headers: { "content-type": "application/json", "x-zyma-internal": "segredo-de-dev" },
    body: JSON.stringify({ tenantId: "t1", importedRecordId: "imp1" }),
  }) as unknown as Parameters<typeof POST>[0];
}

beforeEach(() => {
  h.erroDoLlm = null;
  h.escritas = [];
});

describe("extractionError não recebe texto de provedor", () => {
  /**
   * O corpo é o formato REAL que a API do Google devolve quando ecoa o payload
   * — e aqui o payload é uma página de prontuário.
   */
  it("erro que carrega o conteúdo do prontuário não vaza para a coluna @spec:AC-4.4", async () => {
    h.erroDoLlm = new LLMError(
      'Gemini HTTP 400: {"error":{"message":"Invalid JSON payload received. Unknown name \\"x\\" at contents[0].parts[0].inline_data: \\"laudo de Maria Silva, CPF 123.456.789-00, ressonância de crânio\\""}}',
    );

    await POST(pedido());

    const falha = h.escritas.find((e) => e.extractionState === "FALHOU");
    expect(falha, "o worker não marcou o registro como FALHOU").toBeDefined();

    const gravado = String(falha!.extractionError ?? "");
    expect(gravado).toBe(IMPORT_EXTRACTION_FAILURE);
    expect(gravado).not.toContain("Maria Silva");
    expect(gravado).not.toContain("123.456.789-00");
    expect(gravado).not.toContain("ressonância");
    expect(gravado).not.toContain("contents[0]");
    expect(gravado).not.toContain("Invalid JSON payload");
  });

  /**
   * ⚠️ TRAVA DO DETECTOR. Sem ela, o caso acima passaria com um worker que
   * simplesmente nunca escreve nada na coluna — e o teste leria como garantia o
   * que seria só ausência.
   */
  it("o caminho de falha REALMENTE escreve na coluna @spec:AC-4.4", async () => {
    h.erroDoLlm = new LLMError("qualquer falha");

    await POST(pedido());

    const falha = h.escritas.find((e) => e.extractionState === "FALHOU");
    expect(falha?.extractionError).toBeTruthy();
    expect(falha?.extractionError).toBe(IMPORT_EXTRACTION_FAILURE);
  });
});
