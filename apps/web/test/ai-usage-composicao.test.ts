import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AiCallContext } from "@repo/core";

/**
 * ✅ O COMPOSITION ROOT LIGA A MEDIÇÃO (feature 2.3) — `buildLLM` e
 * `buildScribeService` entregam o contexto ao ADAPTER.
 *
 * O `ai-usage-fiacao.test.ts` prova que os workers entregam o `refId` ao
 * composition root. Falta o último palmo: que o composition root o repasse ao
 * adapter, que é quem mede. Sem esta trava, `buildScribeService` poderia receber
 * o `draftId` e ignorá-lo — e os dois arquivos de fiação ficariam verdes com a
 * medição desligada.
 *
 * ⚠️ Também guarda a escolha de NÃO medir o stub e o placeholder: nenhum dos dois
 * fala com provedor, e uma linha de consumo para uma chamada que nunca saiu do
 * processo é medição inventada.
 */

const h = vi.hoisted(() => ({
  gemini: [] as ({ usage?: AiCallContext | null } | undefined)[],
  anthropic: [] as ({ usage?: AiCallContext | null } | undefined)[],
  stub: 0,
  placeholder: 0,
}));

vi.mock("server-only", () => ({}));

vi.mock("@repo/db", () => ({
  createTenantRepositories: () => ({ prontuario: {}, audit: {} }),
  prisma: { aiModelPrice: { findMany: async () => [] } },
}));

vi.mock("@repo/core/adapters", () => ({
  GeminiLLMAdapter: class {
    constructor(options?: { usage?: AiCallContext | null }) {
      h.gemini.push(options);
    }
  },
  AnthropicLLMAdapter: class {
    constructor(options?: { usage?: AiCallContext | null }) {
      h.anthropic.push(options);
    }
  },
  StubLLMAdapter: class {
    constructor() {
      h.stub += 1;
    }
  },
  PlaceholderLLMAdapter: class {
    constructor() {
      h.placeholder += 1;
    }
  },
  DeepgramASRAdapter: class {},
  PlaceholderASRAdapter: class {},
  S3StorageAdapter: class {},
  QStashQueueAdapter: class {},
  DirectQueueAdapter: class {},
}));

const { buildLLM, buildScribeService } = await import("@/lib/scribe-services");

beforeEach(() => {
  h.gemini.length = 0;
  h.anthropic.length = 0;
  h.stub = 0;
  h.placeholder = 0;
  vi.stubEnv("LLM_ADAPTER", "gemini");
});

describe("composition root do consumo de IA", () => {
  it("@spec:AC-2.3.1 buildScribeService com draftId constrói o adapter MEDINDO", () => {
    buildScribeService("t1", "d1");

    expect(h.gemini).toHaveLength(1);
    const usage = h.gemini[0]?.usage;
    expect(usage).toMatchObject({ kind: "scribe", tenantId: "t1", refId: "d1" });
    expect(usage?.sink).toBeTruthy();
  });

  it("@spec:AC-2.3.3 buildScribeService SEM draftId não mede — comportamento antigo", () => {
    // É o caso do `approveDraft`, que constrói o service e não chama LLM nenhum.
    buildScribeService("t1");

    expect(h.gemini[0]?.usage).toBeNull();
  });

  it("@spec:AC-2.3.3 stub e placeholder não recebem contexto: não há chamada a medir", () => {
    vi.stubEnv("LLM_ADAPTER", "stub");
    buildLLM({ kind: "scribe", tenantId: "t1", refId: "d1" });

    vi.stubEnv("LLM_ADAPTER", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    buildLLM({ kind: "scribe", tenantId: "t1", refId: "d1" });

    expect(h.stub).toBe(1);
    expect(h.placeholder).toBe(1);
    expect(h.gemini).toHaveLength(0);
    expect(h.anthropic).toHaveLength(0);
  });
});
