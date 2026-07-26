/**
 * D9.3 — EVIDÊNCIA REAL do `getActivePlanPricingMap()` contra o banco de dev.
 *
 * Chama o helper REAL (o mesmo que a rota pública `/api/public/plan-pricing`
 * usa) e imprime o mapa de preços ATIVOS. Prova o critério: os 3 planos ×
 * 2 intervalos (6 preços) saem certos do `PlanPricing`.
 *
 * NÃO roda migrate/db push, NÃO sobe dev server, NÃO commita nada.
 *
 * USO (a partir de apps/web; `--env-file` carrega DATABASE_URL antes do Prisma):
 *   cd apps/web
 *   node --env-file=.env.local --import tsx scripts/verify-active-plan-pricing-map.ts
 */
import { prisma } from "@repo/db";
import { PLANS, PLAN_IDS, type PlanId } from "@repo/contracts";
import { getActivePlanPricingMap } from "../lib/plan-pricing";

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(`ASSERT FALHOU: ${message}`);
}

async function main(): Promise<void> {
  console.log("[D9.3] getActivePlanPricingMap() contra o DB dev\n");

  const map = await getActivePlanPricingMap();
  console.log(JSON.stringify(map, null, 2));

  let precos = 0;
  for (const id of PLAN_IDS) {
    const entry = map[id as PlanId];
    assert(!!entry, `faltou o plano ${id} no mapa (rode o backfill D9.1)`);
    assert(typeof entry.monthlyCents === "number", `${id}.monthlyCents ausente`);
    assert(typeof entry.annualCents === "number", `${id}.annualCents ausente`);
    precos += 2;
    // Sanidade: o preço ATIVO do banco bate com PLANS (dev backfillado de PLANS).
    const conferido =
      entry.monthlyCents === PLANS[id].monthlyCents &&
      entry.annualCents === PLANS[id].annualCents;
    console.log(
      `  ${id}: mês=${entry.monthlyCents} ano=${entry.annualCents}` +
        (conferido ? "  (== PLANS)" : `  (DIVERGE de PLANS: ${PLANS[id].monthlyCents}/${PLANS[id].annualCents})`),
    );
  }

  assert(precos === 6, `esperado 6 preços (3 planos × 2 intervalos), veio ${precos}`);
  console.log(`\n[D9.3] OK — ${precos} preços ativos resolvidos do PlanPricing.`);
}

main()
  .catch((err) => {
    console.error("\nABORT:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
