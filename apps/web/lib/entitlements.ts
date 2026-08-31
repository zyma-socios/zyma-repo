import "server-only";
import { cache } from "react";
import {
  ENTITLEMENT_KEYS,
  PLAN_ENTITLEMENT_SEED,
  ZERO_ENTITLEMENTS,
  decodeEntitlementValue,
  isSubscriptionActive,
  limitOf,
  type EntitlementKey,
  type EntitlementResolution,
  type EntitlementSource,
  type PlanId,
  type ResolvedEntitlements,
} from "@repo/contracts";
import { prisma, withTenant } from "@repo/db";
import { getSubscription } from "./billing";
import { captureIssue, log } from "@/lib/observability";

/**
 * A PORTA ÚNICA de leitura de entitlements (Épico 21, Bloco 2.2).
 *
 * Antes daqui, "o que esta clínica pode" era respondido em quatro lugares
 * diferentes, e o principal (`getPlanLimits`) tinha dois caminhos que
 * devolviam ILIMITADO por omissão. Agora existe uma função só, e todo gate
 * lê dela.
 *
 * ⚠️ FAIL-CLOSED, sem exceção. Toda dúvida resolve para MENOS, nunca para
 * mais. Os três caminhos que antes vazavam capacidade:
 *
 * 1. **Assinatura não ativa.** `getPlanLimits` olhava só `subscription.plan`,
 *    então uma assinatura CANCELED que ainda guardava `plan: "PRO"` devolvia
 *    limites de Pro. O gate de página redirecionava, mas o worker do scribe
 *    não checa assinatura — ou seja, dava para processar com IA de graça
 *    depois de cancelar. Agora status entra na conta.
 * 2. **`plan: null`** (assinatura legada per-seat, anterior aos planos).
 *    Devolvia ilimitado. Agora devolve ZERO e grita no log: hoje não existe
 *    nenhuma linha assim no banco (conferido), então isto é rede de proteção
 *    para o caso de o webhook falhar em resolver o plano — situação em que
 *    "ilimitado" seria a pior resposta possível.
 * 3. **Linha do banco ausente ou corrompida.** Cai no catálogo em código do
 *    plano — o valor do PLANO, nunca ilimitado.
 *
 * A única fuga é dev sem Stripe, que o Épico 21 declara aceitável
 * explicitamente e que em produção já é erro no `enforceSubscriptionGate`.
 */

const isProd = process.env.NODE_ENV === "production";
const hasStripe = !!process.env.STRIPE_SECRET_KEY;

function allSources(source: EntitlementSource): Record<EntitlementKey, EntitlementSource> {
  return Object.fromEntries(ENTITLEMENT_KEYS.map((k) => [k, source])) as Record<
    EntitlementKey,
    EntitlementSource
  >;
}

/** Dev sem Stripe: app aberto, mesmo espírito dos placeholders do scribe. */
const DEV_UNLIMITED: ResolvedEntitlements = {
  included_doctors: "unlimited",
  max_doctors: "unlimited",
  extra_doctor_cents: null,
  free_secretaries: "unlimited",
  ai_consults_per_month: "unlimited",
  ai_imports_per_month: "unlimited",
  /*
   * ⚠️ ESTE `"unlimited"` NÃO É PRECEDENTE, e a distinção importa: nenhum PLANO
   * dá assistente ilimitado, nem o Pro (D112/D113). Aqui é a fuga de dev sem
   * Stripe, onde o bloco inteiro abre o app — e a capacidade nova segue a regra
   * do bloco em vez de virar a única exceção dentro dele. Quem for copiar um
   * valor daqui para `planEntitlementsFromCatalog` está copiando do lugar
   * errado: os valores de plano saem de `PLANS`.
   */
  ai_assistant_messages_per_month: "unlimited",
  /*
   * ⚠️ Como a de cima, NÃO é precedente (nenhum plano dá assinatura ilimitada
   * — o tipo do catálogo nem permite): é a fuga de dev sem Stripe, e a chave
   * segue a regra do bloco. E o `"unlimited"` daqui NÃO desliga o disjuntor
   * global (`SIGNATURE_MONTHLY_HARD_CAP`): as duas camadas são independentes,
   * e a credencial não tem exceção de ambiente (D57).
   */
  max_signatures_per_month: "unlimited",
};

const zeroResolution = (planId: PlanId | null): EntitlementResolution => ({
  values: ZERO_ENTITLEMENTS,
  sources: allSources("fallback"),
  planId,
});

