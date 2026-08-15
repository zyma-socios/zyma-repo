import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  BillingChargeFact,
  BillingSubscriptionSnapshot,
  BillingWebhookEvent,
} from "@repo/contracts";

/**
 * ✅ TRAVA — A COBRANÇA CHEGA AO BANCO PELO WEBHOOK (Sprint 14, D72-D74).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * AS TRÊS COISAS QUE SÓ ESTE ARQUIVO PROVA
 *
 * 1. ⚠️ A COBRANÇA É GRAVADA ANTES DOS DOIS `return` CEDO DO HANDLER.
 *
 *    O handler descarta evento fora de ordem (B117) e sai; e sai também quando
 *    o evento não traz assinatura. As duas saídas existem por bons motivos e as
 *    duas engoliriam exatamente as linhas para as quais o sprint 14 foi feito:
 *    a tentativa atrasada (que o Stripe reentrega por três dias) e o estorno
 *    (cujo objeto é um `charge`, não uma assinatura).
 *
 *    Mover `gravarCobranca` para depois de qualquer um dos dois NÃO deixa nada
 *    vermelho fora daqui — é a classe de defeito que dominou a sessão anterior
 *    (B141, B190, B303, B320): as duas pontas certas e a ligação sem dono.
 *
 * 2. ⚠️ A CHAVE DE DEDUPLICAÇÃO É A ENTREGA, NÃO A FATURA.
 *
 *    Duas garantias OPOSTAS, e é entre elas que a chave erra: duas tentativas
 *    da MESMA fatura têm de virar DUAS linhas, e a reentrega do MESMO evento
 *    não pode virar a terceira. Um `@unique` em `stripeInvoiceId` — que é a
 *    chave "natural" e foi a proposta original do modelo — passaria no segundo
 *    teste e apagaria o primeiro.
 *
 * 3. `occurredAt` é o instante do FATO no Stripe, nunca o da gravação.
 *
 * NENHUM banco é tocado: o Prisma é dublê, e o `externalRef` único é imitado.
 */

/* ── Estado do banco falso ────────────────────────────────────────────────── */

interface CobrancaFalsa {
  tenantId: string;
  kind: string;
  amountCents: number;
  currency: string;
  stripeInvoiceId: string | null;
  stripeChargeId: string | null;
  periodStart: Date | null;
  periodEnd: Date | null;
  failureCode: string | null;
  failureMessage: string | null;
  externalRef: string;
  stripeEventType: string | null;
  occurredAt: Date;
}

interface AssinaturaFalsa {
  tenantId: string;
  stripeCustomerId: string;
  stripeSubId: string | null;
  status: string;
  priceId: string;
  quantity: number;
  currentPeriodEnd: Date | null;
  plan: string | null;
  billingInterval: string | null;
  extraSeatItemId: string | null;
  cancelAtPeriodEnd: boolean;
  lastStripeEventAt: Date | null;
}

const h = vi.hoisted(() => ({
  cobrancas: [] as CobrancaFalsa[],
  stripeEvents: [] as string[],
  assinaturas: [] as AssinaturaFalsa[],
  auditoria: [] as string[],
  proximoEvento: null as BillingWebhookEvent | null,
  sentry: [] as string[],
}));

process.env.STRIPE_SECRET_KEY = "sk_test_falsa_do_teste";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_falso";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/billing", () => ({
  billingProviders: { stripe: true },
  buildPayment: () => ({
    parseWebhook: async () => {
      if (!h.proximoEvento) throw new Error("nenhum evento armado no dublê");
      return h.proximoEvento;
    },
  }),
}));
vi.mock("@/lib/plan-change", () => ({ applyPendingPlanChange: async () => {} }));
vi.mock("@/lib/billing-emails", () => ({ sendBillingEmail: async () => {} }));
vi.mock("@/lib/observability", () => ({
  captureIssue: async (_l: unknown, msg: string) => {
    h.sentry.push(msg);
  },
  log: { webhook: { info: () => {}, error: () => {} } },
}));

