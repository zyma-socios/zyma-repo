/*
 * Fábrica dos resolvers de preço do catálogo `PlanPricing` (D9.2).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE MÓDULO EXISTE (e por que NÃO importa "server-only")
 *
 * `packages/core` (o `StripePaymentAdapter`) é a camada portável do payment
 * port e NÃO pode depender de `@repo/db`. Então a leitura do catálogo mora
 * aqui, em `apps/web`, e é injetada no adapter como dois resolvers
 * (`resolvePlanPrice`/`resolvePriceRef`), no mesmo espírito de `secretKey`.
 *
 * ⚠️ SERVER-SIDE POR CONVENÇÃO. Este módulo lê o banco (`@repo/db`) e NUNCA
 * pode ir pro bundle do cliente. NÃO importa `"server-only"` DE PROPÓSITO: o
 * pacote não é resolvível por `tsx`/Node puro nesta stack pnpm (vem transitivo
 * do Next, sem hoist), então importá-lo quebraria o script de evidência de
 * grandfathering (`scripts/verify-grandfather-pricing.ts`), que precisa importar
 * `buildPlanPriceResolvers` fora do Next. O guard aqui é humano:
 * NENHUM client component pode importar este módulo — em particular o
 * plan-picker (D9.4) tem de continuar apresentacional (recebe `cents` por prop,
 * resolvido num Server Component pai). Auditado no D9.2 (finding 🟡, não
 * explorável: hoje só `billing.ts` [server-only] e o script tsx importam isto).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * CACHE DE PROCESSO (não React `cache()`)
 *
 * O adapter é SINGLETON de processo (`billing.ts` guarda uma instância), então
 * um `cache()` do React — que é por request — não serviria. Aqui o snapshot é
 * de PROCESSO com TTL curto (~60s): um único `findMany()` alimenta os dois
 * índices, e uma edição de preço no Admin propaga em ≤ TTL. Preço muda raro;
 * não faz sentido bater no banco a cada checkout/webhook.
 *
 * FAIL-CLOSED: `resolvePlanPrice` LANÇA quando não há linha `active` para o par
 * (plano, intervalo) — nunca cai no `PLANS` hardcoded. Cobrar o valor errado é
 * pior que recusar o checkout (o throw vira `PaymentError` no adapter).
 */
import { prisma } from "@repo/db";
import { type BillingInterval, type PlanId } from "@repo/contracts";
import { type ResolvePlanPrice, type ResolvePriceRef } from "@repo/core/adapters";

/** TTL do snapshot em memória. Edição no Admin propaga em ≤ este intervalo. */
export const PLAN_PRICING_TTL_MS = 60_000;

export interface PlanPriceResolvers {
  /** (plano, intervalo) → Price ATIVO do catálogo. Fail-closed (throw). */
  resolvePlanPrice: ResolvePlanPrice;
  /** stripePriceId → (plano, intervalo), ativas + inativas, ou null. */
  resolvePriceRef: ResolvePriceRef;
}

interface Snapshot {
  loadedAt: number;
  /** [plano, intervalo] → Price ATIVO (a base que se cobra hoje). */
  byPlanInterval: Map<string, { stripePriceId: string; lookupKey: string }>;
  /** stripePriceId → (plano, intervalo) de TODAS as linhas (grandfathering). */
  byPriceId: Map<string, { planId: PlanId; interval: BillingInterval }>;
}

function planIntervalKey(plan: PlanId, interval: BillingInterval): string {
  return `${plan}:${interval}`;
}

/**
 * Monta os resolvers com cache de processo próprio. Chamado UMA vez pelo
 * `billing.ts` (adapter singleton) — cada chamada da fábrica tem seu próprio
 * snapshot, o que também deixa o módulo testável isoladamente (o script de
 * evidência constrói resolvers frescos e a 1ª leitura já reflete o banco).
 */
export function buildPlanPriceResolvers(
  options: { ttlMs?: number } = {},
): PlanPriceResolvers {
  const ttlMs = options.ttlMs ?? PLAN_PRICING_TTL_MS;

  let snapshot: Snapshot | null = null;
  // Coalescing: leituras concorrentes com o cache frio compartilham 1 findMany.
  let inflight: Promise<Snapshot> | null = null;

  async function load(): Promise<Snapshot> {
    // Catálogo global (sem tenantId, sem RLS): `prisma` cru é o padrão certo,
    // igual a `prisma.planEntitlement.findMany` em entitlements.ts.
    const rows = await prisma.planPricing.findMany({
      select: {
        plan: true,
        interval: true,
        stripePriceId: true,
        lookupKey: true,
        active: true,
      },
    });

    const byPlanInterval = new Map<string, { stripePriceId: string; lookupKey: string }>();
    const byPriceId = new Map<string, { planId: PlanId; interval: BillingInterval }>();

    for (const row of rows) {
      const planId = row.plan as PlanId;
      const interval = row.interval as BillingInterval;
      // Índice por priceId: TODAS as linhas (ativas + inativas) — é o que faz o
      // grandfathering funcionar (assinatura num Price antigo, active:false).
      byPriceId.set(row.stripePriceId, { planId, interval });
      // Índice por [plano, intervalo]: SÓ ativas — é o preço que se cobra hoje.
      if (row.active) {
        byPlanInterval.set(planIntervalKey(planId, interval), {
          stripePriceId: row.stripePriceId,
          lookupKey: row.lookupKey,
        });
      }
    }

    return { loadedAt: Date.now(), byPlanInterval, byPriceId };
  }

  async function getSnapshot(): Promise<Snapshot> {
    if (snapshot && Date.now() - snapshot.loadedAt < ttlMs) return snapshot;
    inflight ??= load()
      .then((loaded) => {
        snapshot = loaded;
        return loaded;
      })
      .finally(() => {
        inflight = null;
      });
    return inflight;
  }

  return {
    async resolvePlanPrice(plan, interval) {
      const snap = await getSnapshot();
      const hit = snap.byPlanInterval.get(planIntervalKey(plan, interval));
      if (!hit) {
        // FAIL-CLOSED: sem Price ativo não se inventa preço. O throw sobe para
        // o try/catch de createCheckout/changePlan e vira PaymentError.
        throw new Error(
          `PlanPricing sem linha active para ${plan}/${interval} — ` +
            "checkout recusado (rode o backfill/edite o preço no Admin).",
        );
      }
      return hit;
    },

    async resolvePriceRef(stripePriceId) {
      const snap = await getSnapshot();
      return snap.byPriceId.get(stripePriceId) ?? null;
    },
  };
}
