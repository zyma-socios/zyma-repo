import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { forTenant, prisma, withTenant } from "../src/index";

/**
 * Épico 21 — as provas que o DoD exige, contra o BANCO DE VERDADE.
 *
 * Estão aqui e não em `apps/web` porque o que precisa ser provado é
 * comportamento de Postgres: o incremento condicionado ao teto sob
 * concorrência, e a revogação de escrita nas tabelas de entitlement. Mock não
 * prova nenhum dos dois — o primeiro depende de travamento de linha real, e o
 * segundo de GRANT.
 *
 * Roda só com RUN_DB_TESTS=1, mesmo padrão do rls.isolation.test.ts:
 *
 *   RUN_DB_TESTS=1 pnpm --filter @repo/db test
 */

const AI_KIND = "ai_consults";
const PERIOD = "2099-01"; // período fictício: não colide com uso real
const T = randomUUID();

/**
 * Cópia fiel do incremento condicionado de `apps/web/lib/ai-quota.ts`.
 * Duplicado de propósito: o teste prova a SEMÂNTICA SQL, e amarrar o pacote de
 * banco ao app inverteria a dependência.
 */
async function incrementUnderLimit(
  tenantId: string,
  period: string,
  limit: number | null,
): Promise<{ count: number }[]> {
  return withTenant(tenantId, async (tx) => {
    if (limit === null) {
      return tx.$queryRaw<{ count: number }[]>`
        INSERT INTO "UsageCounter" ("id", "tenantId", "kind", "period", "count")
        VALUES (gen_random_uuid()::text, ${tenantId}, ${AI_KIND}, ${period}, 1)
        ON CONFLICT ("tenantId", "kind", "period")
        DO UPDATE SET "count" = "UsageCounter"."count" + 1
        RETURNING "count"
      `;
    }
    // O `WHERE ${limit} > 0` cobre o ramo do INSERT: o `WHERE` do
    // `ON CONFLICT DO UPDATE` só vale quando há conflito, então sem ele um
    // teto de zero era furado na primeira consulta do mês.
    return tx.$queryRaw<{ count: number }[]>`
      INSERT INTO "UsageCounter" ("id", "tenantId", "kind", "period", "count")
      SELECT gen_random_uuid()::text, ${tenantId}, ${AI_KIND}, ${period}, 1
      WHERE ${limit} > 0
      ON CONFLICT ("tenantId", "kind", "period")
      DO UPDATE SET "count" = "UsageCounter"."count" + 1
      WHERE "UsageCounter"."count" < ${limit}
      RETURNING "count"
    `;
  });
}