vi.mock("@repo/db", () => {
  class PrismaClientKnownRequestError extends Error {
    code: string;
    constructor(message: string, code: string) {
      super(message);
      this.name = "PrismaClientKnownRequestError";
      this.code = code;
    }
  }

  const cliente = () => ({
    stripeEvent: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        h.stripeEvents.includes(where.id) ? { id: where.id } : null,
      create: async ({ data }: { data: { id: string } }) => {
        if (h.stripeEvents.includes(data.id)) {
          throw new PrismaClientKnownRequestError("Unique failed on (`id`)", "P2002");
        }
        h.stripeEvents.push(data.id);
        return data;
      },
    },
    /**
     * ⚠️ O `externalRef` ÚNICO É IMITADO, E O `stripeInvoiceId` NÃO É.
     *
     * Um dublê que aceitasse qualquer inserção deixaria o teste de reentrega
     * passar sobre um schema sem trava nenhuma — e um que travasse pela FATURA
     * deixaria o teste das duas tentativas passar sobre o defeito nº 1 do
     * modelo proposto. As duas travas erradas são igualmente plausíveis, e por
     * isso as duas estão exercidas aqui.
     */
    tenantCharge: {
      create: async ({ data }: { data: CobrancaFalsa }) => {
        if (h.cobrancas.some((c) => c.externalRef === data.externalRef)) {
          throw new PrismaClientKnownRequestError("Unique failed on (`externalRef`)", "P2002");
        }
        h.cobrancas.push({ ...data });
        return data;
      },
    },
    subscription: {
      findUnique: async ({ where }: { where: { tenantId: string } }) =>
        h.assinaturas.find((s) => s.tenantId === where.tenantId) ?? null,
      create: async ({ data }: { data: AssinaturaFalsa }) => {
        h.assinaturas.push({ ...data });
        return data;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { tenantId: string; lastStripeEventAt: Date | null };
        data: Partial<AssinaturaFalsa>;
      }) => {
        const i = h.assinaturas.findIndex((s) => s.tenantId === where.tenantId);
        if (i < 0) return { count: 0 };
        const atual = h.assinaturas[i]!.lastStripeEventAt;
        const casa =
          atual === null || where.lastStripeEventAt === null
            ? atual === where.lastStripeEventAt
            : atual.getTime() === where.lastStripeEventAt.getTime();
        if (!casa) return { count: 0 };
        h.assinaturas[i] = { ...h.assinaturas[i]!, ...data };
        return { count: 1 };
      },
      deleteMany: async () => ({ count: 0 }),
    },
    auditLog: {
      create: async ({ data }: { data: { action: string } }) => {
        h.auditoria.push(data.action);
        return data;
      },
    },
    subscriptionEvent: { createMany: async () => ({ count: 0 }) },
  });

  /**
   * Transação com ROLLBACK de verdade: snapshot antes, restauração se lançar.
   * Sem isto, o teste da reentrega passaria sobre um dublê que sempre commita —
   * e é a reversão que garante que a segunda entrega não deixa linha órfã.
   */
  const rodar = async <T,>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
    const snapCobrancas = h.cobrancas.map((c) => ({ ...c }));
    const snapEventos = [...h.stripeEvents];
    const snapAssinaturas = h.assinaturas.map((s) => ({ ...s }));
    const snapAuditoria = [...h.auditoria];
    try {
      return await fn(cliente());
    } catch (erro) {
      h.cobrancas = snapCobrancas;
      h.stripeEvents = snapEventos;
      h.assinaturas = snapAssinaturas;
      h.auditoria = snapAuditoria;
      throw erro;
    }
  };

  return {
    Prisma: { PrismaClientKnownRequestError },
    prisma: cliente(),
    withTenant: async <T,>(_t: string, fn: (tx: unknown) => Promise<T>) => rodar(fn),
  };
});

const { POST } = await import("@/app/api/webhooks/stripe/route");

/* ── Fixtures ─────────────────────────────────────────────────────────────── */

const TENANT = "org_andorinha";
const AGOSTO = { inicio: new Date("2026-08-01T00:00:00Z"), fim: new Date("2026-09-01T00:00:00Z") };

function snapshot(over: Partial<BillingSubscriptionSnapshot> = {}): BillingSubscriptionSnapshot {
  return {
    stripeCustomerId: "cus_1",
    stripeSubId: "sub_1",
    status: "ACTIVE",
    priceId: "price_1",
    quantity: 3,
    currentPeriodEnd: AGOSTO.fim,
    plan: "CLINICA",
    billingInterval: "month",
    extraSeatItemId: null,
    cancelAtPeriodEnd: false,
    ...over,
  } as BillingSubscriptionSnapshot;
}

function cobranca(over: Partial<BillingChargeFact> = {}): BillingChargeFact {
  return {
    kind: "SUCESSO",
    amountCents: 24_900,
    currency: "brl",
    stripeInvoiceId: "in_agosto",
    stripeChargeId: "ch_1",
    periodStart: AGOSTO.inicio,
    periodEnd: AGOSTO.fim,
    failureCode: null,
    failureMessage: null,
    ...over,
  };
}

