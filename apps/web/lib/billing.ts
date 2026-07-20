import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { prisma, withTenant, type Subscription } from "@repo/db";
import { isSubscriptionActive } from "@repo/contracts";
import type { PaymentPort } from "@repo/core";
import { StripePaymentAdapter } from "@repo/core/adapters";

/**
 * Billing (M3): composição do PaymentPort + regras de gating e seats.
 * Segue o padrão de scribe-services.ts: provedor real quando a env existe;
 * sem STRIPE_SECRET_KEY em dev o gating é DESLIGADO (o app roda livre em
 * qualquer máquina) — em produção a ausência é erro, nunca acesso grátis.
 */

const isProd = process.env.NODE_ENV === "production";

export const billingProviders = {
  stripe: !!process.env.STRIPE_SECRET_KEY,
};

/** Trial decidido no plano (13/07): 14 dias, cartão exigido no checkout. */
export const TRIAL_DAYS = 14;

export function buildPayment(): PaymentPort {
  if (!process.env.STRIPE_SECRET_KEY) {
    throw new Error("Stripe não configurado (STRIPE_SECRET_KEY).");
  }
  return new StripePaymentAdapter({
    secretKey: process.env.STRIPE_SECRET_KEY,
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
  });
}

export function stripePriceId(): string {
  const priceId = process.env.STRIPE_PRICE_ID;
  if (!priceId) throw new Error("STRIPE_PRICE_ID não configurado.");
  return priceId;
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
 * Recalcula os seats e sincroniza a quantity no Stripe (proration padrão).
 * Best-effort de propósito: é chamada dos hooks de membro do Better Auth e
 * NUNCA pode derrubar um convite/troca de papel — falha vira log, e o próprio
 * webhook `customer.subscription.updated` corrige a linha local depois.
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
