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
 * Teto de resgates do cupom FUNDADOR (B42). O programa de fundador é para um
 * conjunto LIMITADO de clientes; sem teto, o cupom é resgatável em replay
 * (reassinatura do mesmo cliente, ou uma clínica por dono). É parâmetro de
 * NEGÓCIO — ajuste por ambiente. `first_time_transaction` (abaixo) fecha o
 * replay do mesmo cliente; este teto limita o dano total.
 */
const COUPON_MAX_REDEMPTIONS = process.env.STRIPE_COUPON_FOUNDER_MAX || "50";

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

/**
 * Lê a key do .env.local. Cuidado com comentário na MESMA linha (o
 * .env.example vem assim): `KEY="sk_test_..."   # sk_test_... / sk_live_...`.
 * O dotenv do Next trata isso; um split ingênuo não, e o comentário viajava
 * junto na key, produzindo um "Invalid API Key" ilegível.
 */
function loadKeyFromEnvLocal() {
  try {
    const raw = readFileSync(resolve(process.cwd(), "apps/web/.env.local"), "utf8");
    const line = raw.split(/\r?\n/).find((l) => l.startsWith("STRIPE_SECRET_KEY="));
    if (!line) return undefined;
    const value = line.slice("STRIPE_SECRET_KEY=".length).trim();
    // Valor entre aspas: só o miolo importa; o resto da linha é comentário.
    const quoted = value.match(/^"([^"]*)"/) ?? value.match(/^'([^']*)'/);
    if (quoted) return quoted[1] || undefined;
    // Sem aspas: vale até o primeiro espaço ou #.
    return value.split(/[\s#]/)[0] || undefined;
  } catch {
    return undefined;
  }
}

const KEY = process.env.STRIPE_SECRET_KEY || loadKeyFromEnvLocal();
if (!KEY) {
  console.error("Defina STRIPE_SECRET_KEY (env ou apps/web/.env.local).");
  process.exit(1);
}
// Falha local e legível em vez de um "Invalid API Key" com 140 asteriscos.
if (!/^sk_(test|live)_[A-Za-z0-9]+$/.test(KEY)) {
  console.error(
    `STRIPE_SECRET_KEY com formato inesperado (${KEY.length} caracteres).\n` +
      "Confira a linha em apps/web/.env.local: aspas sobrando, espaço ou\n" +
      "comentário no fim da linha entram na key e o Stripe rejeita.",
  );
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

/**
 * Configuração do Customer Portal (Épico 21b, 3.1) — idempotente.
 *
 * Por que isto virou código: a restrição estava só no Dashboard, e
 * configuração em painel é frágil. Daqui a alguns meses alguém religa a troca
 * de plano sem saber por que estava desligada, e a reconciliação de assentos
 * volta a ser furada EM SILÊNCIO — que é o pior tipo de regressão, porque não
 * quebra nada visivelmente.
 *
 * O que fica desligado e por quê:
 * - `subscription_update`: trocar plano é decisão de EQUIPE, não de cobrança.
 *   O portal do Stripe não tem como perguntar quem continua atendendo.
 * - `subscription_cancel`: cancelar tem consequência dentro do produto (o
 *   gate fecha o app, e o médico precisa entender o que acontece com o
 *   prontuário). Essa conversa é na UI da Zyma.
 * - e-mail em `customer_update`: alterá-lo no portal muda o cliente no Stripe
 *   e NÃO a conta na Zyma — divergência silenciosa entre os dois sistemas.
 *
 * Não existe endpoint de busca para configuração de portal (só listagem),
 * então a identificação é por `metadata.key`, mesmo padrão estável dos
 * produtos.
 */
const PORTAL_CONFIG_KEY = "zyma_portal_v1";

async function ensurePortalConfiguration() {
  const features = {
    "features[payment_method_update][enabled]": "true",
    "features[invoice_history][enabled]": "true",
    // As duas travas do épico: troca de plano e cancelamento saem do portal.
    "features[subscription_update][enabled]": "false",
    "features[subscription_cancel][enabled]": "false",
    // Endereço e CNPJ sim; e-mail não.
    "features[customer_update][enabled]": "true",
    "features[customer_update][allowed_updates][0]": "address",
    "features[customer_update][allowed_updates][1]": "tax_id",
    "business_profile[headline]": "Zyma — assinatura da sua clínica",
  };

  const list = await stripe("GET", "billing_portal/configurations?limit=100");
  const existing = list.data.find((c) => c.metadata?.key === PORTAL_CONFIG_KEY);

  if (existing) {
    // Idempotente de verdade: reaplica os flags em vez de só encontrar. Se
    // alguém religou a troca de plano no painel, rodar o script desfaz.
    const updated = await stripe(
      "POST",
      `billing_portal/configurations/${existing.id}`,
      features,
    );
    console.log(`✓ configuração do portal atualizada: ${updated.id}`);
    return updated.id;
  }

  const created = await stripe("POST", "billing_portal/configurations", {
    ...features,
    "metadata[app]": "zyma",
    "metadata[key]": PORTAL_CONFIG_KEY,
  });
  console.log(`✓ configuração do portal criada: ${created.id}`);
  return created.id;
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
    // B42: `max_redemptions` é IMUTÁVEL depois de criado. Se o cupom nasceu sem
    // teto (o caso antes deste fix), o Stripe não deixa acrescentar — a correção
    // é recriar. Avisa em vez de fingir que está resolvido.
    if (coupon.max_redemptions == null) {
      console.warn(
        `⚠ cupom ${COUPON_ID} SEM max_redemptions (B42): resgatável em replay. ` +
          `Não dá para editar depois de criado — apague e recrie: ` +
          `stripe coupons delete ${COUPON_ID} && rode este script de novo.`,
      );
    }
  } catch (e) {
    if (e.code !== "resource_missing") throw e;
    const coupon = await stripe("POST", "coupons", {
      id: COUPON_ID,
      percent_off: "50",
      duration: "repeating",
      duration_in_months: "3",
      name: "Fundador — 50% por 3 meses",
      // B42: teto total de resgates. Sem isto o cupom é ilimitado.
      max_redemptions: COUPON_MAX_REDEMPTIONS,
    });
    console.log(`✓ cupom criado: ${coupon.id} (teto ${COUPON_MAX_REDEMPTIONS} resgates)`);
  }

  const codes = await stripe("GET", `promotion_codes?code=${COUPON_ID}&limit=1`);
  if (codes.data.length > 0) {
    const pc = codes.data[0];
    console.log(`✓ promotion code já existe: ${pc.code}`);
    // B42: idem — `restrictions` e `max_redemptions` do promotion code também
    // são imutáveis. Sem `first_time_transaction`, um cliente que já pagou
    // (reassinatura) resgata o FUNDADOR de novo.
    if (!pc.restrictions?.first_time_transaction || pc.max_redemptions == null) {
      console.warn(
        `⚠ promotion code ${pc.code} SEM first_time_transaction/max_redemptions (B42): ` +
          `resgatável em replay. Apague e recrie: ` +
          `stripe promotion_codes update ${pc.id} --active=false, depois rode este script.`,
      );
    }
  } else {
    // O Stripe tornou o vínculo polimórfico (changelog 2025-09-30): o antigo
    // `coupon` no topo virou `promotion[type]=coupon` + `promotion[coupon]`.
    // Tenta o formato novo e cai no antigo se a conta estiver numa versão
    // anterior da API — o erro nesse caso é parameter_unknown nos dois lados.
    // B42: as restrições que fecham o replay, aplicadas na CRIAÇÃO (imutáveis
    // depois). `first_time_transaction` barra quem já pagou de resgatar de novo
    // (reassinatura); `max_redemptions` limita o total.
    const restricoes = {
      "restrictions[first_time_transaction]": "true",
      max_redemptions: COUPON_MAX_REDEMPTIONS,
    };
    let code;
    try {
      code = await stripe("POST", "promotion_codes", {
        "promotion[type]": "coupon",
        "promotion[coupon]": COUPON_ID,
        code: COUPON_ID,
        ...restricoes,
      });
    } catch (e) {
      if (e.code !== "parameter_unknown") throw e;
      code = await stripe("POST", "promotion_codes", {
        coupon: COUPON_ID,
        code: COUPON_ID,
        ...restricoes,
      });
    }
    console.log(
      `✓ promotion code criado: ${code.code} (first_time_transaction, teto ${COUPON_MAX_REDEMPTIONS})`,
    );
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
const portalConfigId = await ensurePortalConfiguration();

console.log("\nlookup_key                          price id                        preço");
console.log("─".repeat(96));
for (const [key, id, preco] of rows) {
  console.log(`${key.padEnd(36)}${id.padEnd(32)}${preco}`);
}
console.log(
  "\nPronto. O app resolve os prices por lookup_key em runtime — nenhuma env de price é necessária.",
);
console.log(`Cupom promocional: ${COUPON_ID} (50% por 3 meses, digitado no checkout).`);
console.log(
  `\nConfiguração do Customer Portal: ${portalConfigId}\n` +
    "  → cole em STRIPE_PORTAL_CONFIGURATION_ID (o id difere entre test e live).",
);
