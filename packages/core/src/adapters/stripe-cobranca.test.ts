import { describe, expect, it } from "vitest";
import Stripe from "stripe";
import { StripePaymentAdapter } from "./stripe-payment";
import type { BillingInterval, PlanId } from "@repo/contracts";

/**
 * ✅ A EXTRAÇÃO DO FATO DE COBRANÇA DO PAYLOAD DO STRIPE (Sprint 14).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ESTE ARQUIVO NASCEU DE UM ACHADO DO GATE, NÃO DE UMA IDEIA BOA
 *
 * A campanha de mutação do gate `testar-sistema:features` (15/08/2026) rodou 27
 * quebras deliberadas sobre a superfície do sprint 14. **Vinte e quatro
 * morreram. Três sobreviveram — as três em `chargeFactFromInvoice` e
 * `chargeFactFromRefund`**, que não tinham UM teste:
 *
 * | # | Mutação | O que ela produz em produção |
 * |---|---|---|
 * | M15 | `amountCents` sempre de `amount_paid` | tentativa recusada gravada com **R$ 0,00** |
 * | M16 | `decline_code` trocado por `code` | "o cartão foi recusado" no lugar de "sem limite" |
 * | M17 | estorno usa `amount_refunded` (cumulativo) | o segundo estorno parcial **conta o primeiro de novo** |
 *
 * As três são invisíveis no resto da suíte porque o `webhook-cobranca.test.ts`
 * injeta o fato já normalizado — ele mede o que o handler FAZ com o fato, não de
 * onde o fato veio. Era o ponto cego exato entre as duas camadas.
 *
 * ⚠️ E as três são silenciosas em produção: nenhuma delas quebra nada. Elas
 * mentem o número na tela que responde uma disputa de dinheiro.
 */

const WEBHOOK_SECRET = "whsec_test_secret";
const CRIADO_EM_S = Math.floor(Date.UTC(2026, 7, 11, 14, 30) / 1000);

const AGOSTO = {
  inicio: Math.floor(Date.UTC(2026, 7, 1) / 1000),
  fim: Math.floor(Date.UTC(2026, 8, 1) / 1000),
};

const mockResolvePriceRef = async (): Promise<{
  planId: PlanId;
  interval: BillingInterval;
} | null> => null;
const mockResolvePlanPrice = async (plan: PlanId, interval: BillingInterval) => ({
  stripePriceId: `price_${plan}_${interval}`,
  lookupKey: "zyma_clinica_monthly_brl",
});

function makeAdapter(stubs: {
  subscriptionRetrieve?: (...a: unknown[]) => Promise<unknown>;
  invoiceRetrieve?: (...a: unknown[]) => Promise<unknown>;
  invoicePaymentsList?: (...a: unknown[]) => Promise<unknown>;
} = {}) {
  const client = new Stripe("sk_test_fake");
  const subs = client.subscriptions as unknown as Record<string, unknown>;
  const invoices = client.invoices as unknown as Record<string, unknown>;
  const pagamentos = client.invoicePayments as unknown as Record<string, unknown>;
  subs.retrieve = stubs.subscriptionRetrieve ?? (async () => assinatura());
  if (stubs.invoiceRetrieve) invoices.retrieve = stubs.invoiceRetrieve;
  if (stubs.invoicePaymentsList) pagamentos.list = stubs.invoicePaymentsList;
  return new StripePaymentAdapter({
    secretKey: "sk_test_fake",
    webhookSecret: WEBHOOK_SECRET,
    client,
    resolvePlanPrice: mockResolvePlanPrice,
    resolvePriceRef: mockResolvePriceRef,
  });
}

function signedBody(event: Record<string, unknown>) {
  const rawBody = JSON.stringify(event);
  return {
    rawBody,
    signature: Stripe.webhooks.generateTestHeaderString({
      payload: rawBody,
      secret: WEBHOOK_SECRET,
    }),
  };
}

const assinatura = (over: Record<string, unknown> = {}) => ({
  id: "sub_123",
  object: "subscription",
  customer: "cus_123",
  status: "active",
  metadata: { tenantId: "clinica-1" },
  items: {
    data: [{ id: "si_1", quantity: 1, current_period_end: AGOSTO.fim, price: { id: "p1" } }],
  },
  ...over,
});

