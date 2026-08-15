import { describe, expect, it, vi } from "vitest";
import Stripe from "stripe";
import type { BillingInterval, PlanId } from "@repo/contracts";
import {
  StripePaymentAdapter,
  mapStripeStatus,
  snapshotFromSubscription,
} from "./stripe-payment";
import { PaymentError } from "../errors";

const WEBHOOK_SECRET = "whsec_test_secret";

/**
 * 11/08/2026 14:30 UTC, em SEGUNDOS — o formato do `event.created` do Stripe.
 *
 * Entrou com o sprint 10: o `normalizeEvent` deriva daqui o `criadoEm`, que é o
 * instante do FATO. A linha do tempo do cliente ordena e data por ele, e não
 * pela hora do processamento, porque o Stripe reentrega por até três dias.
 */
const CRIADO_EM_S = Math.floor(Date.UTC(2026, 7, 11, 14, 30) / 1000);
const CRIADO_EM = new Date(CRIADO_EM_S * 1000);

/**
 * Mock do resolver de classificação (D9.2): stripePriceId → (plano, intervalo).
 *
 * É o coração do critério de aceite de grandfathering: a classificação passa a
 * usar o `price.id`, não o `lookup_key`. `price_old_clinica_m` representa um
 * Price ANTIGO (`active:false` no catálogo após uma edição) que AINDA resolve
 * para CLINICA/month — o mock nem conhece `active`, que é justamente o ponto.
 * Qualquer priceId fora do mapa é legado → `null` (classifica como sem plano).
 */
const PRICE_REF: Record<string, { planId: PlanId; interval: BillingInterval }> = {
  price_clinica_m: { planId: "CLINICA", interval: "month" },
  p1: { planId: "CLINICA", interval: "month" },
  p_solo_y: { planId: "SOLO", interval: "year" },
  price_old_clinica_m: { planId: "CLINICA", interval: "month" }, // grandfathered
};

const mockResolvePriceRef = async (stripePriceId: string) =>
  PRICE_REF[stripePriceId] ?? null;

/** Mock do resolver de base de preço (D9.2). Determinístico por par. */
const mockResolvePlanPrice = async (plan: PlanId, interval: BillingInterval) => ({
  stripePriceId: `price_${plan.toLowerCase()}_${interval}`,
  lookupKey: `zyma_${plan.toLowerCase()}_${interval === "year" ? "annual" : "monthly"}_brl`,
});

