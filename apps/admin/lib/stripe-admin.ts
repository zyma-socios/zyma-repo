import "server-only";
import Stripe from "stripe";
import { PLANS, type BillingInterval, type PlanId } from "@repo/contracts";
import { getAdminEnv } from "./env";

/**
 * Cliente Stripe do Admin com a RESTRICTED KEY própria (D8, Feature 6.2).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ESTE ARQUIVO É — E O QUE NÃO É
 *
 * É a ÚNICA porta do Admin para o Stripe. Não toca `@repo/db` (o guard
 * `check-admin-access.mjs` falharia): banco é assunto de `business-data-access.ts`.
 * A action (`lib/actions/plans.ts`) orquestra: primeiro AQUI (criar Price),
 * depois lá (gravar a cópia). A ordem é o coração do tudo-ou-nada da US7.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * CREDENCIAL (D8)
 *
 * Lê `STRIPE_ADMIN_RESTRICTED_KEY` — NUNCA a `STRIPE_SECRET_KEY` completa do web.
 * Em produção essa key é least-privilege (só Prices/Products/Subscription
 * Schedules). Em dev ela aponta, por decisão do founder, para a `sk_test_` do
 * web como stand-in — MODO TEST sempre. A least-privilege real é condição de
 * produção (docs/specs/SEGURANCA-ADMIN.md, seção Sprint 6), mesma lógica do
 * banco (owner em dev → role escopada em prod).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE `maxNetworkRetries: 0`
 *
 * Criar Price NÃO é idempotente por natureza: cada POST /v1/prices gera um Price
 * NOVO. Se o SDK reenviasse sozinho após um timeout de rede, poderíamos acabar
 * com DOIS Prices para a mesma edição — cobrança fantasma. A idempotência aqui é
 * EXPLÍCITA, via `idempotencyKey` determinística por operação (a action compõe),
 * não via retry automático. Por isso `maxNetworkRetries: 0` no cliente inteiro:
 * uma falha de rede vira erro tratado (→ 502, banco intocado), nunca uma segunda
 * tentativa às cegas. `timeout` explícito pelo mesmo motivo — pendurar numa
 * request travada seria pior que falhar rápido e não gravar nada.
 */

/** apiVersion FIXA (a default do SDK 22.x): pin explícito evita que um bump de
 *  dependência mude o shape das respostas do billing sem revisão. */
const STRIPE_API_VERSION = "2026-06-24.dahlia";

/** Teto de espera por chamada. Criar um Price é rápido; 20s é ceilling de
 *  sanidade — passar disso é rede ruim, e falhar rápido mantém o banco intocado. */
const STRIPE_TIMEOUT_MS = 20_000;

/**
 * Falha ao falar com o Stripe (rede, timeout, credencial inválida/sem permissão,
 * parâmetro recusado). Erro TIPADO para a action traduzir em 502 sem vazar
 * detalhe do SDK ao cliente. `cause` preserva o erro original para o log.
 */
export class StripeAdminError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "StripeAdminError";
  }
}

/** Singleton por processo — o cliente Stripe é stateless e caro de recriar. */
let client: Stripe | null = null;

function getStripe(): Stripe {
  if (client) return client;
  const { STRIPE_ADMIN_RESTRICTED_KEY } = getAdminEnv();
  client = new Stripe(STRIPE_ADMIN_RESTRICTED_KEY, {
    apiVersion: STRIPE_API_VERSION,
    timeout: STRIPE_TIMEOUT_MS,
    maxNetworkRetries: 0,
  });
  return client;
}

/** lookup_key estável de um [plano, intervalo] — a mesma fonte que o web usa
 *  no checkout (`PLANS[...].lookupKeys`). "month" → monthly, "year" → annual. */
export function lookupKeyFor(plan: PlanId, interval: BillingInterval): string {
  const keys = PLANS[plan].lookupKeys;
  return interval === "year" ? keys.annual : keys.monthly;
}

export interface CreatePlanPriceInput {
  plan: PlanId;
  interval: BillingInterval;
  /** Já validado (> 0, dentro da faixa de sanidade) pela action — 422 lá. */
  unitAmountCents: number;
  /**
   * lookup_key VERSIONADO e determinístico do Price novo (a action deriva do
   * MESMO material da idempotencyKey). NÃO é o estável — o estável fica no Price
   * ORIGINAL de propósito (ver o docblock: é como `createPlanPrice` resolve o
   * Product). É o que vai para `PlanPricing.lookupKey` (rastreabilidade).
   */
  versionedLookupKey: string;
  /** Idempotência EXPLÍCITA (a action compõe de plan+interval+valor+nonce). */
  idempotencyKey: string;
}

