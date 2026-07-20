#!/usr/bin/env node
/**
 * Setup idempotente dos objetos Stripe do Épico 2 (rode 1× por ambiente):
 *   - 3 produtos (Solo/Clínica/Pro) × prices BRL mensal e anual
 *   - Produtos "Profissional adicional" (Clínica e Pro), price licensed mensal
 *   - Cupom FUNDADOR: 50% por 3 meses + Promotion Code "FUNDADOR"
 *
 * Preços/lookup_keys vêm de packages/contracts/src/billing.ts (PLANS) — o
 * runtime resolve os prices PELO lookup_key, então NÃO existe mais env
 * STRIPE_PRICE_ID. Rode em test mode primeiro; depois em live.
 *
 * Uso:  STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-setup.mjs
 * (ou deixe a env em apps/web/.env.local e rode da raiz — o script a lê.)
 *
 * Sem SDK de propósito: REST puro via fetch, zero dependência nova na raiz.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const COUPON_ID = process.env.STRIPE_COUPON_FOUNDER || "FUNDADOR";

/**
 * Espelho de PLANS (contracts) — o script roda com Node puro, sem build de
 * TS, então os valores são duplicados AQUI DE PROPÓSITO e conferidos no
 * relatório final. Mudou o contrato? Atualize os dois.
 */
const PLANS = [
  {
    id: "SOLO",
    product: "zyma_solo",
    name: "Zyma Solo",
    monthlyCents: 14900,
    annualCents: 149000,
    lookupMonthly: "zyma_solo_monthly_brl",
    lookupAnnual: "zyma_solo_annual_brl",
    extra: null,
  },
  {
    id: "CLINICA",
    product: "zyma_clinica",
    name: "Zyma Clínica",
    monthlyCents: 44900,
    annualCents: 449000,
    lookupMonthly: "zyma_clinica_monthly_brl",
    lookupAnnual: "zyma_clinica_annual_brl",
    extra: {
      product: "zyma_extra_doctor_clinica",
      name: "Zyma Clínica — Profissional adicional",
      monthlyCents: 12900,
      lookupKey: "zyma_extra_doctor_clinica_brl",
    },
  },
  {
    id: "PRO",
    product: "zyma_pro",
    name: "Zyma Pro",
    monthlyCents: 89900,
    annualCents: 899000,
    lookupMonthly: "zyma_pro_monthly_brl",
    lookupAnnual: "zyma_pro_annual_brl",
    extra: {
      product: "zyma_extra_doctor_pro",
      name: "Zyma Pro — Profissional adicional",
      monthlyCents: 11900,
      lookupKey: "zyma_extra_doctor_pro_brl",
    },
  },
];

function loadKeyFromEnvLocal() {
  try {
    const raw = readFileSync(resolve(process.cwd(), "apps/web/.env.local"), "utf8");
    const line = raw.split(/\r?\n/).find((l) => l.startsWith("STRIPE_SECRET_KEY="));
    return line?.split("=").slice(1).join("=").replace(/^"|"$/g, "") || undefined;
  } catch {
    return undefined;
  }
}

const KEY = process.env.STRIPE_SECRET_KEY || loadKeyFromEnvLocal();
if (!KEY) {
  console.error("Defina STRIPE_SECRET_KEY (env ou apps/web/.env.local).");
  process.exit(1);
}

