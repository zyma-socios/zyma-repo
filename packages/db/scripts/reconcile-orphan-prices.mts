#!/usr/bin/env -S node --import tsx
/**
 * D9.5 / B1 — Reconciliação de Prices ÓRFÃOS (REPORT-ONLY).
 *
 * Órfão = Price ATIVO no Stripe, pertencente a um dos 3 PRODUCTS BASE (SOLO/
 * CLINICA/PRO), recorrente e em BRL, SEM linha correspondente em `PlanPricing`
 * (cruzando por `stripePriceId`, considerando linhas ATIVAS **e** INATIVAS). Com
 * o D9.2 o web classifica uma assinatura por `PlanPricing.stripePriceId`
 * (`resolvePriceRef`); um Price órfão numa assinatura classificaria como plano
 * `null`. Por isso importa reconciliar — mas a decisão do que fazer é HUMANA.
 *
 * FORA DE ESCOPO (excluídos por PRICE ID, não por product): os Prices de
 * "Profissional adicional" (`lookupKeys.extraDoctor` de CLINICA/PRO). Eles nunca
 * estão em `PlanPricing` (o schema só modela a mensalidade base por [plano,
 * intervalo]) — excluí-los pelo id evita falso-positivo mesmo que compartilhem
 * Product com um plano base.
 *
 * COMO ACHA OS 3 PRODUCTS BASE: resolve o Product de cada lookup_key ESTÁVEL de
 * `PLANS[plan].lookupKeys.monthly/annual` (mesma chamada do adapter e do Admin:
 * `prices.list({lookup_keys})` → product), e junta o conjunto DISTINTO. Não usa
 * uma lista de products hardcoded — deriva do contrato real.
 *
 * MODO: REPORT-ONLY. NÃO cria/edita/arquiva Price no Stripe, NÃO escreve no banco.
 * Se achar órfãos, LISTA e RECOMENDA (assinatura usa → inserir linha `PlanPricing`
 * INATIVA p/ preservar grandfathering; ninguém usa → arquivar no Stripe). A ação
 * fica para o operador humano.
 *
 * CHECAGEM DE USO (assinatura usando o órfão): 1 chamada Stripe por órfão
 * (`subscriptions.list({price, status:all, limit:1})`). Barata p/ o punhado de
 * órfãos esperado; se falhar, o relatório sai mesmo assim marcando "uso: ?".
 *
 * Env (padrão do backfill): STRIPE_SECRET_KEY (sk_test_) + DIRECT_URL, de
 * apps/web/.env.local. Uso (a partir da raiz do monorepo):
 *   cd packages/db
 *   node --env-file=../../apps/web/.env.local --import tsx scripts/reconcile-orphan-prices.mts
 *
 * (Fica em `packages/db/scripts/` — não em `apps/admin/scripts/` — porque cruza
 * com o BANCO via PrismaClient/`@repo/db`, e o guard `check-admin-access.mjs`
 * proíbe `@repo/db` no Admin. É o mesmo lar do `backfill-plan-pricing.mts`, que
 * já faz Stripe REST + Prisma owner.)
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { PLAN_IDS, PLANS, type BillingInterval } from "@repo/contracts";

/* ─────────────────────────────── Stripe key ─────────────────────────────── */

