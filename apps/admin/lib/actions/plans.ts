"use server";

import { createHash } from "node:crypto";
import {
  PLAN_PRICE_MAX_CENTS,
  PLAN_PRICE_MIN_CENTS,
  UpdatePlanEntitlementSchema,
  UpdatePlanPricingSchema,
  type BillingInterval,
  type PlanId,
} from "@repo/contracts";
import { requireAdminContext } from "@/lib/admin-context";
import {
  PlanEntitlementRangeError,
  readPlanCatalog,
  writePlanEntitlement,
  writePlanPricing,
  type PlanCatalog,
  type WrittenPlanEntitlement,
} from "@/lib/business-data-access";
import { StripeAdminError, createPlanPrice, lookupKeyFor } from "@/lib/stripe-admin";
import type { AdminActionResult } from "./clients";

/**
 * Server Actions do catálogo de planos (US7, Features 6.3 e 6.4) — o ponto de
 * MAIOR RISCO FINANCEIRO do épico. Escrita comercial global (preço/capacidade de
 * um plano inteiro), não por tenant.
 *
 * A action ORQUESTRA, não faz: `requireAdminContext()` resolve identidade, o Zod
 * valida a forma na borda (400), o Stripe é falado SÓ por `stripe-admin.ts`, o
 * banco SÓ por `business-data-access.ts`. Este arquivo NUNCA importa `@repo/db`
 * nem `stripe` direto — o guard `check-admin-access.mjs` falha o lint se tocar.
 *
 * ⚠️ `requireAdminContext()` fica FORA do try/catch: sinaliza ausência de sessão
 * com `redirect()`, exceção de controle do Next — engoli-la viraria "sem sessão"
 * em "erro interno".
 */

/* ── 6.5 (leitura) — getPlanCatalog() ─────────────────────────────────────── */

export type PlanCatalogData = PlanCatalog;

/**
 * Lê o catálogo dos 3 planos para a tela de planos (US7, Feature 6.5). Leitura
 * auditada (`plans.viewed`) dentro da camada de dados. Falha → `internal` (500),
 * logada sem stack para o client.
 */
export async function getPlanCatalog(): Promise<AdminActionResult<PlanCatalogData>> {
  const ctx = await requireAdminContext();
  try {
    const catalog = await readPlanCatalog(ctx.adminUserId);
    return { ok: true, data: catalog };
  } catch (error) {
    console.error("[admin] getPlanCatalog falhou", error);
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível carregar os planos agora. Tente de novo.",
    };
  }
}

/* ── 6.3 — updatePlanPricing() ────────────────────────────────────────────── */

export interface UpdatePlanPricingData {
  newStripePriceId: string;
  newLookupKey: string;
  /** Assinaturas ativas NÃO migram (grandfathering, D7). */
  effectiveFor: "new_subscriptions_only";
  previousStripePriceId: string | null;
  previousUnitAmountCents: number | null;
}