/**
 * Uma fatura como o Stripe a entrega no payload do webhook. `amount_paid` e
 * `amount_due` são CAMPOS DIFERENTES e é o par deles que a M15 mostrou valer
 * um teste: numa fatura recusada, `amount_paid` é ZERO.
 */
const fatura = (over: Record<string, unknown> = {}) => ({
  id: "in_agosto",
  object: "invoice",
  currency: "brl",
  amount_paid: 24_900,
  amount_due: 24_900,
  subscription: "sub_123",
  lines: { data: [{ period: { start: AGOSTO.inicio, end: AGOSTO.fim } }] },
  ...over,
});

const entregar = async (
  adapter: StripePaymentAdapter,
  tipo: string,
  objeto: Record<string, unknown>,
) => {
  const { rawBody, signature } = signedBody({
    id: `evt_${tipo}`,
    object: "event",
    created: CRIADO_EM_S,
    type: tipo,
    data: { object: objeto },
  });
  return adapter.parseWebhook({ rawBody, signature });
};

/* ══════════════════════════════════════════════════════════════════════════
 * FATURA PAGA
 * ══════════════════════════════════════════════════════════════════════════ */

describe("invoice.payment_succeeded → SUCESSO", () => {
  it("normaliza valor, moeda, fatura e período de serviço", async () => {
    const e = await entregar(makeAdapter(), "invoice.payment_succeeded", fatura());

    expect(e.cobranca).toMatchObject({
      kind: "SUCESSO",
      amountCents: 24_900,
      currency: "brl",
      stripeInvoiceId: "in_agosto",
      failureCode: null,
      failureMessage: null,
    });
    expect(e.cobranca!.periodStart).toEqual(new Date(AGOSTO.inicio * 1000));
    expect(e.cobranca!.periodEnd).toEqual(new Date(AGOSTO.fim * 1000));
  });

  /**
   * ☠️ M15 — o sucesso lê `amount_paid`, que é o que ENTROU. Se ele passasse a
   * ler `amount_due`, uma fatura paga com crédito parcial mostraria mais do que
   * o cliente pagou.
   */
  it("o valor do SUCESSO é o que entrou (`amount_paid`), não o que era devido", async () => {
    const e = await entregar(
      makeAdapter(),
      "invoice.payment_succeeded",
      fatura({ amount_paid: 10_000, amount_due: 24_900 }),
    );

    expect(e.cobranca!.amountCents).toBe(10_000);
  });

  it("fatura sem período de serviço vira `null` nos dois — nunca uma data inventada", async () => {
    const e = await entregar(
      makeAdapter(),
      "invoice.payment_succeeded",
      fatura({ lines: { data: [] } }),
    );

    expect(e.cobranca!.periodStart).toBeNull();
    expect(e.cobranca!.periodEnd).toBeNull();
  });

  it("período sem fim herda o início — a duplicata prefere um intervalo degenerado a nenhum", async () => {
    const e = await entregar(
      makeAdapter(),
      "invoice.payment_succeeded",
      fatura({ lines: { data: [{ period: { start: AGOSTO.inicio } }] } }),
    );

    expect(e.cobranca!.periodEnd).toEqual(new Date(AGOSTO.inicio * 1000));
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * TENTATIVA RECUSADA
 * ══════════════════════════════════════════════════════════════════════════ */

describe("invoice.payment_failed → FALHA", () => {
  /**
   * ☠️ M15, o lado que importa. `amount_paid` numa fatura recusada é ZERO — e
   * uma tentativa recusada registrada com R$ 0,00 responde "não foi cobrado
   * nada" a quem está vendo uma autorização de R$ 249 pendente no cartão.
   */
  it("o valor da FALHA é o que se TENTOU cobrar (`amount_due`), nunca o zero de `amount_paid`", async () => {
    const e = await entregar(
      makeAdapter(),
      "invoice.payment_failed",
      fatura({ amount_paid: 0, amount_due: 24_900 }),
    );

    expect(e.cobranca).toMatchObject({ kind: "FALHA", amountCents: 24_900 });
  });

  /**
   * ☠️ M16 — `decline_code` é mais específico que `code`, e a diferença muda a
   * conversa com o cliente: "o banco recusou" e "não tem limite" levam a
   * respostas diferentes. Guardar o genérico quando o específico existe joga
   * fora exatamente a informação que o suporte usa.
   */
  it("guarda o `decline_code` específico quando ele existe, não o `code` genérico", async () => {
    const e = await entregar(
      makeAdapter(),
      "invoice.payment_failed",
      fatura({
        amount_paid: 0,
        last_finalization_error: {
          code: "card_declined",
          decline_code: "insufficient_funds",
          message: "Your card has insufficient funds.",
        },
      }),
    );

    expect(e.cobranca!.failureCode).toBe("insufficient_funds");
    expect(e.cobranca!.failureMessage).toBe("Your card has insufficient funds.");
  });

  it("sem `decline_code`, cai no `code` — melhor o genérico que nenhum", async () => {
    const e = await entregar(
      makeAdapter(),
      "invoice.payment_failed",
      fatura({ amount_paid: 0, last_finalization_error: { code: "processing_error" } }),
    );

    expect(e.cobranca!.failureCode).toBe("processing_error");
  });

  it("sem erro nenhum no payload, o código é `null` e a tela é que diz que não sabe", async () => {
    const e = await entregar(makeAdapter(), "invoice.payment_failed", fatura({ amount_paid: 0 }));

    expect(e.cobranca!.failureCode).toBeNull();
    expect(e.cobranca!.failureMessage).toBeNull();
  });

  it("sucesso NUNCA carrega motivo de recusa, mesmo com o campo presente no payload", async () => {
    const e = await entregar(
      makeAdapter(),
      "invoice.payment_succeeded",
      fatura({ last_finalization_error: { decline_code: "insufficient_funds" } }),
    );

    expect(e.cobranca!.failureCode).toBeNull();
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * ESTORNO (D74)
 * ══════════════════════════════════════════════════════════════════════════ */

const cobrancaEstornada = (over: Record<string, unknown> = {}) => ({
  id: "ch_1",
  object: "charge",
  currency: "brl",
  amount: 24_900,
  amount_refunded: 24_900,
  payment_intent: "pi_1",
  refunds: { data: [{ id: "re_1", amount: 24_900 }] },
  ...over,
});

describe("charge.refunded → ESTORNO", () => {
  const adapterDeEstorno = () =>
    makeAdapter({
      invoiceRetrieve: async () => fatura(),
      invoicePaymentsList: async () => ({ data: [{ invoice: "in_agosto" }] }),
    });

  it("normaliza o estorno com a fatura, o charge e o período", async () => {
    const e = await entregar(adapterDeEstorno(), "charge.refunded", cobrancaEstornada());

    expect(e.tenantId).toBe("clinica-1");
    expect(e.cobranca).toMatchObject({
      kind: "ESTORNO",
      amountCents: 24_900,
      stripeInvoiceId: "in_agosto",
      stripeChargeId: "ch_1",
    });
  });

  /**
   * ⚠️ `subscription: null` DE PROPÓSITO. Estorno não muda assinatura, e mandar
   * um snapshot faria o handler carimbar `lastStripeEventAt` com o relógio de um
   * evento que não fala de estado — o PRÓXIMO evento de assinatura seria
   * descartado como "velho" pela guarda do B117. O sprint ganharia o estorno e
   * perderia uma troca de plano.
   */
  it("não devolve snapshot de assinatura — senão o relógio do B117 avança à toa", async () => {
    const e = await entregar(adapterDeEstorno(), "charge.refunded", cobrancaEstornada());

    expect(e.subscription).toBeNull();
  });

  /**
   * ☠️ M17 — A ARMADILHA DESTE EVENTO. `amount_refunded` é CUMULATIVO: dois
   * estornos parciais disparam DOIS `charge.refunded`, e o segundo traz a SOMA.
   * Gravar o cumulativo nas duas linhas contaria o primeiro estorno duas vezes,
   * e o saldo da duplicata passaria a dizer "já devolvemos" com dinheiro do
   * cliente ainda parado aqui.
   */
  it("o valor sai do estorno MAIS RECENTE, não do cumulativo `amount_refunded`", async () => {
    const e = await entregar(
      adapterDeEstorno(),
      "charge.refunded",
      cobrancaEstornada({
        // Segundo estorno parcial: 100 agora, 150 no total.
        amount_refunded: 25_000,
        refunds: { data: [{ id: "re_2", amount: 10_000 }, { id: "re_1", amount: 15_000 }] },
      }),
    );

    expect(e.cobranca!.amountCents).toBe(10_000);
  });

  /**
   * Sem a lista de estornos no payload, o cumulativo é o último recurso — e o
   * erro passa a ser sobrestimar a devolução, que empurra o painel para
   * "confira no Stripe" em vez de para "estorne de novo". É o lado seguro.
   */
  it("sem a lista de estornos, cai no cumulativo — o erro é para o lado de conferir", async () => {
    const e = await entregar(
      adapterDeEstorno(),
      "charge.refunded",
      cobrancaEstornada({ refunds: undefined, amount_refunded: 25_000 }),
    );

    expect(e.cobranca!.amountCents).toBe(25_000);
  });

  /**
   * ⚠️ `charge.invoice` NÃO EXISTE na versão de API deste SDK. O caminho atual é
   * `payment_intent` → `invoicePayments.list`. Sem esta resolução o estorno
   * cairia em "evento ignorado" e a D74 existiria só no texto da SPEC.
   */
  it("acha a fatura pelo `payment_intent` quando o payload não traz `invoice`", async () => {
    let pedido: unknown = null;
    const adapter = makeAdapter({
      invoiceRetrieve: async () => fatura(),
      invoicePaymentsList: async (params: unknown) => {
        pedido = params;
        return { data: [{ invoice: "in_agosto" }] };
      },
    });

    const e = await entregar(adapter, "charge.refunded", cobrancaEstornada());

    expect(pedido).toMatchObject({
      payment: { type: "payment_intent", payment_intent: "pi_1" },
    });
    expect(e.cobranca!.stripeInvoiceId).toBe("in_agosto");
  });

  it("a forma LEGADA (`charge.invoice`) continua aceita, sem chamar a API", async () => {
    let chamou = false;
    const adapter = makeAdapter({
      invoiceRetrieve: async () => fatura(),
      invoicePaymentsList: async () => {
        chamou = true;
        return { data: [] };
      },
    });

    const e = await entregar(
      adapter,
      "charge.refunded",
      cobrancaEstornada({ invoice: "in_agosto" }),
    );

    expect(chamou).toBe(false);
    expect(e.cobranca!.stripeInvoiceId).toBe("in_agosto");
  });

  /**
   * Estorno sem fatura nenhuma: NÃO se inventa dono. Cai em evento ignorado —
   * perder é melhor que atribuir dinheiro à clínica errada.
   */
  it("estorno que não chega a nenhuma fatura vira evento ignorado, sem tenant", async () => {
    const adapter = makeAdapter({ invoicePaymentsList: async () => ({ data: [] }) });

    const e = await entregar(
      adapter,
      "charge.refunded",
      cobrancaEstornada({ payment_intent: null }),
    );

    expect(e.tenantId).toBeNull();
    expect(e.cobranca).toBeNull();
  });
});

/* ══════════════════════════════════════════════════════════════════════════ */

describe("o que NÃO carrega cobrança", () => {
  it("`customer.subscription.updated` não traz fato de dinheiro", async () => {
    const e = await entregar(makeAdapter(), "customer.subscription.updated", assinatura());

    expect(e.cobranca).toBeNull();
    expect(e.subscription).not.toBeNull();
  });

  it("evento não tratado volta vazio nos três campos", async () => {
    const e = await entregar(makeAdapter(), "invoice.finalized", fatura());

    expect(e.tenantId).toBeNull();
    expect(e.subscription).toBeNull();
    expect(e.cobranca).toBeNull();
  });

  /** Fatura sem assinatura (avulsa) não vira cobrança de tenant nenhum. */
  it("fatura sem assinatura não produz cobrança", async () => {
    const e = await entregar(
      makeAdapter(),
      "invoice.payment_succeeded",
      fatura({ subscription: null }),
    );

    expect(e.cobranca).toBeNull();
  });
});
