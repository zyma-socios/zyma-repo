#!/usr/bin/env -S node --import tsx
/**
 * D9.1 — Backfill idempotente de `PlanPricing` (6 linhas: SOLO/CLINICA/PRO ×
 * month/year) a partir dos Prices ESTÁVEIS que já existem no Stripe (test mode).
 *
 * Contexto: `PlanPricing` nasceu vazio (Admin Sprint 6). Antes de o D9.2 mudar a
 * fonte de preço do runtime de `PLANS` (constante) para o banco, o catálogo
 * precisa refletir a realidade que HOJE cobra: os Prices resolvidos pelo
 * lookup_key estável de `PLANS` (os que `scripts/stripe-setup.mjs` criou).
 *
 * Semântica de busca IDÊNTICA à do adapter (`StripePaymentAdapter.resolvePriceId`):
 *   stripe.prices.list({ lookup_keys: [key], active: true, limit: 1 })
 * via REST puro (fetch, sem SDK): GET prices?lookup_keys[0]=<key>&active=true&limit=1
 *
 * TRAVA ANTI-DRIFT (fail-closed, tripla): para CADA (plano, intervalo), o valor a
 * gravar tem de bater simultaneamente com:
 *   1. `price.unit_amount` do Stripe;
 *   2. `PLANS[plano][intervalo === "year" ? "annualCents" : "monthlyCents"]`
 *      — importado do CONTRATO REAL (`@repo/contracts`), não de uma cópia à mão;
 *   3. a moeda "brl" e o `recurring.interval` esperado.
 * Todas as buscas + asserções rodam ANTES de qualquer escrita. Se QUALQUER linha
 * divergir (ou faltar Price no Stripe), o script ABORTA sem gravar NADA e imprime
 * exatamente o que divergiu (plano, intervalo, os três valores). Não inventa
 * valor "no meio" — drift entre banco/Stripe/código é decisão humana.
 *
 * Escrita: uma única `prisma.$transaction` de 6 `upsert` por `stripePriceId`
 * (@unique), sempre `active:true`, usando a conexão OWNER (`DIRECT_URL`) — o
 * catálogo é global (sem RLS), a role `zyma_app` não escreve aqui.
 *
 * Idempotente: rodar 2× re-resolve os MESMOS 6 Prices estáveis e faz upsert pela
 * mesma `stripePriceId`, sem duplicar nem criar uma 2ª linha ativa por
 * [plan, interval] — logo sem violar o índice UNIQUE parcial
 * (`PlanPricing_plan_interval_active_key ... WHERE active`).
 *
 * NÃO roda `prisma migrate`/`db push`, NÃO sobe dev server, NÃO commita.
 *
 * Uso (a partir de packages/db — o `tsx` e dependencia DESTE pacote, nao da raiz):
 *   cd packages/db
 *   node --env-file=../../apps/web/.env.local --import tsx scripts/backfill-plan-pricing.mts
 *
 * (`.mts` + tsx em vez de `.mjs` DE PROPÓSITO: a trava anti-drift exige comparar
 * com o `PLANS` REAL de `@repo/contracts`, um pacote TS sem build/dist que um
 * `.mjs` rodado com `node` puro não consegue importar. Comparar com o símbolo do
 * contrato é mais forte que espelhar os números à mão — que era o mal menor do
 * `scripts/stripe-setup.mjs`, aqui evitável.)
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { PLANS, PLAN_IDS, type BillingInterval, type PlanId } from "@repo/contracts";

/* ─────────────────────────────── Stripe key ─────────────────────────────── */

/**
 * Mesmo tratamento de `scripts/stripe-setup.mjs`: env primeiro, senão lê de
 * apps/web/.env.local respeitando aspas e comentário na mesma linha (um split
 * ingênuo arrasta o "# ..." para dentro da key e o Stripe devolve um "Invalid
 * API Key" ilegível).
 */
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
// Este backfill é dev-scoped (D9.1). Escrever contra live exige intenção
// explícita — cobrar/exibir o preço errado por engano de ambiente é grave.
if (STRIPE_MODE === "live" && process.env.ALLOW_LIVE !== "true") {
  console.error(
    "ABORT: STRIPE_SECRET_KEY é sk_live_. Este backfill é dev (sk_test_). " +
      "Para rodar contra live conscientemente, exporte ALLOW_LIVE=true.",
  );
  process.exit(1);
}