async function stripe(method, path, params) {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${KEY}`,
      ...(params ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    body: params ? new URLSearchParams(params) : undefined,
  });
  const json = await res.json();
  if (!res.ok) {
    const err = new Error(json.error?.message ?? `HTTP ${res.status} em ${path}`);
    err.code = json.error?.code;
    throw err;
  }
  return json;
}

/** Product por metadata.key estável (products/search). */
async function ensureProduct(key, name) {
  const found = await stripe(
    "GET",
    `products/search?query=${encodeURIComponent(`metadata["key"]:"${key}"`)}`,
  );
  if (found.data.length > 0) return found.data[0];
  const product = await stripe("POST", "products", {
    name,
    "metadata[app]": "zyma",
    "metadata[key]": key,
  });
  console.log(`✓ produto criado: ${key} (${product.id})`);
  return product;
}

/** Price recorrente por lookup_key estável (prices/search). */
async function ensurePrice({ productId, lookupKey, cents, interval, nickname }) {
  const found = await stripe(
    "GET",
    `prices/search?query=${encodeURIComponent(`lookup_key:"${lookupKey}"`)}`,
  );
  if (found.data.length > 0) return found.data[0];
  const price = await stripe("POST", "prices", {
    product: productId,
    currency: "brl",
    unit_amount: String(cents),
    "recurring[interval]": interval,
    lookup_key: lookupKey,
    nickname,
  });
  console.log(`✓ price criado: ${lookupKey} (${price.id})`);
  return price;
}

async function ensureCoupon() {
  try {
    const coupon = await stripe("GET", `coupons/${COUPON_ID}`);
    console.log(`✓ cupom já existe: ${coupon.id} (${coupon.percent_off}% × ${coupon.duration_in_months}m)`);
  } catch (e) {
    if (e.code !== "resource_missing") throw e;
    const coupon = await stripe("POST", "coupons", {
      id: COUPON_ID,
      percent_off: "50",
      duration: "repeating",
      duration_in_months: "3",
      name: "Fundador — 50% por 3 meses",
    });
    console.log(`✓ cupom criado: ${coupon.id}`);
  }

  const codes = await stripe("GET", `promotion_codes?code=${COUPON_ID}&limit=1`);
  if (codes.data.length > 0) {
    console.log(`✓ promotion code já existe: ${codes.data[0].code}`);
  } else {
    const code = await stripe("POST", "promotion_codes", {
      coupon: COUPON_ID,
      code: COUPON_ID,
    });
    console.log(`✓ promotion code criado: ${code.code}`);
  }
}

const rows = [];
for (const plan of PLANS) {
  const product = await ensureProduct(plan.product, plan.name);
  const monthly = await ensurePrice({
    productId: product.id,
    lookupKey: plan.lookupMonthly,
    cents: plan.monthlyCents,
    interval: "month",
    nickname: `${plan.name} — mensal`,
  });
  const annual = await ensurePrice({
    productId: product.id,
    lookupKey: plan.lookupAnnual,
    cents: plan.annualCents,
    interval: "year",
    nickname: `${plan.name} — anual (2 meses grátis)`,
  });
  rows.push([plan.lookupMonthly, monthly.id, `R$ ${(plan.monthlyCents / 100).toFixed(2)}/mês`]);
  rows.push([plan.lookupAnnual, annual.id, `R$ ${(plan.annualCents / 100).toFixed(2)}/ano`]);

  if (plan.extra) {
    const extraProduct = await ensureProduct(plan.extra.product, plan.extra.name);
    const extraPrice = await ensurePrice({
      productId: extraProduct.id,
      lookupKey: plan.extra.lookupKey,
      cents: plan.extra.monthlyCents,
      interval: "month",
      nickname: `${plan.extra.name} — mensal`,
    });
    rows.push([
      plan.extra.lookupKey,
      extraPrice.id,
      `R$ ${(plan.extra.monthlyCents / 100).toFixed(2)}/mês por médico extra`,
    ]);
  }
}

await ensureCoupon();

console.log("\nlookup_key                          price id                        preço");
console.log("─".repeat(96));
for (const [key, id, preco] of rows) {
  console.log(`${key.padEnd(36)}${id.padEnd(32)}${preco}`);
}
console.log(
  "\nPronto. O app resolve os prices por lookup_key em runtime — nenhuma env de price é necessária.",
);
console.log(`Cupom promocional: ${COUPON_ID} (50% por 3 meses, digitado no checkout).`);
