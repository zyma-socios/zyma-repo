/**
 * D9.2 — EVIDÊNCIA REAL de grandfathering contra o banco de dev.
 *
 * Prova, contra o Postgres de verdade (não mock), o critério de aceite do D9.2:
 * `resolvePriceRef` (o REAL, importado de `apps/web/lib/plan-pricing.ts`) acha
 * uma assinatura presa num Price ANTIGO por `stripePriceId` INDEPENDENTEMENTE de
 * `active` — enquanto `resolvePlanPrice` continua devolvendo só o Price ATIVO.
 *
 * ROTEIRO:
 *   (a) insere uma linha TEMP em PlanPricing (stripePriceId sintético) para
 *       SOLO/month com active:false — não viola o índice parcial UNIQUE, que é
 *       `WHERE active`;
 *   (b) chama o `resolvePriceRef` REAL e assere que devolve {SOLO, month}
 *       (grandfathering: resolve mesmo sendo inativa);
 *   (c) confirma que `resolvePlanPrice(SOLO, month)` continua devolvendo o Price
 *       ATIVO real (nunca o temp inativo);
 *   (d) APAGA a linha temp e confirma count=6, active=6, inactive=0 de volta.
 *
 * A linha TEMP é escrita/apagada com a conexão OWNER (`DIRECT_URL`) — o catálogo
 * é global (sem RLS) e a role de app não escreve nele por convenção. Os
 * resolvers leem via `@repo/db` (mesma role `zyma_app` / `DATABASE_URL` do
 * runtime), então o teste exercita o caminho REAL de leitura.
 *
 * Cleanup em `finally`: a linha temp é removida mesmo se uma asserção falhar —
 * o banco de dev volta a 6/6/0.
 *
 * NÃO roda migrate/db push, NÃO sobe dev server, NÃO commita nada.
 *
 * USO (a partir de apps/web — o `tsx` é dependência DESTE app, não da raiz;
 * `--env-file` carrega DATABASE_URL/DIRECT_URL ANTES do módulo do Prisma ser
 * avaliado no import):
 *   cd apps/web
 *   node --env-file=.env.local --import tsx scripts/verify-grandfather-pricing.ts
 */
import { PrismaClient } from "@repo/db";
import type { PlanId } from "@repo/contracts";
import { buildPlanPriceResolvers } from "../lib/plan-pricing";

const TEMP_PRICE_ID = "price_TEST_grandfather_solo_m";
const TEMP_LOOKUP_KEY = "zyma_TEST_grandfather_solo_m";
const TEMP_CENTS = 12345; // sintético e óbvio: nunca é o preço real do SOLO.

const DIRECT_URL = process.env.DIRECT_URL;
if (!DIRECT_URL) {
  console.error(
    "ABORT: DIRECT_URL ausente. Rode de apps/web com " +
      "`node --env-file=.env.local --import tsx scripts/verify-grandfather-pricing.ts`.",
  );
  process.exit(1);
}

/** Falha ruidosa: aborta o processo com contexto (cleanup roda no finally). */
function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(`ASSERT FALHOU: ${message}`);
}