const DIRECT_URL = process.env.DIRECT_URL;
if (!DIRECT_URL) {
  console.error("ABORT: DIRECT_URL ausente — necessário para escrever como owner (sem RLS).");
  process.exit(1);
}

/* ─────────────────────────────── Stripe REST ────────────────────────────── */

interface StripePrice {
  id: string;
  unit_amount: number | null;
  currency: string;
  active: boolean;
  recurring: { interval: string } | null;
}

async function stripeGet(path: string): Promise<{ data: StripePrice[] }> {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    headers: { Authorization: `Bearer ${STRIPE_KEY}` },
  });
  const json = (await res.json()) as { error?: { message?: string; code?: string }; data?: StripePrice[] };
  if (!res.ok) {
    throw new Error(json.error?.message ?? `HTTP ${res.status} em ${path}`);
  }
  return { data: json.data ?? [] };
}

/** Mesma semântica do adapter: lookup_key + active:true + limit:1. */
async function findActivePriceByLookupKey(lookupKey: string): Promise<StripePrice | null> {
  const params = new URLSearchParams({
    "lookup_keys[0]": lookupKey,
    active: "true",
    limit: "1",
  });
  const { data } = await stripeGet(`prices?${params.toString()}`);
  return data[0] ?? null;
}

/* ───────────────────────── Alvos (6) a partir de PLANS ───────────────────── */

interface Target {
  plan: PlanId; // valor idêntico ao enum Plan do Prisma (SOLO|CLINICA|PRO)
  interval: BillingInterval; // "month" | "year"
  lookupKey: string;
  expectedCents: number; // do CONTRATO real (@repo/contracts)
}

const INTERVALS: BillingInterval[] = ["month", "year"];

const targets: Target[] = PLAN_IDS.flatMap((plan) =>
  INTERVALS.map((interval) => ({
    plan,
    interval,
    lookupKey: interval === "year" ? PLANS[plan].lookupKeys.annual : PLANS[plan].lookupKeys.monthly,
    expectedCents: interval === "year" ? PLANS[plan].annualCents : PLANS[plan].monthlyCents,
  })),
);

/* ───────────────────────────────── Main ─────────────────────────────────── */

interface ResolvedRow {
  plan: PlanId;
  interval: BillingInterval;
  stripePriceId: string;
  lookupKey: string;
  unitAmountCents: number;
  currency: string;
}

