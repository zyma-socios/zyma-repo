import { NextResponse, type NextRequest } from "next/server";
import { Prisma, prisma, withTenant } from "@repo/db";
import { PaymentError } from "@repo/core";
import type { BillingWebhookEvent } from "@repo/contracts";
import { billingProviders, buildPayment, stripePriceId } from "@/lib/billing";

export const runtime = "nodejs";

/**
 * Webhook do Stripe (arquitetura §10). Fonte da verdade do estado da
 * assinatura: todo evento tratado vira upsert em Subscription + AuditLog.
 *
 * Confiança: assinatura HMAC verificada pelo adapter sobre o RAW body — o
 * tenantId do metadata só é usado depois disso.
 *
 * Idempotência: `StripeEvent.id` (PK) criado NA MESMA transação do upsert —
 * reprocessar o mesmo evento (reentrega/replay do Stripe CLI) cai no unique
 * e responde 200 sem duplicar efeito.
 */
export async function POST(req: NextRequest) {
  if (!billingProviders.stripe || !process.env.STRIPE_WEBHOOK_SECRET) {
    return NextResponse.json({ error: "stripe_not_configured" }, { status: 503 });
  }

  const rawBody = await req.text();
  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "missing_signature" }, { status: 400 });
  }

  let event: BillingWebhookEvent;
  try {
    event = await buildPayment().parseWebhook({ rawBody, signature });
  } catch (error) {
    // Assinatura inválida OU falha ao normalizar (ex.: Stripe fora do ar ao
    // buscar a assinatura). 400 nos dois casos: o Stripe reentrega.
    console.error("[webhook:stripe] evento rejeitado:", error);
    const status = error instanceof PaymentError ? 400 : 500;
    return NextResponse.json({ error: "invalid_event" }, { status });
  }

  // Fast path da idempotência (o unique na transação cobre a corrida).
  const seen = await prisma.stripeEvent.findUnique({ where: { id: event.id } });
  if (seen) return NextResponse.json({ ok: true, duplicate: true });

  // Evento sem tenant/assinatura = tipo não tratado (ou checkout de outro
  // modo). Nada a persistir — 200 para o Stripe não reentregar.
  if (!event.tenantId || !event.subscription) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const { tenantId } = event;
  const snapshot = event.subscription;
  try {
    await withTenant(tenantId, async (tx) => {
      await tx.stripeEvent.create({ data: { id: event.id, type: event.type } });
      await tx.subscription.upsert({
        where: { tenantId },
        create: {
          tenantId,
          stripeCustomerId: snapshot.stripeCustomerId,
          stripeSubId: snapshot.stripeSubId,
          status: snapshot.status,
          priceId: snapshot.priceId ?? stripePriceId(),
          quantity: snapshot.quantity ?? 1,
          currentPeriodEnd: snapshot.currentPeriodEnd,
        },
        update: {
          stripeCustomerId: snapshot.stripeCustomerId,
          stripeSubId: snapshot.stripeSubId,
          status: snapshot.status,
          ...(snapshot.priceId ? { priceId: snapshot.priceId } : {}),
          ...(snapshot.quantity ? { quantity: snapshot.quantity } : {}),
          currentPeriodEnd: snapshot.currentPeriodEnd,
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId,
          action: "subscription.updated",
          metadata: {
            eventId: event.id,
            type: event.type,
            status: snapshot.status,
            quantity: snapshot.quantity,
          },
        },
      });
    });
  } catch (error) {
    // Corrida entre reentregas: outro worker gravou o evento primeiro.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ ok: true, duplicate: true });
    }
    console.error("[webhook:stripe] falha ao persistir:", error);
    return NextResponse.json({ error: "persist_failed" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
