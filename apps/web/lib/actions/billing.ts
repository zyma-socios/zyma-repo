"use server";

import { redirect } from "next/navigation";
import { withTenant } from "@repo/db";
import {
  PLANS,
  StartCheckoutSchema,
  can,
  isSubscriptionActive,
} from "@repo/contracts";
import { requireAppContext } from "@/lib/app-context";
import {
  TRIAL_DAYS,
  billingProviders,
  buildPayment,
  countMedicoSeats,
  getSubscription,
} from "@/lib/billing";

/**
 * Server actions de cobrança (form actions da página Ajustes → Cobrança).
 * Todas: RBAC billing.manage no server + skipBillingGate (senão a clínica
 * bloqueada não conseguiria assinar). Sucesso = redirect para o Stripe;
 * falha = volta para a página com ?erro= (sem "Error:" — DS §alerts).
 */

const appUrl = () => process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
const COBRANCA = "/ajustes/cobranca";

/**
 * Cria (ou retoma) o checkout do plano escolhido — trial de 14 dias com
 * cartão; médicos além dos inclusos entram como "Profissional adicional".
 */
export async function startCheckout(formData: FormData): Promise<void> {
  const ctx = await requireAppContext({ skipBillingGate: true });
  if (!can(ctx.memberRole, "billing", "manage")) redirect(COBRANCA);
  if (!billingProviders.stripe) redirect(`${COBRANCA}?erro=nao-configurado`);

  const parsed = StartCheckoutSchema.safeParse({
    planId: formData.get("planId"),
    interval: formData.get("interval"),
  });
  if (!parsed.success) redirect(`${COBRANCA}?erro=plano-invalido`);
  const { planId, interval } = parsed.data;
  const plan = PLANS[planId];

  const subscription = await getSubscription(ctx.tenantId);
  // Já assinante: nada de segundo checkout — gestão é no Customer Portal.
  if (isSubscriptionActive(subscription?.status)) redirect(COBRANCA);

  const doctorCount = await countMedicoSeats(ctx.tenantId);
  if (plan.maxDoctors !== null && doctorCount > plan.maxDoctors) {
    redirect(`${COBRANCA}?erro=limite-medicos&plano=${planId}`);
  }

  let url: string;
  try {
    const checkout = await buildPayment().createCheckout({
      tenantId: ctx.tenantId,
      customerId: subscription?.stripeCustomerId,
      customerEmail: ctx.userEmail,
      clinicName: ctx.clinicName,
      planId,
      interval,
      doctorCount,
      trialDays: TRIAL_DAYS,
      successUrl: `${appUrl()}${COBRANCA}?checkout=sucesso`,
      cancelUrl: `${appUrl()}${COBRANCA}?checkout=cancelado`,
    });
    url = checkout.url;

    // Persiste o customer da clínica já no 1º checkout (cria/reusa) e deixa
    // a linha em INCOMPLETE — o webhook promove para TRIALING ao concluir.
    // priceId provisório = lookup_key (o webhook grava o price real).
    await withTenant(ctx.tenantId, async (tx) => {
      await tx.subscription.upsert({
        where: { tenantId: ctx.tenantId },
        create: {
          tenantId: ctx.tenantId,
          stripeCustomerId: checkout.customerId,
          status: "INCOMPLETE",
          priceId:
            interval === "year" ? plan.lookupKeys.annual : plan.lookupKeys.monthly,
          quantity: doctorCount,
          plan: planId,
          billingInterval: interval,
        },
        update: {}, // linha existente (re-tentativa): o webhook é a verdade
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "checkout.created",
          metadata: { planId, interval, doctorCount },
        },
      });
    });
  } catch (error) {
    console.error("[billing] falha ao criar checkout:", error);
    redirect(`${COBRANCA}?erro=checkout`);
  }
  redirect(url);
}

/** Abre o Customer Portal do Stripe (cartão, troca de plano, cancelamento). */
export async function openCustomerPortal(): Promise<void> {
  const ctx = await requireAppContext({ skipBillingGate: true });
  if (!can(ctx.memberRole, "billing", "manage")) redirect(COBRANCA);
  if (!billingProviders.stripe) redirect(`${COBRANCA}?erro=nao-configurado`);

  const subscription = await getSubscription(ctx.tenantId);
  if (!subscription?.stripeCustomerId) redirect(`${COBRANCA}?erro=sem-assinatura`);

  let url: string;
  try {
    const portal = await buildPayment().createPortalSession({
      customerId: subscription.stripeCustomerId,
      returnUrl: `${appUrl()}${COBRANCA}`,
    });
    url = portal.url;
    await withTenant(ctx.tenantId, (tx) =>
      tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "billing.portal_opened",
          metadata: {},
        },
      }),
    );
  } catch (error) {
    console.error("[billing] falha ao abrir portal:", error);
    redirect(`${COBRANCA}?erro=portal`);
  }
  redirect(url);
}
