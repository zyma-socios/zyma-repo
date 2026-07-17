import Stripe from "stripe";
import {
  BillingWebhookEventSchema,
  type BillingSubscriptionSnapshot,
  type BillingWebhookEvent,
  type SubscriptionStatus,
} from "@repo/contracts";
import type {
  CreateCheckoutInput,
  CreatePortalSessionInput,
  ParseWebhookInput,
  PaymentPort,
  SyncQuantityInput,
} from "../ports/payment";
import { PaymentError } from "../errors";

export interface StripePaymentOptions {
  secretKey: string;
  /** Necessário só para `parseWebhook` (whsec_...). */
  webhookSecret?: string;
  /** Permite injetar um client (testes). */
  client?: Stripe;
}

/** Eventos que alteram a Subscription local (os demais são ignorados). */
const HANDLED_EVENTS = new Set([
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.payment_failed",
]);

/**
 * status do Stripe → SubscriptionStatus local (gating trata tudo fora de
 * TRIALING/ACTIVE como bloqueado, então os "quase-cancelado" caem em
 * PAST_DUE/CANCELED por severidade).
 */
export function mapStripeStatus(status: Stripe.Subscription.Status): SubscriptionStatus {
  switch (status) {
    case "trialing":
      return "TRIALING";
    case "active":
      return "ACTIVE";
    case "past_due":
    case "unpaid":
    case "paused":
      return "PAST_DUE";
    case "canceled":
    case "incomplete_expired":
      return "CANCELED";
    case "incomplete":
      return "INCOMPLETE";
  }
}

/**
 * Adapter Stripe do PaymentPort: Checkout (trial 14d + cupom), Customer
 * Portal, webhook (assinatura verificada + evento normalizado) e sync de
 * seats. O `tenantId` viaja no metadata do checkout E da subscription — é
 * como o webhook (sem sessão) descobre a clínica.
 */
export class StripePaymentAdapter implements PaymentPort {
  private readonly stripe: Stripe;
  private readonly webhookSecret?: string;

  constructor(options: StripePaymentOptions) {
    this.stripe = options.client ?? new Stripe(options.secretKey);
    this.webhookSecret = options.webhookSecret;
  }

  async createCheckout(input: CreateCheckoutInput): Promise<{ url: string; customerId: string }> {
    try {
      let customerId = input.customerId;
      if (!customerId) {
        const customer = await this.stripe.customers.create({
          email: input.customerEmail,
          name: input.clinicName,
          metadata: { tenantId: input.tenantId },
        });
        customerId = customer.id;
      }

      const session = await this.stripe.checkout.sessions.create({
        mode: "subscription",
        customer: customerId,
        line_items: [{ price: input.priceId, quantity: input.quantity }],
        subscription_data: {
          trial_period_days: input.trialDays,
          metadata: { tenantId: input.tenantId },
        },
        // Cupom FUNDADOR (50% por 3 meses): o médico digita o código no
        // próprio checkout — exige um Promotion Code ativo no Stripe.
        allow_promotion_codes: true,
        metadata: { tenantId: input.tenantId },
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
        locale: "pt-BR",
      });

      if (!session.url) throw new PaymentError("Checkout criado sem URL de redirecionamento.");
      return { url: session.url, customerId };
    } catch (error) {
      if (error instanceof PaymentError) throw error;
      throw new PaymentError("Falha ao criar a sessão de checkout.", { cause: error });
    }
  }

  async createPortalSession(input: CreatePortalSessionInput): Promise<{ url: string }> {
    try {
      const session = await this.stripe.billingPortal.sessions.create({
        customer: input.customerId,
        return_url: input.returnUrl,
      });
      return { url: session.url };
    } catch (error) {
      throw new PaymentError("Falha ao abrir o portal de assinatura.", { cause: error });
    }
  }

  async parseWebhook(input: ParseWebhookInput): Promise<BillingWebhookEvent> {
    if (!this.webhookSecret) {
      throw new PaymentError("STRIPE_WEBHOOK_SECRET não configurado.");
    }

    let event: Stripe.Event;
    try {
      event = await this.stripe.webhooks.constructEventAsync(
        input.rawBody,
        input.signature,
        this.webhookSecret,
      );
    } catch (error) {
      throw new PaymentError("Assinatura do webhook inválida.", { cause: error });
    }

    return BillingWebhookEventSchema.parse(await this.normalizeEvent(event));
  }

