import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { prisma, withTenant, type Prisma, type Subscription } from "@repo/db";
import {
  AI_USAGE_KIND,
  PLANS,
  isSubscriptionActive,
  usagePeriod,
  type PlanId,
} from "@repo/contracts";
import type { PaymentPort } from "@repo/core";
import { StripePaymentAdapter } from "@repo/core/adapters";

/**
 * Billing (M3 + Épico 2): composição do PaymentPort + gating, planos,
 * franquia de IA e seats. Segue o padrão de scribe-services.ts: provedor real
 * quando a env existe; sem STRIPE_SECRET_KEY em dev o gating é DESLIGADO (o
 * app roda livre em qualquer máquina) — em produção a ausência é erro, nunca
 * acesso grátis.
 */

const isProd = process.env.NODE_ENV === "production";

export const billingProviders = {
  stripe: !!process.env.STRIPE_SECRET_KEY,
};

/** Trial decidido no plano (13/07): 14 dias, cartão exigido no checkout. */
export const TRIAL_DAYS = 14;

// Instância única por processo: preserva o cache de lookup_key → price id.
let payment: StripePaymentAdapter | null = null;

export function buildPayment(): PaymentPort {
  if (!process.env.STRIPE_SECRET_KEY) {
    throw new Error("Stripe não configurado (STRIPE_SECRET_KEY).");
  }
  payment ??= new StripePaymentAdapter({
    secretKey: process.env.STRIPE_SECRET_KEY,
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
  });
  return payment;
}

/** Assinatura da clínica — cache por request (layout + página + actions). */
export const getSubscription = cache(
  async (tenantId: string): Promise<Subscription | null> =>
    withTenant(tenantId, (tx) => tx.subscription.findUnique({ where: { tenantId } })),
);

/**
 * Gating (arquitetura §10): status ∉ {TRIALING, ACTIVE} bloqueia o app e
 * manda para Ajustes → Cobrança. Chamado pelo requireAppContext de TODA
 * página/ação do grupo (app) — a própria Cobrança usa skipBillingGate.
 */
export async function enforceSubscriptionGate(tenantId: string): Promise<void> {
  if (!billingProviders.stripe) {
    if (isProd) throw new Error("Stripe não configurado em produção (STRIPE_SECRET_KEY).");
    return; // dev sem Stripe: app aberto (mesmo espírito dos placeholders do scribe)
  }
  const subscription = await getSubscription(tenantId);
  if (!isSubscriptionActive(subscription?.status)) redirect("/ajustes/cobranca");
}

/**
 * Gate de assinatura para ROTAS API (JSON, sem redirect): retorna a Response
 * 402 quando a clínica está bloqueada, null quando liberada. Mesma regra do
 * enforceSubscriptionGate (dev sem Stripe = aberto; em produção a ausência de
 * config bloqueia — nunca acesso pago de graça).
 */
export async function assertActiveSubscriptionApi(
  tenantId: string,
): Promise<Response | null> {
  if (!billingProviders.stripe) {
    if (isProd) {
      return Response.json({ error: "assinatura_inativa" }, { status: 402 });
    }
    return null;
  }
  const subscription = await getSubscription(tenantId);
  if (!isSubscriptionActive(subscription?.status)) {
    return Response.json({ error: "assinatura_inativa" }, { status: 402 });
  }
  return null;
}

/* ── Planos e limites (Épico 2) ───────────────────────────────────────── */

export interface PlanLimits {
  /** null = sem plano definido (dev aberto ou assinatura legada per-seat). */
  plan: PlanId | null;
  /** Teto de médicos; null = ilimitado. */
  maxDoctors: number | null;
  includedDoctors: number | null;
  /** Franquia de consultas IA/mês; null = ilimitada. */
  aiConsultsPerMonth: number | null;
}

const UNLIMITED: PlanLimits = {
  plan: null,
  maxDoctors: null,
  includedDoctors: null,
  aiConsultsPerMonth: null,
};

/**
 * Limites efetivos da clínica. Sem Stripe (dev) ou assinatura sem `plan`
 * (legado per-seat, grandfathered até migrar) → sem limites.
 */