interface StripeStubs {
  retrieve?: (...args: unknown[]) => Promise<unknown>;
  subscriptionsUpdate?: (...args: unknown[]) => Promise<unknown>;
  itemsUpdate?: (...args: unknown[]) => Promise<unknown>;
  itemsCreate?: (...args: unknown[]) => Promise<unknown>;
  itemsDel?: (...args: unknown[]) => Promise<unknown>;
  pricesList?: (...args: unknown[]) => Promise<unknown>;
  /** Sobrescreve o resolver de base (D9.2) — usado no teste de fail-closed. */
  resolvePlanPrice?: (plan: PlanId, interval: BillingInterval) => Promise<{
    stripePriceId: string;
    lookupKey: string;
  }>;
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
    resolvePlanPrice: overrides?.resolvePlanPrice ?? mockResolvePlanPrice,
    resolvePriceRef: mockResolvePriceRef,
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
  /*
   * `created` acompanha porque o `normalizeEvent` passou a derivar dele o
   * `criadoEm` — o instante do FATO no Stripe, que a linha do tempo do cliente
   * (Sprint 10) usa para ordenar e datar. Sem o campo aqui, o adapter produziria
   * `Invalid Date` e o teste mediria um mundo onde a data não importa.
   */
  return { id: "evt_1", object: "event", type, created: CRIADO_EM_S, data: { object: sub } };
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
      criadoEm: CRIADO_EM,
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
      // Sprint 14: só `invoice.payment_*` e `charge.refunded` movem dinheiro.
      // Evento de assinatura não carrega cobrança — e o `toEqual` exige que
      // continue sendo assim, em vez de deixar um campo aparecer sem decisão.
      cobranca: null,
    });
  });

  it("deriva plano/intervalo por priceId e extras por lookup_key (D9.2)", async () => {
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
      created: CRIADO_EM_S,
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
      created: CRIADO_EM_S,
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
        created: CRIADO_EM_S,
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
      created: CRIADO_EM_S,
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
      created: CRIADO_EM_S,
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

describe("StripePaymentAdapter — fail-closed de preço (D9.2)", () => {
  it("createCheckout: resolvePlanPrice que rejeita vira PaymentError (recusa em vez de cobrar sem catálogo)", async () => {
    // Simula PlanPricing sem linha `active` para o par (plano, intervalo): o
    // resolver injetado LANÇA e o adapter NÃO pode cair no PLANS nem cobrar.
    const adapter = makeAdapter({
      resolvePlanPrice: async () => {
        throw new Error("PlanPricing sem linha active para SOLO/month");
      },
    });
    await expect(
      adapter.createCheckout({
        tenantId: "clinica-1",
        customerId: "cus_existing", // pula a criação de customer (não bate no Stripe)
        planId: "SOLO",
        interval: "month",
        doctorCount: 1, // ≤ inclusos: sem item de extra
        trialDays: 14,
        successUrl: "https://zyma.test/ok",
        cancelUrl: "https://zyma.test/no",
      }),
    ).rejects.toBeInstanceOf(PaymentError);
  });

  it("changePlan: resolvePlanPrice que rejeita vira PaymentError", async () => {
    const adapter = makeAdapter({
      resolvePlanPrice: async () => {
        throw new Error("PlanPricing sem linha active para PRO/year");
      },
    });
    await expect(
      adapter.changePlan({
        stripeSubId: "sub_plan",
        planId: "PRO",
        interval: "year",
        doctorCount: 1,
        timing: "immediate",
      }),
    ).rejects.toBeInstanceOf(PaymentError);
  });
});

describe("snapshotFromSubscription", () => {
  it("aceita current_period_end legado (na subscription, não no item)", async () => {
    const sub = fakeSubscription({
      current_period_end: 1_700_000_000,
      items: { data: [{ id: "si_1", quantity: 1, price: { id: "price_1", lookup_key: null } }] },
    });
    const snap = await snapshotFromSubscription(
      sub as unknown as Stripe.Subscription,
      mockResolvePriceRef,
    );
    expect(snap.currentPeriodEnd).toEqual(new Date(1_700_000_000 * 1000));
  });

  it("plano anual detectado pelo priceId (D9.2)", async () => {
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
    const snap = await snapshotFromSubscription(
      sub as unknown as Stripe.Subscription,
      mockResolvePriceRef,
    );
    expect(snap.plan).toBe("SOLO");
    expect(snap.billingInterval).toBe("year");
    expect(snap.extraSeatItemId).toBeNull();
    expect(snap.quantity).toBe(1);
  });

  /**
   * GRANDFATHERING (D9.2, critério de aceite): uma assinatura cujo item de plano
   * está num Price "antigo" (que no catálogo seria `active:false`) continua
   * classificando para o (plano, intervalo) certo — porque a classificação é por
   * `price.id`, resolvido em ativas E inativas, e NÃO por `active` nem por
   * `lookup_key`. Aqui o `lookup_key` é `null` de propósito: a classificação
   * antiga (`planFromLookupKey`) devolveria plano `null`; a nova acha CLINICA.
   */
  it("classifica assinatura grandfathered por priceId, ignorando active/lookup_key", async () => {
    const sub = planSubscription({
      items: {
        data: [
          {
            id: "si_base",
            quantity: 1,
            current_period_end: 1_800_000_000,
            price: { id: "price_old_clinica_m", lookup_key: null },
          },
        ],
      },
    });
    const snap = await snapshotFromSubscription(
      sub as unknown as Stripe.Subscription,
      mockResolvePriceRef,
    );
    expect(snap.plan).toBe("CLINICA");
    expect(snap.billingInterval).toBe("month");
    expect(snap.priceId).toBe("price_old_clinica_m");
    // Clínica inclui 3 médicos e não há item de extras nesta assinatura.
    expect(snap.quantity).toBe(3);
  });

  /**
   * priceId desconhecido (legado/per-seat, fora do catálogo) → plano `null`. O
   * snapshot cai no caminho legado (quantity = quantity do item único).
   */
  it("priceId desconhecido resolve para plano null (legado)", async () => {
    const sub = fakeSubscription({
      items: {
        data: [
          {
            id: "si_1",
            quantity: 2,
            current_period_end: 1_800_000_000,
            price: { id: "price_unknown_legacy", lookup_key: null },
          },
        ],
      },
    });
    const snap = await snapshotFromSubscription(
      sub as unknown as Stripe.Subscription,
      mockResolvePriceRef,
    );
    expect(snap.plan).toBeNull();
    expect(snap.billingInterval).toBeNull();
    expect(snap.quantity).toBe(2);
  });
});