function evento(over: Partial<BillingWebhookEvent> = {}): BillingWebhookEvent {
  return {
    id: "evt_1",
    type: "invoice.payment_succeeded",
    criadoEm: new Date("2026-08-01T10:00:00Z"),
    tenantId: TENANT,
    subscription: snapshot(),
    cobranca: cobranca(),
    ...over,
  } as BillingWebhookEvent;
}

async function entregar(e: BillingWebhookEvent) {
  h.proximoEvento = e;
  return POST(
    new Request("https://app/api/webhooks/stripe", {
      method: "POST",
      headers: { "stripe-signature": "t=1,v1=falsa" },
      body: "{}",
    }) as never,
  );
}

function semearAssinatura(over: Partial<AssinaturaFalsa> = {}) {
  h.assinaturas.push({
    tenantId: TENANT,
    stripeCustomerId: "cus_1",
    stripeSubId: "sub_1",
    status: "ACTIVE",
    priceId: "price_1",
    quantity: 3,
    currentPeriodEnd: AGOSTO.fim,
    plan: "CLINICA",
    billingInterval: "month",
    extraSeatItemId: null,
    cancelAtPeriodEnd: false,
    lastStripeEventAt: null,
    ...over,
  });
}

beforeEach(() => {
  h.cobrancas = [];
  h.stripeEvents = [];
  h.assinaturas = [];
  h.auditoria = [];
  h.sentry = [];
  h.proximoEvento = null;
});

/* ══════════════════════════════════════════════════════════════════════════ */

describe("a cobrança vira linha", () => {
  it("uma fatura paga grava a linha com valor, fatura, período e tipo do evento", async () => {
    semearAssinatura();

    await entregar(evento());

    expect(h.cobrancas).toHaveLength(1);
    expect(h.cobrancas[0]).toMatchObject({
      tenantId: TENANT,
      kind: "SUCESSO",
      amountCents: 24_900,
      stripeInvoiceId: "in_agosto",
      periodStart: AGOSTO.inicio,
      periodEnd: AGOSTO.fim,
      externalRef: "evt_1",
      stripeEventType: "invoice.payment_succeeded",
    });
  });

  it("uma tentativa recusada grava o código e a mensagem CRUS — a tradução é da tela", async () => {
    semearAssinatura();

    await entregar(
      evento({
        id: "evt_falha",
        type: "invoice.payment_failed",
        cobranca: cobranca({
          kind: "FALHA",
          failureCode: "insufficient_funds",
          failureMessage: "Your card has insufficient funds.",
        }),
      }),
    );

    expect(h.cobrancas[0]).toMatchObject({
      kind: "FALHA",
      failureCode: "insufficient_funds",
      failureMessage: "Your card has insufficient funds.",
    });
  });

  /**
   * ⚠️ `occurredAt` é o instante do FATO, não o da gravação. Um webhook que
   * chega hoje sobre um fato de ontem tem de aparecer em ONTEM.
   */
  it("`occurredAt` é o `event.created` do Stripe, não o relógio da gravação", async () => {
    semearAssinatura();
    const ontem = new Date("2026-07-31T23:00:00Z");

    await entregar(evento({ criadoEm: ontem }));

    expect(h.cobrancas[0]!.occurredAt).toEqual(ontem);
  });

  it("evento SEM cobrança (troca de plano) não grava linha nenhuma", async () => {
    semearAssinatura();

    await entregar(evento({ type: "customer.subscription.updated", cobranca: null }));

    expect(h.cobrancas).toEqual([]);
  });
});

/* ══════════════════════════════════════════════════════════════════════════ */

describe("⚠️ a chave de deduplicação é a ENTREGA, não a fatura", () => {
  /**
   * ☠️ Mata `stripeInvoiceId @unique` — que era a proposta original do modelo,
   * parece a chave natural, e apagaria a linha que explica a duplicata que o
   * cliente está vendo.
   */
  it("DUAS tentativas da MESMA fatura viram DUAS linhas", async () => {
    semearAssinatura();

    await entregar(
      evento({
        id: "evt_falha",
        type: "invoice.payment_failed",
        criadoEm: new Date("2026-08-01T10:00:00Z"),
        cobranca: cobranca({ kind: "FALHA", failureCode: "card_declined" }),
      }),
    );
    await entregar(
      evento({
        id: "evt_ok",
        criadoEm: new Date("2026-08-01T11:00:00Z"),
        cobranca: cobranca({ kind: "SUCESSO" }),
      }),
    );

    expect(h.cobrancas).toHaveLength(2);
    expect(h.cobrancas.map((c) => c.stripeInvoiceId)).toEqual(["in_agosto", "in_agosto"]);
    expect(h.cobrancas.map((c) => c.kind)).toEqual(["FALHA", "SUCESSO"]);
  });

  /** ☠️ E o outro lado: reentrega do MESMO evento não cria a terceira. */
  it("reentregar o MESMO evento não cria linha nova", async () => {
    semearAssinatura();

    await entregar(evento());
    const resposta = await entregar(evento());

    expect(h.cobrancas).toHaveLength(1);
    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toMatchObject({ duplicate: true });
  });

  it("o `externalRef` gravado É o id do evento", async () => {
    semearAssinatura();

    await entregar(evento({ id: "evt_particular" }));

    expect(h.cobrancas[0]!.externalRef).toBe("evt_particular");
  });
});

