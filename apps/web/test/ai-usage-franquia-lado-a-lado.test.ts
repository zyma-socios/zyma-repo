import { beforeEach, describe, expect, it, vi } from "vitest";
import { montarConsumoDeChamada, usagePeriod, type PrecoDeModelo } from "@repo/contracts";

/**
 * ☠️ FRANQUIA E CUSTO MEDIDO CONTAM COISAS DIFERENTES — E O REPROCESSAMENTO É
 * ONDE ISSO FICA VISÍVEL (SPEC-ASSISTENTE-IA, AC-2.3.2).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ LEIA ANTES DE "CONSERTAR" A SEGUNDA LINHA
 *
 * Depois de um reprocessamento existem, para o MESMO `refId`:
 *
 *   • **UMA** linha de franquia (`AiUsageEvent` + `UsageCounter` em 1);
 *   • **DUAS** linhas de `AiCallUsage`.
 *
 * Isso NÃO é duplicação, e o instinto de "deduplicar por rascunho" é o defeito
 * que este arquivo existe para barrar:
 *
 *   • a **franquia** mede *o que o cliente pode* — falha nossa não consome
 *     crédito dele, então ela é idempotente por rascunho (a chave é o unique
 *     `(tenantId, kind, refId)`);
 *   • `AiCallUsage` mede *o que a Zyma pagou* — e a Zyma pagou DUAS chamadas,
 *     com duas linhas na fatura do provedor. Uma por CHAMADA (D120).
 *
 * Quem igualar as duas apaga metade do custo de todo reprocessamento do produto,
 * e o painel passa a mostrar um número menor que a fatura — o sentido de erro que
 * ninguém investiga, porque parece boa notícia.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE É REAL AQUI
 *
 * `consumeAiConsult`, `registerAiRetry` e `prismaUsageSink` são o código de
 * produção. O dublê é o `@repo/db`: um fake de tabela com o unique de verdade —
 * é ele que faz a segunda chamada colidir, em vez de um `if` do teste concordar
 * com a expectativa de quem o escreveu.
 *
 * ⚠️ SENTINELA: SQL que o fake não reconhece LANÇA, em vez de devolver vazio.
 * Sem isso, mudar o `INSERT ... ON CONFLICT` da franquia faria o fake responder
 * "não incrementou" para sempre — e este arquivo ficaria verde provando nada.
 */

const TENANT = "tenant-1";
const DRAFT = "draft-1";

const PRECO: PrecoDeModelo = {
  id: "price-1",
  provider: "gemini",
  model: "gemini-2.0-flash",
  inputMicrosPerMTok: 1_500_000,
  outputMicrosPerMTok: 6_000_000,
  cacheWriteMicrosPerMTok: 0,
  cacheReadMicrosPerMTok: 0,
  effectiveFrom: new Date("2026-01-01T00:00:00Z"),
};

interface LinhaLedger {
  tenantId: string;
  kind: string;
  refId: string;
  quantity: number;
  period: string;
}

const h = vi.hoisted(() => ({
  /** `AiUsageEvent`, com o unique `(tenantId, kind, refId)` que o banco tem. */
  ledger: new Map<string, unknown>(),
  /** `UsageCounter`, chaveado por `(tenantId, kind, period)`. */
  contadores: new Map<string, number>(),
  /** `AiCallUsage` — append-only, como no banco. */
  consumo: [] as Record<string, unknown>[],
  /** SQL que o fake não reconheceu. Tem de ficar VAZIO. */
  sqlDesconhecido: [] as string[],
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/entitlements", () => ({
  entitlements: async () => ({
    values: { ai_consults_per_month: 10 },
    source: "teste",
  }),
}));

vi.mock("@repo/db", () => {
  const chave = (t: string, k: string, r: string) => `${t}|${k}|${r}`;

  /** O `INSERT ... ON CONFLICT DO UPDATE ... WHERE count < limite` da franquia. */
  const queryRaw = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const sql = strings.join("?");
    if (!sql.includes('"UsageCounter"') || !sql.includes("ON CONFLICT")) {
      h.sqlDesconhecido.push(sql);
      throw new Error(
        "a bancada não reconhece esta instrução SQL — ela espera o incremento " +
          "condicionado do UsageCounter. Atualize os dois juntos.",
      );
    }
    const [tenantId, kind, period, limite] = values as [string, string, string, number?];
    const k = `${tenantId}|${kind}|${period}`;
    const atual = h.contadores.get(k) ?? 0;
    if (limite !== undefined && atual >= limite) return [];
    h.contadores.set(k, atual + 1);
    return [{ count: atual + 1 }];
  };

  const tx = {
    $queryRaw: queryRaw,
    aiUsageEvent: {
      findUnique: async (args: {
        where: { tenantId_kind_refId: { tenantId: string; kind: string; refId: string } };
      }) => {
        const { tenantId, kind, refId } = args.where.tenantId_kind_refId;
        return h.ledger.get(chave(tenantId, kind, refId)) ?? null;
      },
      create: async (args: { data: LinhaLedger }) => {
        const { tenantId, kind, refId } = args.data;
        const k = chave(tenantId, kind, refId);
        // O unique do banco — é ele que recusa o segundo débito e o segundo retry.
        if (h.ledger.has(k)) throw new Error("unique violation (AiUsageEvent)");
        h.ledger.set(k, { id: `evt-${h.ledger.size + 1}`, ...args.data });
        return args.data;
      },
    },
    usageCounter: {
      findUnique: async (args: {
        where: { tenantId_kind_period: { tenantId: string; kind: string; period: string } };
      }) => {
        const { tenantId, kind, period } = args.where.tenantId_kind_period;
        const count = h.contadores.get(`${tenantId}|${kind}|${period}`);
        return count === undefined ? null : { count };
      },
    },
    aiCallUsage: {
      create: async (args: { data: Record<string, unknown> }) => {
        h.consumo.push(args.data);
        return { id: `uso-${h.consumo.length}` };
      },
    },
  };

  return {
    withTenant: async (_t: string, fn: (client: unknown) => Promise<unknown>) => fn(tx),
    prisma: {
      aiModelPrice: { findMany: async () => [PRECO] },
      usageCounter: tx.usageCounter,
    },
  };
});

