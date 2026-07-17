#!/usr/bin/env node
/**
 * Setup idempotente dos objetos Stripe do M3 (rode 1× por ambiente):
 *   - Produto "Zyma" + price recorrente R$ 249/médico/mês (lookup_key estável)
 *   - Cupom FUNDADOR: 50% por 3 meses (prometido na lista de espera)
 *   - Promotion Code "FUNDADOR" (o que o médico digita no checkout)
 *
 * Uso:  STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-setup.mjs
 * (ou deixe a env em apps/web/.env.local e rode da raiz — o script a lê.)
 *
 * Sem SDK de propósito: REST puro via fetch, zero dependência nova na raiz.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const PRICE_LOOKUP_KEY = "zyma-medico-mensal";
const SEAT_PRICE_CENTS = 24900; // R$ 249,00
const COUPON_ID = process.env.STRIPE_COUPON_FOUNDER || "FUNDADOR";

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

async function ensurePrice() {
  const existing = await stripe(
    "GET",
    `prices/search?query=${encodeURIComponent(`lookup_key:"${PRICE_LOOKUP_KEY}"`)}`,
  );
  if (existing.data.length > 0) {
    console.log(`✓ price já existe: ${existing.data[0].id}`);
    return existing.data[0].id;
  }
  const product = await stripe("POST", "products", {
    name: "Zyma — prontuário com IA",
    "metadata[app]": "zyma",
  });
  const price = await stripe("POST", "prices", {
    product: product.id,
    currency: "brl",
    unit_amount: String(SEAT_PRICE_CENTS),
    "recurring[interval]": "month",
    lookup_key: PRICE_LOOKUP_KEY,
    nickname: "R$ 249 por médico/mês",
  });
  console.log(`✓ produto ${product.id} + price ${price.id} criados`);
  return price.id;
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

const priceId = await ensurePrice();
await ensureCoupon();
console.log("\nEnvs para apps/web/.env.local:");
console.log(`  STRIPE_PRICE_ID="${priceId}"`);
console.log(`  STRIPE_COUPON_FOUNDER="${COUPON_ID}"`);