/* ══════════════════════════════════════════════════════════════════════════ */

describe("⚠️ os dois `return` cedo do handler NÃO comem a cobrança", () => {
  /**
   * ☠️ A MUTAÇÃO: mover `gravarCobranca` para DEPOIS da guarda do B117.
   *
   * O descarte de evento velho existe para proteger o snapshot MUTÁVEL da
   * assinatura — aplicar o passado sobre o presente inverte o estado, e a
   * `quantity` retrocederia, tirando assento de quem pagou. Ele está certo.
   *
   * Mas log append-only de cobrança não tem esse problema: a tentativa atrasada
   * continua sendo um fato verdadeiro sobre o passado — e, em cobrança recusada
   * e recobrada, é o fato MAIS provável de chegar fora de ordem, porque o Stripe
   * reentrega por até três dias.
   */
  it("evento FORA DE ORDEM ainda grava a cobrança (e continua descartando o snapshot)", async () => {
    // A assinatura já aplicou um evento de sexta.
    semearAssinatura({ lastStripeEventAt: new Date("2026-08-07T12:00:00Z"), quantity: 5 });

    // Chega o de terça, atrasado, com uma tentativa recusada.
    await entregar(
      evento({
        id: "evt_atrasado",
        type: "invoice.payment_failed",
        criadoEm: new Date("2026-08-04T12:00:00Z"),
        cobranca: cobranca({ kind: "FALHA", failureCode: "card_declined" }),
        subscription: snapshot({ quantity: 3 }),
      }),
    );

    // A cobrança entrou...
    expect(h.cobrancas).toHaveLength(1);
    expect(h.cobrancas[0]!.kind).toBe("FALHA");
    // ...e o descarte do B117 continua de pé: a `quantity` NÃO retrocedeu.
    expect(h.assinaturas[0]!.quantity).toBe(5);
    expect(h.auditoria).toContain("subscription.stale_event_ignored");
  });

  /**
   * ☠️ A OUTRA MUTAÇÃO: devolver `!event.tenantId || !event.subscription` ao
   * `return` único que existia antes do sprint 14.
   *
   * O estorno (D74) é o único evento com dinheiro e SEM assinatura: o objeto
   * dele é um `charge`. Com a condição fundida, ele sai por "ignorado" e a
   * metade da D74 desaparece sem nada ficar vermelho — e o painel volta a
   * mandar estornar o que já foi devolvido.
   */
  it("ESTORNO (evento sem assinatura) grava a cobrança", async () => {
    await entregar(
      evento({
        id: "evt_estorno",
        type: "charge.refunded",
        subscription: null,
        cobranca: cobranca({ kind: "ESTORNO", amountCents: 24_900, stripeInvoiceId: null }),
      }),
    );

    expect(h.cobrancas).toHaveLength(1);
    expect(h.cobrancas[0]).toMatchObject({ kind: "ESTORNO", stripeChargeId: "ch_1" });
  });

  it("evento sem assinatura E sem cobrança continua sendo ignorado, sem gravar StripeEvent", async () => {
    const r = await entregar(evento({ id: "evt_nada", subscription: null, cobranca: null }));

    expect(await r.json()).toMatchObject({ ignored: true });
    expect(h.cobrancas).toEqual([]);
    expect(h.stripeEvents).toEqual([]);
  });

  it("evento sem tenant é ignorado — não há sob qual RLS gravar", async () => {
    const r = await entregar(evento({ id: "evt_sem_tenant", tenantId: null }));

    expect(await r.json()).toMatchObject({ ignored: true });
    expect(h.cobrancas).toEqual([]);
  });

  it("reentrega do estorno também não duplica", async () => {
    const e = evento({
      id: "evt_estorno",
      type: "charge.refunded",
      subscription: null,
      cobranca: cobranca({ kind: "ESTORNO" }),
    });

    await entregar(e);
    await entregar(e);

    expect(h.cobrancas).toHaveLength(1);
  });
});