const { AI_RETRY_KIND, consumeAiConsult, registerAiRetry } = await import("@/lib/ai-quota");
const { prismaUsageSink } = await import("@/lib/ai-usage");

/** Uma chamada de LLM ao provedor, já precificada — o que o adapter entregaria. */
function chamadaDoScribe() {
  return montarConsumoDeChamada(
    {
      tenantId: TENANT,
      kind: "scribe",
      refId: DRAFT,
      provider: "gemini",
      model: "gemini-2.0-flash",
      em: new Date(),
      inputTokens: 1_000,
      outputTokens: 200,
    },
    [PRECO],
  );
}

function franquiaDoMes(): number {
  return h.contadores.get(`${TENANT}|ai_consults|${usagePeriod()}`) ?? 0;
}

beforeEach(() => {
  h.ledger.clear();
  h.contadores.clear();
  h.consumo.length = 0;
  h.sqlDesconhecido.length = 0;
});

describe("AC-2.3.2 — franquia × custo medido, lado a lado", () => {
  it("@spec:AC-2.3.2 reprocessar gera a SEGUNDA linha de consumo e NENHUM débito novo de franquia", async () => {
    /* ── 1ª passada: o worker debita a franquia e o adapter reporta a chamada ── */
    const primeiro = await consumeAiConsult(TENANT, DRAFT);
    await prismaUsageSink.record(chamadaDoScribe());

    expect(primeiro).toMatchObject({ ok: true, reason: "consumed", used: 1 });
    expect(franquiaDoMes()).toBe(1);
    expect(h.consumo).toHaveLength(1);

    /* ── Reprocessamento: o médico aperta "tentar de novo" ─────────────────── */
    const retry = await registerAiRetry(TENANT, DRAFT);
    // O worker/reentrega pede o débito de novo — e a idempotência recusa.
    const segundo = await consumeAiConsult(TENANT, DRAFT);
    // Segunda chamada ao provedor: segunda linha, com fatura própria.
    await prismaUsageSink.record(chamadaDoScribe());

    expect(retry.allowed).toBe(true);

    /* ── O LADO A LADO, que é a razão deste arquivo existir ────────────────── */
    expect(segundo).toMatchObject({ ok: true, reason: "already_counted" });
    expect(franquiaDoMes()).toBe(1); // ☠️ a franquia NÃO andou
    expect(h.consumo).toHaveLength(2); // ☠️ o custo andou, e DEVE andar

    // As duas linhas de consumo falam do MESMO rascunho — não são de consultas
    // diferentes que por acaso somaram duas.
    expect(h.consumo.map((l) => l.refId)).toEqual([DRAFT, DRAFT]);
    expect(h.consumo.map((l) => l.kind)).toEqual(["scribe", "scribe"]);
    expect(h.consumo.map((l) => l.costMicros)).toEqual([2_700, 2_700]);

    // E o reprocessamento entrou no ledger PRÓPRIO, sem tocar a franquia.
    expect([...h.ledger.keys()]).toContain(`${TENANT}|${AI_RETRY_KIND}|${DRAFT}`);
    expect(h.sqlDesconhecido).toEqual([]);
  });

  it("@spec:AC-2.3.2 o segundo reprocessamento é recusado — e o teto é da FRANQUIA, não do custo", async () => {
    await consumeAiConsult(TENANT, DRAFT);
    await prismaUsageSink.record(chamadaDoScribe());

    expect((await registerAiRetry(TENANT, DRAFT)).allowed).toBe(true);
    await prismaUsageSink.record(chamadaDoScribe());
    // Um por rascunho: o unique recusa o segundo.
    expect((await registerAiRetry(TENANT, DRAFT)).allowed).toBe(false);

    /*
     * O teto de reprocessamento é o que impede a conta aberta com o fornecedor —
     * e ele age ANTES da chamada. `AiCallUsage` não tem teto nenhum: ela é o
     * livro-caixa, e livro-caixa que recusa lançamento não é livro-caixa.
     */
    expect(h.consumo).toHaveLength(2);
    expect(franquiaDoMes()).toBe(1);
  });
});