function loadKeyFromEnvLocal(): string | undefined {
  try {
    const raw = readFileSync(resolve(process.cwd(), "apps/web/.env.local"), "utf8");
    const line = raw.split(/\r?\n/).find((l) => l.startsWith("STRIPE_SECRET_KEY="));
    if (!line) return undefined;
    const value = line.slice("STRIPE_SECRET_KEY=".length).trim();
    const quoted = value.match(/^"([^"]*)"/) ?? value.match(/^'([^']*)'/);
    if (quoted) return quoted[1] || undefined;
    return value.split(/[\s#]/)[0] || undefined;
  } catch {
    return undefined;
  }
}

const STRIPE_KEY = process.env.STRIPE_SECRET_KEY || loadKeyFromEnvLocal();
if (!STRIPE_KEY) {
  console.error("ABORT: defina STRIPE_SECRET_KEY (env-file ou apps/web/.env.local).");
  process.exit(1);
}
if (!/^sk_(test|live)_[A-Za-z0-9]+$/.test(STRIPE_KEY)) {
  console.error(
    `ABORT: STRIPE_SECRET_KEY com formato inesperado (${STRIPE_KEY.length} chars). ` +
      "Confira aspas/espaço/comentário na linha de apps/web/.env.local.",
  );
  process.exit(1);
}
const STRIPE_MODE = STRIPE_KEY.startsWith("sk_live_") ? "live" : "test";
// Report-only: ler o catálogo do Stripe é inócuo mesmo em live (não muta nada).
// Diferente do backfill (que ESCREVE e por isso trava live atrás de ALLOW_LIVE),
// aqui basta um aviso visível de que o alvo é a conta de produção.
if (STRIPE_MODE === "live") {
  console.warn("[B1] AVISO: STRIPE_SECRET_KEY é sk_live_ — reconciliando contra a conta LIVE (só leitura).\n");
}

const DIRECT_URL = process.env.DIRECT_URL;
if (!DIRECT_URL) {
  console.error("ABORT: DIRECT_URL ausente — necessário para ler PlanPricing.");
  process.exit(1);
}

/* ─────────────────────────────── Stripe REST ────────────────────────────── */

interface StripePrice {
  id: string;
  unit_amount: number | null;
  currency: string;
  active: boolean;
  lookup_key: string | null;
  recurring: { interval: string } | null;
  product: string;
}

interface StripeList<T> {
  data: T[];
  has_more: boolean;
}

async function stripeGet<T>(path: string): Promise<StripeList<T>> {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    headers: { Authorization: `Bearer ${STRIPE_KEY}` },
  });
  const json = (await res.json()) as {
    error?: { message?: string };
    data?: T[];
    has_more?: boolean;
  };
  if (!res.ok) {
    throw new Error(json.error?.message ?? `HTTP ${res.status} em ${path}`);
  }
  return { data: json.data ?? [], has_more: json.has_more ?? false };
}

/** Price ATIVO por lookup_key (mesma semântica do adapter/Admin). */
async function findActivePriceByLookupKey(lookupKey: string): Promise<StripePrice | null> {
  const params = new URLSearchParams({ "lookup_keys[0]": lookupKey, active: "true", limit: "1" });
  const { data } = await stripeGet<StripePrice>(`prices?${params.toString()}`);
  return data[0] ?? null;
}

/** Todos os Prices ATIVOS de um product (pagina até esgotar). */
async function listActivePricesForProduct(productId: string): Promise<StripePrice[]> {
  const out: StripePrice[] = [];
  let startingAfter: string | undefined;
  do {
    const params = new URLSearchParams({ product: productId, active: "true", limit: "100" });
    if (startingAfter) params.set("starting_after", startingAfter);
    const { data, has_more } = await stripeGet<StripePrice>(`prices?${params.toString()}`);
    out.push(...data);
    startingAfter = has_more && data.length > 0 ? data[data.length - 1]!.id : undefined;
  } while (startingAfter);
  return out;
}

/** Há alguma assinatura (qualquer status) com este Price? 1 chamada, best-effort. */
async function priceHasSubscription(priceId: string): Promise<boolean | null> {
  try {
    const params = new URLSearchParams({ price: priceId, status: "all", limit: "1" });
    const { data } = await stripeGet<{ id: string }>(`subscriptions?${params.toString()}`);
    return data.length > 0;
  } catch {
    return null; // uso desconhecido — não derruba o relatório
  }
}

/* ───────────────────────────────── Main ─────────────────────────────────── */

