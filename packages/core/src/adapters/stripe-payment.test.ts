import { describe, expect, it, vi } from "vitest";
import Stripe from "stripe";
import {
  StripePaymentAdapter,
  mapStripeStatus,
  snapshotFromSubscription,
} from "./stripe-payment";
import { PaymentError } from "../errors";

const WEBHOOK_SECRET = "whsec_test_secret";

interface StripeStubs {
  retrieve?: (...args: unknown[]) => Promise<unknown>;
  subscriptionsUpdate?: (...args: unknown[]) => Promise<unknown>;
  itemsUpdate?: (...args: unknown[]) => Promise<unknown>;
  itemsCreate?: (...args: unknown[]) => Promise<unknown>;
  itemsDel?: (...args: unknown[]) => Promise<unknown>;
  pricesList?: (...args: unknown[]) => Promise<unknown>;
}

function makeAdapter(overrides?: StripeStubs) {
  const client = new Stripe("sk_test_fake");
  const subs = client.subscriptions as unknown as Record<string, unknown>;
  const items = client.subscriptionItems as unknown as Record<string, unknown>;
  const prices = client.prices as unknown as Record<string, unknown>;
  if (overrides?.retrieve) subs.retrieve = overrides.retrieve;
  if (overrides?.subscriptionsUpdate) subs.update = overrides.subscriptionsUpdate;
  if (overrides?.itemsUpdate) items.update = overrides.itemsUpdate;
  if (overrides?.itemsCreate) items.create = overrides.itemsCreate;
  if (overrides?.itemsDel) items.del = overrides.itemsDel;
  if (overrides?.pricesList) prices.list = overrides.pricesList;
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

/** Assinatura LEGADA (per-seat, sem lookup_key de plano). */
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
          price: { id: "price_123", lookup_key: null },
        },
      ],
    },
    ...overrides,
  };
}

/** Assinatura NOVA (plano Clínica mensal + 2 médicos extras). */
function planSubscription(overrides: Record<string, unknown> = {}) {
  return {
    id: "sub_plan",
    object: "subscription",
    customer: "cus_123",
    status: "active",
    metadata: { tenantId: "clinica-1", planId: "CLINICA" },
    items: {
      data: [
        {
          id: "si_base",
          quantity: 1,
          current_period_end: 1_800_000_000,
          price: { id: "price_clinica_m", lookup_key: "zyma_clinica_monthly_brl" },
        },
        {
          id: "si_extra",
          quantity: 2,
          current_period_end: 1_800_000_000,
          price: { id: "price_extra_c", lookup_key: "zyma_extra_doctor_clinica_brl" },
        },
      ],
    },
    ...overrides,
  };
}