async function main(): Promise<void> {
  console.log(`[D9.1] Backfill PlanPricing — Stripe mode: ${STRIPE_MODE}`);
  console.log(`[D9.1] 6 alvos: SOLO/CLINICA/PRO × month/year\n`);

  // 1) Buscar + validar TUDO antes de escrever (fail-closed).
  const resolved: ResolvedRow[] = [];
  const drifts: string[] = [];

  for (const t of targets) {
    let price: StripePrice | null;
    try {
      price = await findActivePriceByLookupKey(t.lookupKey);
    } catch (err) {
      drifts.push(
        `  [${t.plan} / ${t.interval}] ERRO de rede/Stripe ao buscar "${t.lookupKey}": ${(err as Error).message}`,
      );
      continue;
    }

    if (!price) {
      drifts.push(
        `  [${t.plan} / ${t.interval}] Price ATIVO não existe no Stripe para lookup_key "${t.lookupKey}". ` +
          `Rode scripts/stripe-setup.mjs nesta conta.`,
      );
      continue;
    }

    const stripeCents = price.unit_amount;
    const stripeCurrency = price.currency?.toLowerCase();
    const stripeInterval = price.recurring?.interval;

    // Trava tripla — qualquer discordância = drift, aborta sem inventar valor.
    const problems: string[] = [];
    if (stripeCents !== t.expectedCents) {
      problems.push(
        `unit_amount(Stripe)=${stripeCents} ≠ PLANS.${t.plan}.${
          t.interval === "year" ? "annualCents" : "monthlyCents"
        }=${t.expectedCents}`,
      );
    }
    if (stripeCurrency !== "brl") {
      problems.push(`currency(Stripe)=${stripeCurrency} ≠ "brl"`);
    }
    if (stripeInterval !== t.interval) {
      problems.push(`recurring.interval(Stripe)=${stripeInterval} ≠ "${t.interval}"`);
    }

    if (problems.length > 0) {
      drifts.push(
        `  [${t.plan} / ${t.interval}] lookup_key="${t.lookupKey}" priceId=${price.id}: ` +
          problems.join("; "),
      );
      continue;
    }

    resolved.push({
      plan: t.plan,
      interval: t.interval,
      stripePriceId: price.id,
      lookupKey: t.lookupKey,
      unitAmountCents: t.expectedCents, // == stripeCents (asserido acima)
      currency: stripeCurrency,
    });
  }

  if (drifts.length > 0 || resolved.length !== targets.length) {
    console.error("ABORT: trava anti-drift reprovou — NADA foi escrito. Divergências:\n");
    console.error(drifts.join("\n"));
    console.error(
      `\nResolvidas sem drift: ${resolved.length}/${targets.length}. ` +
        "Corrija o Stripe (ou o contrato) e rode de novo.",
    );
    process.exit(1);
  }

  console.log("[D9.1] Trava anti-drift PASSOU nas 6 linhas (Stripe == contrato == moeda/intervalo).");
  for (const r of resolved) {
    console.log(
      `  ✓ ${r.plan.padEnd(8)} ${r.interval.padEnd(5)} ${r.stripePriceId.padEnd(30)} ` +
        `${r.lookupKey.padEnd(28)} ${r.unitAmountCents} ${r.currency}`,
    );
  }

  // 2) Escrita atômica como owner.
  const prisma = new PrismaClient({ datasources: { db: { url: DIRECT_URL } } });
  try {
    await prisma.$transaction(
      resolved.map((r) =>
        prisma.planPricing.upsert({
          where: { stripePriceId: r.stripePriceId },
          create: {
            plan: r.plan,
            interval: r.interval,
            stripePriceId: r.stripePriceId,
            lookupKey: r.lookupKey,
            unitAmountCents: r.unitAmountCents,
            currency: r.currency,
            active: true,
          },
          update: {
            plan: r.plan,
            interval: r.interval,
            lookupKey: r.lookupKey,
            unitAmountCents: r.unitAmountCents,
            currency: r.currency,
            active: true,
          },
        }),
      ),
    );
    console.log("\n[D9.1] Transação OK — 6 upserts gravados (active:true).");

    // 3) Ler DE VOLTA do banco (evidência crua).
    const back = await prisma.planPricing.findMany({
      select: {
        plan: true,
        interval: true,
        stripePriceId: true,
        lookupKey: true,
        unitAmountCents: true,
        currency: true,
        active: true,
      },
      orderBy: [{ plan: "asc" }, { interval: "asc" }],
    });

    console.log("\n[D9.1] SELECT de PlanPricing (lido de volta):");
    console.log(
      "plan     interval stripePriceId                  lookupKey                    cents   cur active",
    );
    console.log("─".repeat(104));
    for (const row of back) {
      console.log(
        `${row.plan.padEnd(8)} ${row.interval.padEnd(8)} ${row.stripePriceId.padEnd(30)} ` +
          `${row.lookupKey.padEnd(28)} ${String(row.unitAmountCents).padEnd(7)} ${row.currency.padEnd(3)} ${row.active}`,
      );
    }

    const total = await prisma.planPricing.count();
    const activeCount = await prisma.planPricing.count({ where: { active: true } });
    const inactiveCount = await prisma.planPricing.count({ where: { active: false } });
    console.log(`\n[D9.1] count(*)=${total}  active=${activeCount}  inactive=${inactiveCount}`);
    console.log(
      total === 6 && activeCount === 6 && inactiveCount === 0
        ? "[D9.1] OK: 6 linhas, 6 ativas, 0 inativas."
        : "[D9.1] ATENÇÃO: contagem fora do esperado (6/6/0) — revise manualmente.",
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("\nABORT (erro não tratado — nada garantido escrito):", err);
  process.exit(1);
});