export interface CreatedPlanPrice {
  stripePriceId: string;
  /** O lookup_key VERSIONADO recém-criado (é este que a cópia local guarda). */
  lookupKey: string;
}

/**
 * Cria um Price NOVO no Stripe para um [plano, intervalo] (Feature 6.2).
 *
 * EDIÇÃO DE PREÇO É LIVE (o D9 fechou o staging). Desde o D9.2 o web resolve a
 * BASE de preço por `PlanPricing.stripePriceId` (não mais pelo lookup_key estável
 * no Stripe), então uma edição aqui VALE de verdade: cobra E exibe o preço novo
 * para assinaturas NOVAS; as ativas seguem grandfathered no Price antigo (D7). A
 * correção do sistema vem inteiramente de `PlanPricing.active` — não depende mais
 * de nenhum lookup_key ficar "preso" no Price antigo.
 *
 * SEM `transfer_lookup_key`, POR DECISÃO. O lookup_key ESTÁVEL
 * (`zyma_clinica_monthly_brl` etc.) FICA no Price ORIGINAL de propósito — não é
 * mais mecanismo de correção, mas continua sendo como ESTE método resolve o
 * Product (passo 1: lista o Price do estável → Product); mover o estável quebraria
 * essa resolução. O Price novo recebe um lookup_key VERSIONADO
 * (`<estável>_v_<digest>`) que serve de RASTREABILIDADE permanente no dashboard do
 * Stripe (qual edição gerou qual Price) e é o que vai para `PlanPricing.lookupKey`.
 *
 * Prices são IMUTÁVEIS no Stripe — mudar preço é sempre criar outro. Passos:
 *   1. resolve o Product pelo Price ATUAL do lookup_key ESTÁVEL (o web já os
 *      criou no setup, e o estável NÃO se move — segue no Price original, ATIVO);
 *      sem Price atual não há como saber o Product → erro.
 *   2. cria o Price novo com `unit_amount`/`currency:"brl"`/`recurring:{interval}`,
 *      no mesmo Product, com o `lookup_key` VERSIONADO (SEM transfer). O
 *      versionado é único entre Prices ativos (o digest garante) e determinístico
 *      por operação (retry da mesma operação = mesmo lookup_key → a chamada
 *      idempotente devolve o mesmo Price com o mesmo lookup_key).
 *   3. o Price antigo continua existindo E ATIVO no Stripe, com o lookup_key
 *      estável (grandfathering + resolução do Product); quem marca a NOSSA cópia
 *      como `active=false` é a camada de banco, não aqui.
 *
 * `{ idempotencyKey }` garante que um reenvio da MESMA operação devolva o MESMO
 * Price em vez de criar outro. Qualquer erro do SDK vira `StripeAdminError`
 * (→ 502 na action, banco intocado).
 */
export async function createPlanPrice(
  input: CreatePlanPriceInput,
): Promise<CreatedPlanPrice> {
  const { plan, interval, unitAmountCents, versionedLookupKey, idempotencyKey } = input;
  const stableLookupKey = lookupKeyFor(plan, interval);
  const stripe = getStripe();

  // 1) Product do plano, a partir do Price atual do lookup_key ESTÁVEL (que NÃO
  //    se move — segue no Price original; é assim que resolvemos o Product).
  let productId: string;
  try {
    const existing = await stripe.prices.list({ lookup_keys: [stableLookupKey], limit: 1 });
    const current = existing.data[0];
    if (!current) {
      throw new StripeAdminError(
        `Nenhum Price no Stripe com lookup_key "${stableLookupKey}". Rode o setup do Stripe (scripts/stripe-setup.mjs) antes de editar o preço deste plano.`,
      );
    }
    productId = typeof current.product === "string" ? current.product : current.product.id;
  } catch (error) {
    if (error instanceof StripeAdminError) throw error;
    throw new StripeAdminError(
      "Falha ao resolver o produto do plano no Stripe.",
      { cause: error },
    );
  }

  // 2) Price novo com o lookup_key VERSIONADO (sem transfer — o estável fica no
  //    original). O web passa a cobrar/exibir por PlanPricing.stripePriceId (D9).
  try {
    const price = await stripe.prices.create(
      {
        product: productId,
        unit_amount: unitAmountCents,
        currency: "brl",
        recurring: { interval },
        lookup_key: versionedLookupKey,
      },
      { idempotencyKey },
    );
    return { stripePriceId: price.id, lookupKey: versionedLookupKey };
  } catch (error) {
    throw new StripeAdminError("Falha ao criar o novo Price no Stripe.", {
      cause: error,
    });
  }
}