async function main(): Promise<void> {
  // Owner: escreve/apaga a linha temp e conta o catálogo (sem RLS).
  const owner = new PrismaClient({ datasources: { db: { url: DIRECT_URL } } });

  console.log("[D9.2] Evidência de grandfathering contra o DB dev\n");

  try {
    // Limpeza defensiva: se um run anterior morreu antes do cleanup, remove.
    await owner.planPricing.deleteMany({ where: { stripePriceId: TEMP_PRICE_ID } });

    const before = await countCatalog(owner);
    console.log(
      `[baseline] count=${before.total} active=${before.active} inactive=${before.inactive}`,
    );
    assert(before.total === 6 && before.active === 6, "baseline esperado 6/6 ativas (rode o backfill D9.1)");

    // (a) insere a linha TEMP inativa (Price "antigo" grandfathered).
    await owner.planPricing.create({
      data: {
        plan: "SOLO",
        interval: "month",
        stripePriceId: TEMP_PRICE_ID,
        lookupKey: TEMP_LOOKUP_KEY,
        unitAmountCents: TEMP_CENTS,
        currency: "brl",
        active: false,
      },
    });
    console.log(`\n[a] inserida linha TEMP inativa: ${TEMP_PRICE_ID} (SOLO/month, active:false)`);

    const afterInsert = await countCatalog(owner);
    console.log(
      `    count=${afterInsert.total} active=${afterInsert.active} inactive=${afterInsert.inactive}`,
    );
    assert(
      afterInsert.total === 7 && afterInsert.active === 6 && afterInsert.inactive === 1,
      "após insert esperado 7 total / 6 ativas / 1 inativa (índice parcial não barra inativa)",
    );

    // Resolvers REAIS — construídos DEPOIS do insert, então a 1ª leitura (cache
    // frio) já enxerga a linha temp. Leem via @repo/db (role zyma_app).
    const { resolvePlanPrice, resolvePriceRef } = buildPlanPriceResolvers();

    // (b) grandfathering: resolvePriceRef acha o Price INATIVO por id.
    const ref = await resolvePriceRef(TEMP_PRICE_ID);
    console.log(`\n[b] resolvePriceRef("${TEMP_PRICE_ID}") = ${JSON.stringify(ref)}`);
    assert(ref !== null, "resolvePriceRef devolveu null para um Price que EXISTE (inativo) — grandfathering quebrado");
    assert(ref.planId === ("SOLO" as PlanId), `esperado planId SOLO, veio ${ref.planId}`);
    assert(ref.interval === "month", `esperado interval month, veio ${ref.interval}`);
    console.log("    OK: classificou o Price inativo como SOLO/month (independe de active).");

    // (c) resolvePlanPrice devolve o Price ATIVO real — nunca o temp inativo.
    const activeSolo = await resolvePlanPrice("SOLO", "month");
    const activeRow = await owner.planPricing.findFirst({
      where: { plan: "SOLO", interval: "month", active: true },
      select: { stripePriceId: true, lookupKey: true, unitAmountCents: true },
    });
    console.log(`\n[c] resolvePlanPrice("SOLO","month") = ${JSON.stringify(activeSolo)}`);
    console.log(`    linha ATIVA real no banco = ${JSON.stringify(activeRow)}`);
    assert(activeRow !== null, "não há linha SOLO/month active no banco");
    assert(
      activeSolo.stripePriceId === activeRow.stripePriceId,
      "resolvePlanPrice não devolveu o Price ATIVO real",
    );
    assert(
      activeSolo.stripePriceId !== TEMP_PRICE_ID,
      "resolvePlanPrice devolveu o Price TEMP inativo — vazou o grandfathered para cobrança!",
    );
    console.log("    OK: devolveu o Price ATIVO real, nunca o temp inativo.");
  } finally {
    // (d) cleanup incondicional + verificação de volta a 6/6/0.
    const deleted = await owner.planPricing.deleteMany({
      where: { stripePriceId: TEMP_PRICE_ID },
    });
    const after = await countCatalog(owner);
    console.log(`\n[d] linha TEMP removida (${deleted.count} linha).`);
    console.log(
      `    count=${after.total} active=${after.active} inactive=${after.inactive} ` +
        (after.total === 6 && after.active === 6 && after.inactive === 0
          ? "→ OK: catálogo de volta a 6/6/0."
          : "→ ATENÇÃO: catálogo NÃO voltou a 6/6/0, revise manualmente."),
    );
    await owner.$disconnect();
  }

  console.log("\n[D9.2] EVIDÊNCIA OK — grandfathering provado contra o DB dev.");
}

async function countCatalog(prisma: PrismaClient): Promise<{
  total: number;
  active: number;
  inactive: number;
}> {
  const [total, active, inactive] = await Promise.all([
    prisma.planPricing.count(),
    prisma.planPricing.count({ where: { active: true } }),
    prisma.planPricing.count({ where: { active: false } }),
  ]);
  return { total, active, inactive };
}

main().catch((err) => {
  console.error("\nABORT (erro/asserção):", err instanceof Error ? err.message : err);
  process.exit(1);
});