async function main(): Promise<void> {
  console.log(`[B1] Reconciliação de Prices órfãos — Stripe mode: ${STRIPE_MODE} (REPORT-ONLY)\n`);

  // 1) Products BASE: resolve o product de cada lookup_key estável (month/year).
  const baseProductIds = new Set<string>();
  const baseKeyMisses: string[] = [];
  for (const plan of PLAN_IDS) {
    for (const interval of ["month", "year"] as BillingInterval[]) {
      const key = interval === "year" ? PLANS[plan].lookupKeys.annual : PLANS[plan].lookupKeys.monthly;
      const price = await findActivePriceByLookupKey(key);
      if (!price) {
        baseKeyMisses.push(`  [${plan}/${interval}] sem Price ativo p/ lookup_key "${key}"`);
        continue;
      }
      baseProductIds.add(price.product);
    }
  }

  if (baseKeyMisses.length > 0) {
    console.error(
      "ABORT: não consegui resolver todos os 6 lookup_keys base no Stripe — sem os products base " +
        "não dá para separar órfão de esperado. Rode scripts/stripe-setup.mjs nesta conta.\n" +
        baseKeyMisses.join("\n"),
    );
    process.exit(1);
  }

  // 2) Prices de "Profissional adicional" (fora de escopo) — excluídos por ID.
  const extraDoctorPriceIds = new Set<string>();
  for (const plan of PLAN_IDS) {
    const key = PLANS[plan].lookupKeys.extraDoctor;
    if (!key) continue;
    const price = await findActivePriceByLookupKey(key);
    if (price) extraDoctorPriceIds.add(price.id);
  }

  console.log(`[B1] Products base descobertos: ${[...baseProductIds].join(", ")}`);
  console.log(
    `[B1] Prices de médico extra excluídos por id: ${
      extraDoctorPriceIds.size ? [...extraDoctorPriceIds].join(", ") : "(nenhum resolvido)"
    }\n`,
  );

  // 3) Todos os Prices ATIVOS recorrentes BRL desses products.
  const candidatePrices: StripePrice[] = [];
  for (const productId of baseProductIds) {
    const prices = await listActivePricesForProduct(productId);
    for (const p of prices) {
      if (p.recurring && p.currency?.toLowerCase() === "brl") candidatePrices.push(p);
    }
  }

  // 4) Cruza com PlanPricing (TODAS as linhas — ativas e inativas).
  const prisma = new PrismaClient({ datasources: { db: { url: DIRECT_URL } } });
  try {
    const rows = await prisma.planPricing.findMany({ select: { stripePriceId: true, active: true } });
    const knownPriceIds = new Set(rows.map((r) => r.stripePriceId));

    console.log(
      `[B1] PlanPricing: ${rows.length} linha(s) (${rows.filter((r) => r.active).length} ativas, ` +
        `${rows.filter((r) => !r.active).length} inativas).`,
    );
    console.log(
      `[B1] Candidatos (Prices ativos recorrentes BRL dos products base): ${candidatePrices.length}.\n`,
    );

    const orphans = candidatePrices.filter(
      (p) => !knownPriceIds.has(p.id) && !extraDoctorPriceIds.has(p.id),
    );

    if (orphans.length === 0) {
      console.log("[B1] ✅ Nenhum Price órfão. Todo Price base ativo no Stripe tem linha em PlanPricing.");
      console.log("[B1] B1 pode ser marcado como RESOLVIDO (sem ação de mutação necessária).");
      return;
    }

    // 5) Relatório dos órfãos (+ uso por assinatura, best-effort) e recomendação.
    console.log(`[B1] ⚠️ ${orphans.length} Price(s) ÓRFÃO(S) encontrado(s) — DECISÃO HUMANA:\n`);
    for (const p of orphans) {
      const inUse = await priceHasSubscription(p.id);
      const useLabel = inUse === null ? "?" : inUse ? "SIM" : "não";
      console.log(`  • priceId       : ${p.id}`);
      console.log(`    lookup_key    : ${p.lookup_key ?? "(sem lookup_key)"}`);
      console.log(`    unit_amount   : ${p.unit_amount} ${p.currency}`);
      console.log(`    product       : ${p.product}`);
      console.log(`    recurring     : ${p.recurring?.interval ?? "?"}`);
      console.log(`    assinatura usa: ${useLabel}`);
      console.log(
        `    recomendação  : ${
          inUse === false
            ? "ninguém usa → ARQUIVAR no Stripe (active:false)."
            : "assinatura usa (ou uso ?) → INSERIR linha PlanPricing INATIVA (active:false) " +
              "preservando grandfathering; NÃO arquivar enquanto houver assinatura."
        }`,
      );
      console.log("");
    }
    console.log(
      "[B1] PARE — este script NÃO mutou nada. Devolva esta lista ao orquestrador para decisão.\n" +
        "     (arquivar Price / inserir linha inativa são passos humanos, um a um.)",
    );
    process.exitCode = 2; // sinaliza "achou órfão" sem parecer erro fatal de execução
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("\nABORT (erro não tratado — nada foi mutado):", err);
  process.exit(1);
});