/**
 * Muda o preço de um plano: cria um Price NOVO no Stripe e grava a cópia local,
 * TUDO-OU-NADA (US7, Feature 6.3).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ORDEM ESTRITA E O QUE ACONTECE EM CADA FALHA
 *
 *   0. Zod  → forma inválida ................................. 400 (validation)
 *   1. faixa → `newUnitAmountCents` ≤ 0 ou fora da sanidade ... 422 (unprocessable),
 *      NUNCA chama o Stripe.
 *   2. Stripe → cria o Price com idempotency key determinística.
 *        falhou (rede/credencial) ............................ 502 (bad_gateway),
 *        BANCO INTOCADO (a transação nem começa).
 *   3. Banco → desativa o Price antigo + insere o novo + auditoria, atômico.
 *        falhou DEPOIS do Stripe confirmar .................. 500 (internal),
 *        logado como INCONSISTÊNCIA CRÍTICA (Price órfão no Stripe, sem cópia no
 *        banco) — nunca silencioso.
 *
 * Assinaturas ativas no preço antigo continuam nele (D7): o Price antigo segue
 * existindo no Stripe; só a nossa cópia vira `active=false`. Migrar um cliente é
 * ação separada, pelo `PlanChangeIntent`/`subscription_schedules` (Épico 21b).
 *
 * IDEMPOTENCY KEY (determinística, SEM `Date.now`): sha256 de
 * `plan:interval:newUnitAmountCents:requestId`. Reenvio da MESMA operação
 * (double-click, retry após o banco falhar) devolve o MESMO Price em vez de criar
 * outro; uma confirmação NOVA (requestId novo) gera Price novo; e mudar o VALOR
 * muda a chave mesmo com o mesmo requestId (então o Stripe não recusa por
 * "parâmetros diferentes na mesma chave"). Sem `requestId` a chave cai só em
 * `plan:interval:valor` — o cliente (tela) sempre manda um nonce.
 *
 * LOOKUP_KEY VERSIONADO (rastreabilidade): do MESMO digest sai o lookup_key do
 * Price novo (`<estável>_v_<digest>`), SEM `transfer_lookup_key` (por decisão) — o
 * estável fica no Price original, que é como `createPlanPrice` resolve o Product.
 * A edição JÁ afeta cobrança/exibição do web (D9 fechou: o web lê
 * `PlanPricing.stripePriceId`); o versionado serve de rastro permanente no
 * dashboard do Stripe e é o que vai para `PlanPricing`.
 */
export async function updatePlanPricing(
  input: unknown,
): Promise<AdminActionResult<UpdatePlanPricingData>> {
  const ctx = await requireAdminContext();

  // 0 — forma (400).
  const parsed = UpdatePlanPricingSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      error: parsed.error.issues[0]?.message ?? "Dados inválidos.",
    };
  }
  const { plan, interval, newUnitAmountCents, requestId } = parsed.data;

  // 1 — faixa (422). Inclui ≤ 0. NUNCA toca o Stripe.
  if (newUnitAmountCents < PLAN_PRICE_MIN_CENTS || newUnitAmountCents > PLAN_PRICE_MAX_CENTS) {
    return {
      ok: false,
      code: "unprocessable",
      error: `Valor fora da faixa plausível (${PLAN_PRICE_MIN_CENTS} a ${PLAN_PRICE_MAX_CENTS} centavos).`,
    };
  }

  const { idempotencyKey, versionedLookupKey } = buildPriceKeys({
    plan,
    interval,
    unitAmountCents: newUnitAmountCents,
    requestId,
  });

  // 2 — Stripe (502 se falhar; banco intocado).
  let created: { stripePriceId: string; lookupKey: string };
  try {
    created = await createPlanPrice({
      plan,
      interval,
      unitAmountCents: newUnitAmountCents,
      versionedLookupKey,
      idempotencyKey,
    });
  } catch (error) {
    // Qualquer falha AQUI é antes de qualquer escrita no banco → tudo-ou-nada
    // preservado. StripeAdminError é o esperado; o resto também não gravou nada.
    if (!(error instanceof StripeAdminError)) {
      console.error("[admin] updatePlanPricing: falha inesperada antes do banco", error);
    } else {
      console.error("[admin] updatePlanPricing: Stripe falhou (banco intocado)", error);
    }
    return {
      ok: false,
      code: "bad_gateway",
      error: "Não foi possível criar o novo preço no Stripe. Nada foi alterado — tente de novo.",
    };
  }

  // 3 — Banco (500 crítico se falhar DEPOIS do Stripe: Price órfão).
  try {
    const written = await writePlanPricing({
      adminUserId: ctx.adminUserId,
      plan,
      interval,
      stripePriceId: created.stripePriceId,
      lookupKey: created.lookupKey,
      unitAmountCents: newUnitAmountCents,
    });
    return {
      ok: true,
      data: {
        newStripePriceId: written.stripePriceId,
        newLookupKey: written.lookupKey,
        effectiveFor: "new_subscriptions_only",
        previousStripePriceId: written.previousStripePriceId,
        previousUnitAmountCents: written.previousUnitAmountCents,
      },
    };
  } catch (error) {
    // Price JÁ existe no Stripe, mas a cópia local NÃO foi gravada. Não pode ficar
    // silencioso: loga tudo o que a reconciliação manual precisa para achar o
    // órfão (id/lookup_key/plano/intervalo/valor).
    console.error(
      "[admin] INCONSISTÊNCIA CRÍTICA (updatePlanPricing): Price criado no Stripe " +
        "mas PlanPricing NÃO foi gravado. Reconciliar manualmente.",
      {
        stripePriceId: created.stripePriceId,
        lookupKey: created.lookupKey,
        plan,
        interval,
        unitAmountCents: newUnitAmountCents,
        error,
      },
    );
    return {
      ok: false,
      code: "internal",
      error:
        "O preço foi criado no Stripe, mas não conseguimos registrar no catálogo. " +
        "Não repita a operação — o incidente foi registrado para reconciliação manual.",
    };
  }
}

