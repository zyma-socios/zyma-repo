import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { prisma, withTenant, type Subscription } from "@repo/db";
import { isSubscriptionActive } from "@repo/contracts";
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

/* ── Seats ────────────────────────────────────────────────────────────── */

/**
 * Quantos profissionais de saúde a clínica tem HOJE. Número real, sem piso.
 *
 * ⚠️ Épico 21, Bloco 1.5 — bug contra o cliente, corrigido aqui. Esta função
 * tinha `Math.max(1, medicos)` embutido, porque o Stripe não aceita
 * `quantity: 0`. Só que ela também alimentava a CHECAGEM DE LIMITE: numa
 * clínica Solo cujo fundador é ADMIN sem ser médico, a conta virava
 * `max(1, 0) = 1`, e `1 + 1 > 1` bloqueava o convite do PRIMEIRO médico.
 * O cliente pagava e não conseguia montar a clínica.
 *
 * A separação é a correção: contagem real aqui, piso só onde o Stripe exige
 * (`stripeSeatQuantity`). Uma preocupação de cobrança tinha vazado para
 * dentro de uma regra de produto.
 */
export async function countMedicoSeats(tenantId: string): Promise<number> {
  const members = await prisma.member.findMany({
    where: { organizationId: tenantId },
    select: { role: true },
  });
  return members.filter((m) => m.role.includes("MEDICO")).length;
}

/**
 * Quantidade a mandar para o Stripe. Aqui sim com piso 1: o Stripe recusa
 * `quantity: 0` e toda clínica assinante paga ao menos um assento.
 */
export async function stripeSeatQuantity(tenantId: string): Promise<number> {
  return Math.max(1, await countMedicoSeats(tenantId));
}

/**
 * Recalcula os seats e sincroniza no Stripe (item de extras; proration
 * padrão). Best-effort de propósito: é chamada dos hooks de membro do Better
 * Auth e NUNCA pode derrubar um convite/troca de papel.
 *
 * ⚠️ Épico 21, Bloco 1.4: antes a falha virava só `console.error`. Se o
 * Stripe caísse, o médico extra existia, atendia e NUNCA era cobrado — e
 * ninguém ficava sabendo. Best-effort continua certo (não derrubar o
 * convite), mas agora deixa RASTRO ACIONÁVEL: a falha entra no AuditLog com
 * a quantidade pretendida, então a reconciliação do futuro admin tem o que
 * procurar. Log de console não é rastro; é esperança de alguém estar olhando.
 */
export async function syncSeatQuantity(tenantId: string): Promise<void> {
  if (!billingProviders.stripe) return;
  let intended: number | null = null;
  let previous: number | null = null;
  try {
    const subscription = await getSubscription(tenantId);
    if (!subscription?.stripeSubId) return;
    if (subscription.status === "CANCELED") return;

    const quantity = await stripeSeatQuantity(tenantId);
    intended = quantity;
    previous = subscription.quantity;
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
    // O rastro. Se ISTO também falhar, aí não há mais o que fazer sem
    // derrubar o convite — mas aí já são duas falhas independentes.
    try {
      await withTenant(tenantId, (tx) =>
        tx.auditLog.create({
          data: {
            tenantId,
            action: "subscription.quantity_sync_failed",
            metadata: {
              from: previous,
              intended,
              error: error instanceof Error ? error.message : String(error),
            },
          },
        }),
      );
    } catch (auditError) {
      console.error("[billing] falha ao registrar a falha de sync:", auditError);
    }
  }
}