export async function getPlanLimits(tenantId: string): Promise<PlanLimits> {
  if (!billingProviders.stripe) return UNLIMITED;
  const subscription = await getSubscription(tenantId);
  const planId = (subscription?.plan ?? null) as PlanId | null;
  if (!planId) return UNLIMITED;
  const def = PLANS[planId];
  return {
    plan: planId,
    maxDoctors: def.maxDoctors,
    includedDoctors: def.includedDoctors,
    aiConsultsPerMonth:
      def.aiConsultsPerMonth === "unlimited" ? null : def.aiConsultsPerMonth,
  };
}

/** Consultas com IA usadas no mês corrente (pool da clínica). */
export async function getAiUsage(tenantId: string): Promise<number> {
  const row = await withTenant(tenantId, (tx) =>
    tx.usageCounter.findUnique({
      where: {
        tenantId_kind_period: {
          tenantId,
          kind: AI_USAGE_KIND,
          period: usagePeriod(),
        },
      },
    }),
  );
  return row?.count ?? 0;
}

export interface AiQuota {
  used: number;
  /** null = ilimitado. */
  limit: number | null;
  exhausted: boolean;
}

/** Estado da franquia de IA do mês (para gates e para a UI). */
export async function getAiQuota(tenantId: string): Promise<AiQuota> {
  const [limits, used] = await Promise.all([
    getPlanLimits(tenantId),
    getAiUsage(tenantId),
  ]);
  const limit = limits.aiConsultsPerMonth;
  return { used, limit, exhausted: limit !== null && used >= limit };
}

/**
 * Consome 1 consulta com IA do mês (dentro da transação da mutação que a
 * criou). MANUAL nunca chama isto.
 */
export async function incrementAiUsage(
  tx: Prisma.TransactionClient,
  tenantId: string,
): Promise<void> {
  const period = usagePeriod();
  await tx.usageCounter.upsert({
    where: { tenantId_kind_period: { tenantId, kind: AI_USAGE_KIND, period } },
    create: { tenantId, kind: AI_USAGE_KIND, period, count: 1 },
    update: { count: { increment: 1 } },
  });
}

/* ── Seats ────────────────────────────────────────────────────────────── */

/**
 * Nº de médicos ativos (seats cobrados): membros cujo papel inclui MEDICO.
 * Papéis são multi-valor ("ADMIN,MEDICO") → includes, nunca igualdade.
 * Piso 1: o Stripe não aceita quantity 0 e toda clínica paga ao menos 1 seat.
 * Fundador médico recebe "ADMIN,MEDICO" no onboarding (perfil §3.0) e conta
 * como seat normalmente.
 */
export async function countMedicoSeats(tenantId: string): Promise<number> {
  const members = await prisma.member.findMany({
    where: { organizationId: tenantId },
    select: { role: true },
  });
  const medicos = members.filter((m) => m.role.includes("MEDICO")).length;
  return Math.max(1, medicos);
}

/**
 * Recalcula os seats e sincroniza no Stripe (item de extras; proration
 * padrão). Best-effort de propósito: é chamada dos hooks de membro do Better
 * Auth e NUNCA pode derrubar um convite/troca de papel — falha vira log, e o
 * próprio webhook `customer.subscription.updated` corrige a linha local depois.
 */
export async function syncSeatQuantity(tenantId: string): Promise<void> {
  if (!billingProviders.stripe) return;
  try {
    const subscription = await getSubscription(tenantId);
    if (!subscription?.stripeSubId) return;
    if (subscription.status === "CANCELED") return;

    const quantity = await countMedicoSeats(tenantId);
    if (quantity === subscription.quantity) return;

    await buildPayment().syncQuantity({ stripeSubId: subscription.stripeSubId, quantity });
    await withTenant(tenantId, async (tx) => {
      await tx.subscription.update({ where: { tenantId }, data: { quantity } });
      await tx.auditLog.create({
        data: {
          tenantId,
          action: "subscription.quantity_synced",
          metadata: { from: subscription.quantity, to: quantity },
        },
      });
    });
  } catch (error) {
    console.error("[billing] falha ao sincronizar seats:", error);
  }
}