describe.skipIf(!process.env.RUN_DB_TESTS)("Épico 21 — franquia e entitlements", () => {
  beforeAll(async () => {
    await prisma.organization.create({
      data: { id: T, name: "Clínica Quota", slug: `q-${T.slice(0, 8)}` },
    });
  });

  afterAll(async () => {
    await prisma.$executeRawUnsafe(`DELETE FROM "UsageCounter" WHERE "tenantId" = $1`, T);
    await prisma.$executeRawUnsafe(`DELETE FROM "AiUsageEvent" WHERE "tenantId" = $1`, T);
    await prisma.organization.deleteMany({ where: { id: T } });
    await prisma.$disconnect();
  });

  describe("Bloco 1.2 — concorrência não estoura o limite", () => {
    it("N requisições PARALELAS param exatamente no teto", async () => {
      const LIMIT = 5;
      const PARALELAS = 20;

      // O cenário que o gate antigo perdia: ler a quota e incrementar eram
      // duas transações. Vinte chamadas simultâneas liam `used = 4` e as
      // vinte incrementavam. Agora a condição está no UPDATE, com a linha
      // travada pelo Postgres.
      const resultados = await Promise.all(
        Array.from({ length: PARALELAS }, () =>
          incrementUnderLimit(T, PERIOD, LIMIT).catch(() => []),
        ),
      );

      const aceitos = resultados.filter((r) => r.length > 0).length;
      const recusados = resultados.filter((r) => r.length === 0).length;

      expect(aceitos).toBe(LIMIT);
      expect(recusados).toBe(PARALELAS - LIMIT);

      const row = await withTenant(T, (tx) =>
        tx.usageCounter.findUnique({
          where: { tenantId_kind_period: { tenantId: T, kind: AI_KIND, period: PERIOD } },
        }),
      );
      // O que realmente importa: o contador NUNCA passou do teto.
      expect(row?.count).toBe(LIMIT);
    });

    it("ilimitado não barra nada", async () => {
      const P = "2099-02";
      const r = await Promise.all(
        Array.from({ length: 10 }, () => incrementUnderLimit(T, P, null)),
      );
      expect(r.every((x) => x.length === 1)).toBe(true);
      const row = await withTenant(T, (tx) =>
        tx.usageCounter.findUnique({
          where: { tenantId_kind_period: { tenantId: T, kind: AI_KIND, period: P } },
        }),
      );
      expect(row?.count).toBe(10);
      await prisma.$executeRawUnsafe(
        `DELETE FROM "UsageCounter" WHERE "tenantId" = $1 AND "period" = $2`,
        T,
        P,
      );
    });

    it("teto zero recusa na primeira tentativa (fail-closed)", async () => {
      const P = "2099-03";
      const r = await incrementUnderLimit(T, P, 0);
      expect(r).toHaveLength(0);
      const row = await withTenant(T, (tx) =>
        tx.usageCounter.findUnique({
          where: { tenantId_kind_period: { tenantId: T, kind: AI_KIND, period: P } },
        }),
      );
      // Nem a linha foi criada: `WHERE count < 0` barra também o INSERT.
      expect(row).toBeNull();
    });
  });

  describe("Bloco 1.1 — idempotência do débito", () => {
    it("o mesmo rascunho só debita uma vez, por mais que o worker rode", async () => {
      const draftId = `draft-${randomUUID()}`;
      const criar = () =>
        withTenant(T, (tx) =>
          tx.aiUsageEvent.create({
            data: { tenantId: T, kind: AI_KIND, refId: draftId, quantity: 1, period: PERIOD },
          }),
        );

      await criar();
      // Reentrega do QStash: a segunda tentativa viola o unique.
      await expect(criar()).rejects.toThrow();

      const eventos = await withTenant(T, (tx) =>
        tx.aiUsageEvent.count({ where: { kind: AI_KIND, refId: draftId } }),
      );
      expect(eventos).toBe(1);
    });

    it("ai_imports: o mesmo registro importado só debita uma vez (worker at-least-once)", async () => {
      // Sprint 2: o débito da extração usa kind='ai_imports' e refId=
      // importedRecordId. QStash é at-least-once — a 2ª entrega do MESMO job viola
      // o unique (tenantId, kind, refId) e não debita de novo. Prova permanente
      // da idempotência que o gate de QA provou por sonda descartável (F-QA3).
      const importId = `import-${randomUUID()}`;
      const criar = () =>
        withTenant(T, (tx) =>
          tx.aiUsageEvent.create({
            data: { tenantId: T, kind: "ai_imports", refId: importId, quantity: 1, period: PERIOD },
          }),
        );

      await criar();
      await expect(criar()).rejects.toThrow();

      const eventos = await withTenant(T, (tx) =>
        tx.aiUsageEvent.count({ where: { kind: "ai_imports", refId: importId } }),
      );
      expect(eventos).toBe(1);
    });
  });

  describe("Bloco 2 — entitlement é fronteira de cobrança", () => {
    it("o seed do banco reproduz os limites conhecidos dos planos", async () => {
      const rows = await prisma.planEntitlement.findMany({ where: { plan: "SOLO" } });
      const byKey = new Map(rows.map((r) => [r.key, r.value]));
      expect(byKey.get("included_doctors")).toBe("1");
      expect(byKey.get("max_doctors")).toBe("1");
      expect(byKey.get("ai_consults_per_month")).toBe("50");
      // Solo não vende profissional adicional: null EXPLÍCITO, não ausência.
      expect(byKey.get("extra_doctor_cents")).toBe("null");
    });

    it("o papel do app NÃO consegue escrever entitlement", async () => {
      // A prova de que a trava é do BANCO, não do código: mesmo que uma server
      // action tentasse, o GRANT não permite. É o que impede um furo de IDOR
      // de virar upgrade grátis.
      //
      // Só vale quando o teste roda como zyma_app (DATABASE_URL do runtime).
      // Como owner, o INSERT passa — e aí o teste avisa em vez de mentir.
      const rows = await prisma.$queryRawUnsafe<{ current_user: string }[]>(
        `SELECT current_user`,
      );
      const role = rows[0]?.current_user;

      if (role !== "zyma_app") {
        console.warn(
          `[teste] conectado como "${role}", não como zyma_app: a revogação de ` +
            "escrita não pode ser provada por esta conexão. Rode com a DATABASE_URL " +
            "do runtime para valer.",
        );
        return;
      }

      await expect(
        prisma.$executeRawUnsafe(
          `INSERT INTO "PlanEntitlement" ("id","plan","key","value","updatedAt")
           VALUES (gen_random_uuid()::text,'SOLO','max_doctors','999',now())`,
        ),
      ).rejects.toThrow(/permission denied/i);

      await expect(
        prisma.$executeRawUnsafe(
          `UPDATE "PlanEntitlement" SET "value" = '999' WHERE "plan" = 'SOLO'`,
        ),
      ).rejects.toThrow(/permission denied/i);
    });

    it("a exceção por tenant é legível pelo dono e invisível para os outros", async () => {
      /*
       * A escrita da exceção é do futuro ADMIN, por caminho separado — e o
       * app nem consegue fazê-la (provado no teste acima). Para montar o
       * cenário, este teste precisa do papel OWNER, que é quem roda as
       * migrations. Daí a conexão própria por DIRECT_URL: usar o cliente
       * normal aqui daria "permission denied", que é justamente o
       * comportamento desejado em produção.
       */
      const ownerUrl = process.env.DIRECT_URL;
      if (!ownerUrl) {
        console.warn("[teste] sem DIRECT_URL: cenário de exceção não montado.");
        return;
      }
      const owner = new PrismaClient({ datasources: { db: { url: ownerUrl } } });
      const outro = randomUUID();

      try {
        await owner.organization.create({
          data: { id: outro, name: "Outra", slug: `o-${outro.slice(0, 8)}` },
        });
        await owner.$executeRawUnsafe(
          `INSERT INTO "TenantEntitlementOverride" ("id","tenantId","key","value","reason","createdAt","updatedAt")
           VALUES (gen_random_uuid()::text, $1, 'ai_consults_per_month', '500', 'teste', now(), now())`,
          T,
        );

        const doDono = await forTenant(T).tenantEntitlementOverride.findMany();
        expect(doDono).toHaveLength(1);
        expect(doDono[0]?.value).toBe("500");

        // RLS: a outra clínica não enxerga a exceção alheia.
        const doOutro = await forTenant(outro).tenantEntitlementOverride.findMany();
        expect(doOutro).toHaveLength(0);
      } finally {
        await owner.$executeRawUnsafe(
          `DELETE FROM "TenantEntitlementOverride" WHERE "tenantId" = $1`,
          T,
        );
        await owner.organization.deleteMany({ where: { id: outro } });
        await owner.$disconnect();
      }
    });
  });
});