  async syncQuantity(input: SyncQuantityInput): Promise<void> {
    try {
      const sub = await this.stripe.subscriptions.retrieve(input.stripeSubId);
      const item = sub.items.data[0];
      if (!item) throw new PaymentError("Assinatura sem itens no Stripe.");
      if (item.quantity === input.quantity) return;
      await this.stripe.subscriptions.update(input.stripeSubId, {
        items: [{ id: item.id, quantity: input.quantity }],
        // proration padrão do Stripe: cobra/credita a diferença no ciclo.
      });
    } catch (error) {
      if (error instanceof PaymentError) throw error;
      throw new PaymentError("Falha ao sincronizar o nº de médicos.", { cause: error });
    }
  }

  /* ── normalização de eventos ─────────────────────────────────────────── */

  private async normalizeEvent(event: Stripe.Event): Promise<BillingWebhookEvent> {
    const empty: BillingWebhookEvent = {
      id: event.id,
      type: event.type,
      tenantId: null,
      subscription: null,
    };
    if (!HANDLED_EVENTS.has(event.type)) return empty;

    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.mode !== "subscription" || !session.subscription) return empty;
      const sub = await this.retrieveSubscription(session.subscription);
      return {
        id: event.id,
        type: event.type,
        tenantId: session.metadata?.tenantId ?? sub.metadata?.tenantId ?? null,
        subscription: snapshotFromSubscription(sub),
      };
    }

    if (event.type === "invoice.payment_failed") {
      const invoice = event.data.object as Stripe.Invoice;
      const subId = subscriptionIdFromInvoice(invoice);
      if (!subId) return empty;
      // Snapshot LIVE (não o payload): após a falha o status corrente da
      // assinatura já reflete past_due/unpaid — e reentregas ficam idempotentes.
      const sub = await this.retrieveSubscription(subId);
      return {
        id: event.id,
        type: event.type,
        tenantId: sub.metadata?.tenantId ?? null,
        subscription: snapshotFromSubscription(sub),
      };
    }

    // customer.subscription.created | updated | deleted
    const sub = event.data.object as Stripe.Subscription;
    return {
      id: event.id,
      type: event.type,
      tenantId: sub.metadata?.tenantId ?? null,
      subscription: snapshotFromSubscription(sub),
    };
  }

  private async retrieveSubscription(
    ref: string | Stripe.Subscription,
  ): Promise<Stripe.Subscription> {
    if (typeof ref !== "string") return ref;
    try {
      return await this.stripe.subscriptions.retrieve(ref);
    } catch (error) {
      throw new PaymentError("Falha ao carregar a assinatura no Stripe.", { cause: error });
    }
  }
}

/** id do customer (o Stripe alterna entre string e objeto expandido). */
function customerIdOf(customer: string | Stripe.Customer | Stripe.DeletedCustomer | null): string {
  if (!customer) return "";
  return typeof customer === "string" ? customer : customer.id;
}

/**
 * Fim do ciclo corrente: na API atual (basil) mora no subscription item;
 * em payloads antigos ficava na subscription. Aceita os dois formatos.
 */
function currentPeriodEndOf(sub: Stripe.Subscription): Date | null {
  const item = sub.items?.data?.[0] as
    | (Stripe.SubscriptionItem & { current_period_end?: number })
    | undefined;
  const legacy = (sub as Stripe.Subscription & { current_period_end?: number }).current_period_end;
  const seconds = item?.current_period_end ?? legacy;
  return typeof seconds === "number" ? new Date(seconds * 1000) : null;
}

/** id da subscription num invoice — formato basil (parent) ou legado. */
function subscriptionIdFromInvoice(invoice: Stripe.Invoice): string | null {
  const legacy = (invoice as Stripe.Invoice & { subscription?: string | { id: string } | null })
    .subscription;
  if (legacy) return typeof legacy === "string" ? legacy : legacy.id;
  const parentSub = invoice.parent?.subscription_details?.subscription;
  if (parentSub) return typeof parentSub === "string" ? parentSub : parentSub.id;
  return null;
}

export function snapshotFromSubscription(sub: Stripe.Subscription): BillingSubscriptionSnapshot {
  const item = sub.items?.data?.[0];
  return {
    stripeCustomerId: customerIdOf(sub.customer),
    stripeSubId: sub.id,
    status: mapStripeStatus(sub.status),
    priceId: item?.price?.id ?? null,
    quantity: item?.quantity && item.quantity > 0 ? item.quantity : null,
    currentPeriodEnd: currentPeriodEndOf(sub),
  };
}
