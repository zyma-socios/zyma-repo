import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma, withTenant } from "../src/index";

/**
 * B44 — teto de reprocessamento por REGISTRO importado, contra o BANCO DE
 * VERDADE.
 *
 * O que precisa ser provado é comportamento de Postgres: o incremento de
 * `AiUsageEvent.quantity` condicionado ao teto, por `(tenantId, kind, refId)`,
 * sob concorrência. Mock não prova travamento de linha.
 *
 * Roda só com RUN_DB_TESTS=1, igual aos outros testes de banco:
 *   RUN_DB_TESTS=1 pnpm --filter @repo/db test
 */

const KIND = "ai_import_retry";
const PERIOD = "2099-01"; // período fictício: não colide com uso real
const MAX = 3;
const T = randomUUID();

/**
 * Cópia fiel do incremento de `apps/web/lib/ai-quota.ts:registerAiImportRetry`.
 * Duplicado de propósito: o teste prova a SEMÂNTICA SQL, e amarrar o pacote de
 * banco ao app inverteria a dependência (mesma razão do entitlements.quota).
 */
async function registerRetry(
  tenantId: string,
  refId: string,
  max: number,
): Promise<{ allowed: boolean }> {
  const rows = await withTenant(tenantId, (tx) =>
    tx.$queryRaw<{ quantity: number }[]>`
      INSERT INTO "AiUsageEvent" ("id", "tenantId", "kind", "refId", "quantity", "period")
      SELECT gen_random_uuid()::text, ${tenantId}, ${KIND}, ${refId}, 1, ${PERIOD}
      WHERE ${max} > 0
      ON CONFLICT ("tenantId", "kind", "refId")
      DO UPDATE SET "quantity" = "AiUsageEvent"."quantity" + 1
      WHERE "AiUsageEvent"."quantity" < ${max}
      RETURNING "quantity"
    `,
  );
  return { allowed: rows.length > 0 };
}

describe.skipIf(!process.env.RUN_DB_TESTS)("B44 — teto de reprocessamento por registro", () => {
  beforeAll(async () => {
    await prisma.organization.create({
      data: { id: T, name: "Clínica Reprocess", slug: `r-${T.slice(0, 8)}` },
    });
  });

  afterAll(async () => {
    await prisma.$executeRawUnsafe(`DELETE FROM "AiUsageEvent" WHERE "tenantId" = $1`, T);
    await prisma.organization.deleteMany({ where: { id: T } });
    await prisma.$disconnect();
  });

  it("permite exatamente MAX reprocessamentos do mesmo registro, e barra o próximo", async () => {
    const rec = randomUUID();
    const r1 = await registerRetry(T, rec, MAX);
    const r2 = await registerRetry(T, rec, MAX);
    const r3 = await registerRetry(T, rec, MAX);
    const r4 = await registerRetry(T, rec, MAX);

    expect([r1.allowed, r2.allowed, r3.allowed]).toEqual([true, true, true]);
    expect(r4.allowed).toBe(false);

    const row = await withTenant(T, (tx) =>
      tx.aiUsageEvent.findUnique({
        where: { tenantId_kind_refId: { tenantId: T, kind: KIND, refId: rec } },
      }),
    );
    // O contador NUNCA passa do teto, mesmo com a 4ª tentativa.
    expect(row?.quantity).toBe(MAX);
  });

  it("o teto é POR REGISTRO: outro registro tem sua própria conta", async () => {
    const recA = randomUUID();
    const recB = randomUUID();
    // Esgota A.
    await registerRetry(T, recA, MAX);
    await registerRetry(T, recA, MAX);
    await registerRetry(T, recA, MAX);
    expect((await registerRetry(T, recA, MAX)).allowed).toBe(false);
    // B começa do zero.
    expect((await registerRetry(T, recB, MAX)).allowed).toBe(true);
  });

  it("requisições PARALELAS do mesmo registro param exatamente no teto", async () => {
    const rec = randomUUID();
    const PARALELAS = 12;
    const resultados = await Promise.all(
      Array.from({ length: PARALELAS }, () => registerRetry(T, rec, MAX).catch(() => ({ allowed: false }))),
    );
    const aceitos = resultados.filter((r) => r.allowed).length;
    expect(aceitos).toBe(MAX);

    const row = await withTenant(T, (tx) =>
      tx.aiUsageEvent.findUnique({
        where: { tenantId_kind_refId: { tenantId: T, kind: KIND, refId: rec } },
      }),
    );
    expect(row?.quantity).toBe(MAX);
  });

  it("teto 0 não deixa nenhum reprocessamento (o WHERE > 0 cobre o INSERT)", async () => {
    const rec = randomUUID();
    expect((await registerRetry(T, rec, 0)).allowed).toBe(false);
    const row = await withTenant(T, (tx) =>
      tx.aiUsageEvent.findUnique({
        where: { tenantId_kind_refId: { tenantId: T, kind: KIND, refId: rec } },
      }),
    );
    expect(row).toBeNull();
  });
});