function subscriptionEvent(
  type: string,
  sub: Record<string, unknown> = fakeSubscription(),
) {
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
        plan: null,
        billingInterval: null,
        extraSeatItemId: null,
        // Épico 21, 1.3.1b: o cancelamento agendado entrou no snapshot — o
        // webhook é a fonte da verdade desse estado, e a UI só lê.
        cancelAtPeriodEnd: false,
      },
    });
  });

  it("deriva plano/intervalo/extras dos lookup_keys (Épico 2)", async () => {
    const adapter = makeAdapter();
    const { rawBody, signature } = signedBody(
      subscriptionEvent("customer.subscription.updated", planSubscription()),
    );
    const event = await adapter.parseWebhook({ rawBody, signature });

    expect(event.subscription).toMatchObject({
      plan: "CLINICA",
      billingInterval: "month",
      extraSeatItemId: "si_extra",
      priceId: "price_clinica_m",
      // 3 inclusos + 2 extras
      quantity: 5,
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

  it("trial_will_end vira snapshot normal (e-mail D-3 no route)", async () => {
    const adapter = makeAdapter();
    const { rawBody, signature } = signedBody(
      subscriptionEvent("customer.subscription.trial_will_end", planSubscription()),
    );
    const event = await adapter.parseWebhook({ rawBody, signature });
    expect(event.tenantId).toBe("clinica-1");
    expect(event.subscription?.plan).toBe("CLINICA");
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

  it("checkout.session.expired traz o tenant SEM assinatura (limpeza de órfã)", async () => {
    const adapter = makeAdapter();
    const { rawBody, signature } = signedBody({
      id: "evt_exp",
      object: "event",
      type: "checkout.session.expired",
      data: {
        object: {
          id: "cs_2",
          object: "checkout.session",
          mode: "subscription",
          metadata: { tenantId: "clinica-3" },
        },
      },
    });
    const event = await adapter.parseWebhook({ rawBody, signature });
    expect(event.tenantId).toBe("clinica-3");
    expect(event.subscription).toBeNull();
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

  it("invoice.payment_succeeded traz o snapshot live (recuperação de PAST_DUE)", async () => {
    const adapter = makeAdapter({
      retrieve: async () => fakeSubscription({ status: "active" }),
    });
    const { rawBody, signature } = signedBody({
      id: "evt_ok",
      object: "event",
      type: "invoice.payment_succeeded",
      data: { object: { id: "in_9", object: "invoice", subscription: "sub_123" } },
    });
    const event = await adapter.parseWebhook({ rawBody, signature });
    expect(event.subscription?.status).toBe("ACTIVE");
  });

  it("evento não tratado volta sem tenant/assinatura (rota ignora)", async () => {
    const adapter = makeAdapter();
    const { rawBody, signature } = signedBody({
      id: "evt_4",
      object: "event",
      type: "invoice.finalized",
      data: { object: { id: "in_2", object: "invoice" } },
    });
    const event = await adapter.parseWebhook({ rawBody, signature });
    expect(event.tenantId).toBeNull();
    expect(event.subscription).toBeNull();
  });
});

describe("StripePaymentAdapter.syncQuantity", () => {
  it("legado (sem plano): atualiza a quantity do item único", async () => {
    const update = vi.fn(async () => ({}));
    const adapter = makeAdapter({
      retrieve: async () => fakeSubscription(),
      subscriptionsUpdate: update,
    });
    await adapter.syncQuantity({ stripeSubId: "sub_123", quantity: 3 });
    expect(update).toHaveBeenCalledWith("sub_123", {
      items: [{ id: "si_1", quantity: 3 }],
    });
  });

  it("plano: 5 médicos no Clínica (3 inclusos) → item de extras vai a 2", async () => {
    const itemsUpdate = vi.fn(async () => ({}));
    const adapter = makeAdapter({
      retrieve: async () =>
        planSubscription({
          items: {
            data: [
              {
                id: "si_base",
                quantity: 1,
                price: { id: "p1", lookup_key: "zyma_clinica_monthly_brl" },
              },
              {
                id: "si_extra",
                quantity: 1,
                price: { id: "p2", lookup_key: "zyma_extra_doctor_clinica_brl" },
              },
            ],
          },
        }),
      itemsUpdate,
    });
    await adapter.syncQuantity({ stripeSubId: "sub_plan", quantity: 5 });
    expect(itemsUpdate).toHaveBeenCalledWith("si_extra", {
      quantity: 2,
      proration_behavior: "create_prorations",
    });
  });

  it("plano: extras voltam a 0 → item de extras é removido", async () => {
    const itemsDel = vi.fn(async () => ({}));
    const adapter = makeAdapter({
      retrieve: async () => planSubscription(),
      itemsDel,
    });
    await adapter.syncQuantity({ stripeSubId: "sub_plan", quantity: 3 });
    expect(itemsDel).toHaveBeenCalledWith("si_extra", {
      proration_behavior: "create_prorations",
    });
  });

  it("plano sem item de extras: cria quando o total passa dos inclusos", async () => {
    const itemsCreate = vi.fn(async () => ({}));
    const adapter = makeAdapter({
      retrieve: async () =>
        planSubscription({
          items: {
            data: [
              {
                id: "si_base",
                quantity: 1,
                price: { id: "p1", lookup_key: "zyma_clinica_monthly_brl" },
              },
            ],
          },
        }),
      itemsCreate,
      pricesList: async () => ({ data: [{ id: "price_extra_resolved" }] }),
    });
    await adapter.syncQuantity({ stripeSubId: "sub_plan", quantity: 4 });
    expect(itemsCreate).toHaveBeenCalledWith({
      subscription: "sub_plan",
      price: "price_extra_resolved",
      quantity: 1,
      proration_behavior: "create_prorations",
    });
  });
});

describe("snapshotFromSubscription", () => {
  it("aceita current_period_end legado (na subscription, não no item)", () => {
    const sub = fakeSubscription({
      current_period_end: 1_700_000_000,
      items: { data: [{ id: "si_1", quantity: 1, price: { id: "price_1", lookup_key: null } }] },
    });
    const snap = snapshotFromSubscription(sub as unknown as Stripe.Subscription);
    expect(snap.currentPeriodEnd).toEqual(new Date(1_700_000_000 * 1000));
  });

  it("plano anual detectado pelo lookup_key", () => {
    const sub = planSubscription({
      items: {
        data: [
          {
            id: "si_base",
            quantity: 1,
            current_period_end: 1_800_000_000,
            price: { id: "p_solo_y", lookup_key: "zyma_solo_annual_brl" },
          },
        ],
      },
    });
    const snap = snapshotFromSubscription(sub as unknown as Stripe.Subscription);
    expect(snap.plan).toBe("SOLO");
    expect(snap.billingInterval).toBe("year");
    expect(snap.extraSeatItemId).toBeNull();
    expect(snap.quantity).toBe(1);
  });
});