/**
 * O que esta clínica pode, resolvido: plano do banco + exceção por tenant.
 *
 * `cache()` por request (mesmo padrão do `getSubscription`): uma página que
 * chama isto no layout, na página e numa action paga uma consulta só.
 */
export const entitlements = cache(
  async (tenantId: string): Promise<EntitlementResolution> => {
    if (!hasStripe) {
      if (isProd) {
        throw new Error("Stripe não configurado em produção (STRIPE_SECRET_KEY).");
      }
      return { values: DEV_UNLIMITED, sources: allSources("fallback"), planId: null };
    }

    const subscription = await getSubscription(tenantId);

    // (1) Sem assinatura ativa não há capacidade nenhuma. Vale para CANCELED,
    // PAST_DUE e INCOMPLETE — inclusive quando a linha ainda guarda o plano
    // antigo, que é o caso que mais enganava.
    if (!isSubscriptionActive(subscription?.status)) {
      return zeroResolution((subscription?.plan ?? null) as PlanId | null);
    }

    // (2) Ativa mas sem plano resolvido: não existe hoje, e se aparecer é
    // sintoma de webhook que não resolveu o lookup_key. Fail-closed e visível.
    const planId = (subscription?.plan ?? null) as PlanId | null;
    if (!planId) {
      /*
       * Fail-closed está certo, mas ISTO é fechamento por FALHA, não por
       * regra: uma clínica que PAGA está sendo tratada como capacidade zero
       * porque o webhook não mapeou o price. Precisa gritar, senão o cliente
       * fica bloqueado e a primeira notícia vem pelo suporte.
       */
      void captureIssue(
        log.entitlements,
        "assinatura ATIVA sem plano resolvido — resolvido como capacidade ZERO",
        new Error("plano nao resolvido"),
        { tenantId, reason: "webhook nao mapeou o price para um plano" },
      );
      return zeroResolution(null);
    }

    const [planRows, overrideRows] = await Promise.all([
      // Catálogo global: sem tenantId, sem RLS. `prisma` cru é o certo aqui.
      prisma.planEntitlement.findMany({ where: { plan: planId } }),
      // Exceção da clínica: RLS de SELECT, então passa por withTenant.
      withTenant(tenantId, (tx) => tx.tenantEntitlementOverride.findMany()),
    ]);

    const planByKey = new Map(planRows.map((r) => [r.key, r.value]));
    const overrideByKey = new Map(overrideRows.map((r) => [r.key, r.value]));

    const values = {} as ResolvedEntitlements;
    const sources = {} as Record<EntitlementKey, EntitlementSource>;

    for (const key of ENTITLEMENT_KEYS) {
      const override = overrideByKey.get(key);
      if (override !== undefined) {
        const decoded = decodeEntitlementValue(override);
        if (decoded !== undefined) {
          values[key] = decoded;
          sources[key] = "override";
          continue;
        }
        log.entitlements.warn("exceção de entitlement corrompida — ignorada", {
          tenantId,
          capability: key,
        });
      }

      const planValue = planByKey.get(key);
      if (planValue !== undefined) {
        const decoded = decodeEntitlementValue(planValue);
        if (decoded !== undefined) {
          values[key] = decoded;
          sources[key] = "plan";
          continue;
        }
        log.entitlements.warn("valor de plano corrompido — caindo no catálogo em código", {
          plan: planId,
          capability: key,
          tenantId,
        });
      }

      // (3) Ausente ou corrompido: o valor do PLANO em código, nunca ilimitado.
      values[key] = PLAN_ENTITLEMENT_SEED[planId][key];
      sources[key] = "fallback";
    }

    return { values, sources, planId };
  },
);

/* ── Açúcar para os gates ────────────────────────────────────────────────── */

/** Teto numérico de uma capacidade; `null` = sem teto. */
export async function entitlementLimit(
  tenantId: string,
  key: EntitlementKey,
): Promise<number | null> {
  const { values } = await entitlements(tenantId);
  return limitOf(values, key);
}

/**
 * `true` se ainda cabe `adding` a mais dentro do teto.
 * Quem chama passa a contagem ATUAL — a fonte dela varia (membros ativos,
 * consultas do mês), então fica de fora de propósito.
 */
export async function entitlementFits(
  tenantId: string,
  key: EntitlementKey,
  current: number,
  adding = 1,
): Promise<boolean> {
  const limit = await entitlementLimit(tenantId, key);
  if (limit === null) return true;
  return current + adding <= limit;
}