/**
 * Deriva, do MESMO material determinístico (`plan:interval:valor:requestId`), as
 * duas chaves da operação de preço — de um único `digest` sha256, para que um
 * retry da mesma operação produza as duas IDÊNTICAS:
 *
 *   - `idempotencyKey` — `admin-price-{plan}-{interval}-{digest}` (inalterada):
 *     mesma operação → mesma chave (não duplica Price); valor diferente → chave
 *     diferente (o Stripe não recusa por "params diferentes na mesma key").
 *   - `versionedLookupKey` — `{lookup_key estável}_v_{digest}` para o Price NOVO
 *     (SEM transfer, por decisão): único entre Prices ativos (o digest garante) e
 *     determinístico (retry = mesmo lookup_key → o Stripe idempotente devolve o
 *     mesmo Price com o mesmo lookup_key). Serve de rastreabilidade permanente; o
 *     estável fica no Price original (é como `createPlanPrice` resolve o Product).
 *
 * SEM `Date.now` — a estabilidade por operação é o ponto.
 */
function buildPriceKeys(parts: {
  plan: PlanId;
  interval: BillingInterval;
  unitAmountCents: number;
  requestId: string | undefined;
}): { idempotencyKey: string; versionedLookupKey: string } {
  const material = `${parts.plan}:${parts.interval}:${parts.unitAmountCents}:${parts.requestId ?? "no-nonce"}`;
  const digest = createHash("sha256").update(material).digest("hex").slice(0, 32);
  return {
    idempotencyKey: `admin-price-${parts.plan}-${parts.interval}-${digest}`,
    versionedLookupKey: `${lookupKeyFor(parts.plan, parts.interval)}_v_${digest}`,
  };
}

/* ── 6.4 — updatePlanEntitlement() ────────────────────────────────────────── */

export type UpdatePlanEntitlementData = WrittenPlanEntitlement;

/**
 * Atualiza uma capacidade de um plano (US7, Feature 6.4), reusando
 * `PlanEntitlement`. Sem Stripe — é só a nossa cópia.
 *
 *   - forma inválida / chave fora de `ENTITLEMENT_KEYS` ...... 400 (validation)
 *   - valor incoerente (ex.: `max_doctors` < `included_doctors`) 422 (unprocessable)
 *   - falha inesperada ....................................... 500 (internal)
 *
 * A coerência entre chaves precisa ler a chave-irmã no banco, então mora na
 * escrita (`writePlanEntitlement`), que lança `PlanEntitlementRangeError` → 422.
 */
export async function updatePlanEntitlement(
  input: unknown,
): Promise<AdminActionResult<UpdatePlanEntitlementData>> {
  const ctx = await requireAdminContext();

  const parsed = UpdatePlanEntitlementSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      error: parsed.error.issues[0]?.message ?? "Dados inválidos.",
    };
  }
  const { plan, key, value } = parsed.data;

  try {
    const written = await writePlanEntitlement({
      adminUserId: ctx.adminUserId,
      plan,
      key,
      value,
    });
    return { ok: true, data: written };
  } catch (error) {
    if (error instanceof PlanEntitlementRangeError) {
      return { ok: false, code: "unprocessable", error: error.message };
    }
    console.error("[admin] updatePlanEntitlement falhou", error);
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível salvar a capacidade agora. Tente de novo.",
    };
  }
}
