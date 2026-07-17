import { describe, expect, it } from "vitest";
import Stripe from "stripe";
import {
  StripePaymentAdapter,
  mapStripeStatus,
  snapshotFromSubscription,
} from "./stripe-payment";
import { PaymentError } from "../errors";

const WEBHOOK_SECRET = "whsec_test_secret";

function makeAdapter(overrides?: { retrieve?: () => Promise<unknown> }) {
  const client = new Stripe("sk_test_fake");
  if (overrides?.retrieve) {
    // Stub do retrieve — os testes não falam com a API real.
    (client.subscriptions as unknown as Record<string, unknown>).retrieve = overrides.retrieve;
  }
  return new StripePaymentAdapter({
    secretKey: "sk_test_fake",
    webhookSecret: WEBHOOK_SECRET,
    client,
  });
}

/** Payload assinado como o Stripe assinaria (mesmo HMAC do stripe listen). */
function signedBody(event: Record<string, unknown>) {
  const rawBody = JSON.stringify(event);
  const signature = Stripe.webhooks.generateTestHeaderString({
    payload: rawBody,
    secret: WEBHOOK_SECRET,
  });
  return { rawBody, signature };
}

function fakeSubscription(overrides: Record<string, unknown> = {}) {
  return {
    id: "sub_123",
    object: "subscription",
    customer: "cus_123",
    status: "trialing",
    metadata: { tenantId: "clinica-1" },
    items: {
      data: [
        {
          id: "si_1",
          quantity: 2,
          current_period_end: 1_800_000_000,
          price: { id: "price_123" },
        },
      ],
    },
    ...overrides,
  };
}

function subscriptionEvent(type: string, sub = fakeSubscription()) {
  return { id: "evt_1", object: "event", type, data: { object: sub } };
}

describe("mapStripeStatus", () => {
  it("mapeia o ciclo de vida do Stripe para o enum local", () => {
    expect(mapStripeStatus("trialing")).toBe("TRIALING");
    expect(mapStripeStatus("active")).toBe("ACTIVE");
    expect(mapStripeStatus("past_due")).toBe("PAST_DUE");
    expect(mapStripeStatus("unpaid")).toBe("PAST_DUE");
    expect(mapStripeStatus("paused")).toBe("PAST_DUE");
    expect(mapStripeStatus("canceled")).toBe("CANCELED");
    expect(mapStripeStatus("incomplete_expired")).toBe("CANCELED");
    expect(mapStripeStatus("incomplete")).toBe("INCOMPLETE");
  });
});

describe("StripePaymentAdapter.parseWebhook", () => {
  it("rejeita assinatura inválida", async () => {
    const adapter = makeAdapter();
    await expect(
      adapter.parseWebhook({ rawBody: "{}", signature: "t=1,v1=invalida" }),
    ).rejects.toBeInstanceOf(PaymentError);
  });

  it("normaliza customer.subscription.updated (tenantId do metadata)", async () => {
    const adapter = makeAdapter();
    const { rawBody, signature } = signedBody(
      subscriptionEvent("customer.subscription.updated"),
    );
    const event = await adapter.parseWebhook({ rawBody, signature });

    expect(event).toEqual({
      id: "evt_1",
      type: "customer.subscription.updated",
      tenantId: "clinica-1",
      subscription: {
        stripeCustomerId: "cus_123",
        stripeSubId: "sub_123",
        status: "TRIALING",
        priceId: "price_123",
        quantity: 2,
        currentPeriodEnd: new Date(1_800_000_000 * 1000),
      },
    });
  });

  it("subscription.deleted vira CANCELED", async () => {
    const adapter = makeAdapter();
    const { rawBody, signature } = signedBody(
      subscriptionEvent(
        "customer.subscription.deleted",
        fakeSubscription({ status: "canceled" }),
      ),
    );
    const event = await adapter.parseWebhook({ rawBody, signature });
    expect(event.subscription?.status).toBe("CANCELED");
  });

  it("checkout.session.completed busca a assinatura e usa o metadata da sessão", async () => {
    const adapter = makeAdapter({
      retrieve: async () => fakeSubscription({ metadata: {} }),
    });
    const { rawBody, signature } = signedBody({
      id: "evt_2",
      object: "event",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_1",
          object: "checkout.session",
          mode: "subscription",
          subscription: "sub_123",
          metadata: { tenantId: "clinica-2" },
        },
      },
    });
    const event = await adapter.parseWebhook({ rawBody, signature });
    expect(event.tenantId).toBe("clinica-2");
    expect(event.subscription?.stripeSubId).toBe("sub_123");
  });

  it("invoice.payment_failed resolve a assinatura pelo invoice (formato legado e basil)", async () => {
    const adapter = makeAdapter({
      retrieve: async () => fakeSubscription({ status: "past_due" }),
    });
    for (const invoice of [
      { id: "in_1", object: "invoice", subscription: "sub_123" },
      {
        id: "in_1",
        object: "invoice",
        parent: { subscription_details: { subscription: "sub_123" } },
      },
    ]) {
      const { rawBody, signature } = signedBody({
        id: "evt_3",
        object: "event",
        type: "invoice.payment_failed",
        data: { object: invoice },
      });
      const event = await adapter.parseWebhook({ rawBody, signature });
      expect(event.tenantId).toBe("clinica-1");
      expect(event.subscription?.status).toBe("PAST_DUE");
    }
  });

  it("evento não tratado volta sem tenant/assinatura (rota ignora)", async () => {
    const adapter = makeAdapter();
    const { rawBody, signature } = signedBody({
      id: "evt_4",
      object: "event",
      type: "invoice.paid",
      data: { object: { id: "in_2", object: "invoice" } },
    });
    const event = await adapter.parseWebhook({ rawBody, signature });
    expect(event.tenantId).toBeNull();
    expect(event.subscription).toBeNull();
  });
});

describe("snapshotFromSubscription", () => {
  it("aceita current_period_end legado (na subscription, não no item)", () => {
    const sub = fakeSubscription({
      current_period_end: 1_700_000_000,
      items: { data: [{ id: "si_1", quantity: 1, price: { id: "price_1" } }] },
    });
    const snap = snapshotFromSubscription(sub as unknown as Stripe.Subscription);
    expect(snap.currentPeriodEnd).toEqual(new Date(1_700_000_000 * 1000));
  });
});
