import Stripe from "stripe";
import {
  BillingWebhookEventSchema,
  PLANS,
  planFromLookupKey,
  type BillingChargeFact,
  type BillingInterval,
  type BillingSubscriptionSnapshot,
  type BillingWebhookEvent,
  type PlanId,
  type SubscriptionStatus,
} from "@repo/contracts";
import type {
  ChangePlanInput,
  CreateCheckoutInput,
  CreatePortalSessionInput,
  ParseWebhookInput,
  PaymentPort,
  SyncQuantityInput,
} from "../ports/payment";
import { PaymentError } from "../errors";

/**
 * Resolve a BASE de preço de um plano (D9.2). Injetado por quem monta o
 * adapter — `packages/core` é a camada portável e NÃO conhece `@repo/db`, então
 * o catálogo (`PlanPricing`) é lido lá fora (`apps/web`) e entregue por esta
 * função, no mesmo espírito de `secretKey`/`webhookSecret`.
 *
 * FAIL-CLOSED por contrato: quando não existe Price ATIVO para o par
 * (plano, intervalo), a implementação DEVE lançar — nunca cair no `PLANS`
 * hardcoded. Cobrar o valor errado é pior que recusar o checkout.
 */
export type ResolvePlanPrice = (
  plan: PlanId,
  interval: BillingInterval,
) => Promise<{ stripePriceId: string; lookupKey: string }>;

/**
 * Classifica um `stripePriceId` de volta em (plano, intervalo) (D9.2). Substitui
 * a leitura por `lookup_key` na classificação do item de PLANO.
 *
 * GRANDFATHERING (critério de aceite): DEVE resolver por `stripePriceId`
 * independentemente de `active` — busca linhas ATIVAS **e** INATIVAS. Uma
 * assinatura presa num Price antigo (`active:false` após uma edição de preço no
 * Admin) tem de continuar classificando para o (plano, intervalo) certo.
 * Retorna `null` para um price desconhecido (legado/per-seat).
 */
export type ResolvePriceRef = (
  stripePriceId: string,
) => Promise<{ planId: PlanId; interval: BillingInterval } | null>;

export interface StripePaymentOptions {
  secretKey: string;
  /** Necessário só para `parseWebhook` (whsec_...). */
  webhookSecret?: string;
  /**
   * Resolve a base de preço do plano por (plano, intervalo) a partir do
   * catálogo `PlanPricing` (D9.2). OBRIGATÓRIO — enforce em compile-time o
   * fail-closed: sem resolver não existe fonte de preço de plano.
   */
  resolvePlanPrice: ResolvePlanPrice;
  /**
   * Resolve `stripePriceId` → (plano, intervalo), ativas + inativas, para
   * classificar o item de plano da assinatura, inclusive as grandfathered
   * (D9.2). OBRIGATÓRIO.
   */
  resolvePriceRef: ResolvePriceRef;
  /**
   * Configuração do Customer Portal (Épico 21b, 3.2). Criada pelo
   * `scripts/stripe-setup.mjs`, que desliga troca de plano e cancelamento —
   * os dois vivem na UI da Zyma, onde dá para perguntar quem continua
   * atendendo e explicar a retenção do prontuário.
   *
   * Sem ela o Stripe usa a configuração PADRÃO do painel, que pode ter tudo
   * ligado. Por isso quem monta o adapter trata a ausência como erro em
   * produção — cair no padrão em silêncio é como a porta reabre.
   */
  portalConfigurationId?: string;
  /** Permite injetar um client (testes). */
  client?: Stripe;
}

/**
 * Eventos que alteram a Subscription local ou disparam side effects.
 *
 * ⚠️ EXPORTADO PARA O PLAYBOOK (sprint 15), e a razão é uma trava que falhou.
 * O sintoma `cobranca-duplicada` manda conferir que a linha de estorno apareceu
 * no painel, e isso só é verdade se `charge.refunded` estiver AQUI. A trava
 * anterior procurava a string no arquivo — e ela aparece cinco vezes, então
 * tirar a entrada da lista passava batido. Com o Set exportado, o teste afirma
 * o FATO em vez de procurar o texto.
 */
export const HANDLED_EVENTS = new Set([
  "checkout.session.completed",
  "checkout.session.expired",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.trial_will_end",
  "invoice.payment_failed",
  "invoice.payment_succeeded",
  /*
   * Sprint 14 / D74 — o estorno ENTRA no histórico. Sem ele, uma duplicata já
   * devolvida continuaria dizendo "estorne" e o suporte devolveria duas vezes,
   * que é um erro mais caro que o primeiro.
   *
   * É o ÚNICO tipo desta lista que não fala de assinatura: o objeto é um
   * `charge`, e o tenant se descobre subindo dele até a fatura e à assinatura.
   */
  "charge.refunded",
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
 * Adapter Stripe do PaymentPort (Épico 2, multi-plano): Checkout com plano
 * mensal/anual + item de "Profissional adicional", Customer Portal, webhook
 * (assinatura verificada + evento normalizado) e sync de extras.
 *
 * D9.2: a BASE de preço do plano vem de dois resolvers INJETADOS
 * (`resolvePlanPrice`/`resolvePriceRef`, montados por `apps/web` a partir de
 * `PlanPricing`), não mais de `PLANS`/lookup_key. `packages/core` continua sem
 * conhecer `@repo/db`. O item de "Profissional adicional" (extra) continua
 * resolvido por `lookup_key` (`PLANS[...].lookupKeys.extraDoctor`) via
 * `resolvePriceId` — o extra não está em `PlanPricing`.
 *
 * O `tenantId` viaja no metadata do checkout E da subscription — é como o
 * webhook (sem sessão) descobre a clínica.
 */
export class StripePaymentAdapter implements PaymentPort {
  private readonly stripe: Stripe;
  private readonly webhookSecret?: string;
  private readonly portalConfigurationId?: string;
  private readonly resolvePlanPrice: ResolvePlanPrice;
  private readonly resolvePriceRef: ResolvePriceRef;
  private readonly priceCache = new Map<string, string>();

  constructor(options: StripePaymentOptions) {
    this.stripe = options.client ?? new Stripe(options.secretKey);
    this.webhookSecret = options.webhookSecret;
    this.portalConfigurationId = options.portalConfigurationId;
    this.resolvePlanPrice = options.resolvePlanPrice;
    this.resolvePriceRef = options.resolvePriceRef;
  }

  /**
   * price.id de um lookup_key (cache por instância — muda só via setup).
   *
   * D9.2: usado SÓ para o item de "Profissional adicional" (extra), que não
   * vive em `PlanPricing`. A base do plano vem de `resolvePlanPrice`.
   */
  private async resolvePriceId(lookupKey: string): Promise<string> {
    const cached = this.priceCache.get(lookupKey);
    if (cached) return cached;
    const res = await this.stripe.prices.list({
      lookup_keys: [lookupKey],
      limit: 1,
      active: true,
    });
    const price = res.data[0];
    if (!price) {
      throw new PaymentError(
        `Price "${lookupKey}" não existe no Stripe — rode scripts/stripe-setup.mjs.`,
      );
    }
    this.priceCache.set(lookupKey, price.id);
    return price.id;
  }

  async createCheckout(input: CreateCheckoutInput): Promise<{ url: string; customerId: string }> {
    try {
      const plan = PLANS[input.planId];
      const extras = Math.max(0, input.doctorCount - plan.includedDoctors);
      if (extras > 0 && !plan.lookupKeys.extraDoctor) {
        throw new PaymentError(
          `O plano ${plan.name} inclui ${plan.includedDoctors} médico(s) e não aceita extras.`,
        );
      }

      let customerId = input.customerId;
      if (!customerId) {
        const customer = await this.stripe.customers.create({
          email: input.customerEmail,
          name: input.clinicName,
          metadata: { tenantId: input.tenantId },
        });
        customerId = customer.id;
      }

      // D9.2: base de preço do catálogo (`PlanPricing`) via resolver injetado —
      // fail-closed lá dentro (sem linha `active` → throw → PaymentError abaixo).
      const { stripePriceId: basePrice } = await this.resolvePlanPrice(
        input.planId,
        input.interval,
      );
      const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [
        { price: basePrice, quantity: 1 },
      ];
      if (extras > 0 && plan.lookupKeys.extraDoctor) {
        lineItems.push({
          price: await this.resolvePriceId(plan.lookupKeys.extraDoctor),
          quantity: extras,
        });
      }

      const session = await this.stripe.checkout.sessions.create({
        mode: "subscription",
        customer: customerId,
        line_items: lineItems,
        subscription_data: {
          trial_period_days: input.trialDays,
          metadata: { tenantId: input.tenantId, planId: input.planId },
        },
        // Cupom FUNDADOR (50% por 3 meses): o médico digita o código no
        // próprio checkout — exige um Promotion Code ativo no Stripe.
        allow_promotion_codes: true,
        metadata: { tenantId: input.tenantId, planId: input.planId },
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
        // Sem `configuration` o Stripe usa o padrão do painel — que pode ter
        // troca de plano e cancelamento ligados, furando a reconciliação de
        // assentos. Quem monta o adapter garante que ela exista em produção.
        ...(this.portalConfigurationId
          ? { configuration: this.portalConfigurationId }
          : {}),
      });
      return { url: session.url };
    } catch (error) {
      throw new PaymentError("Falha ao abrir o portal de assinatura.", { cause: error });
    }
  }

  /**
   * Troca de plano (Épico 21, 1.3.2).
   *
   * **Upgrade vale na hora. Downgrade vale no fim do ciclo pago.**
   *
   * Não é detalhe de cobrança: a clínica já pagou pelo plano maior até o dia
   * X, então continua com a capacidade dele até lá. Ela escolhe agora quem
   * permanece, e a mudança fica AGENDADA — o que dá dias ou semanas para
   * resolver prontuário pendente antes de alguém perder acesso. De quebra
   * evita proration confusa e devolução.
   *
   * O agendamento usa `subscription_schedules`: a fase corrente vai até o fim
   * do ciclo e a próxima já entra com o preço novo. É o único jeito no Stripe
   * de trocar preço numa data futura sem cobrar nada agora.
   */
  async changePlan(input: ChangePlanInput): Promise<void> {
    try {
      const plan = PLANS[input.planId];
      const extras = Math.max(0, input.doctorCount - plan.includedDoctors);
      if (extras > 0 && !plan.lookupKeys.extraDoctor) {
        throw new PaymentError(
          `O plano ${plan.name} inclui ${plan.includedDoctors} médico(s) e não aceita extras.`,
        );
      }

      // D9.2: base de preço do catálogo (`PlanPricing`) via resolver injetado.
      const { stripePriceId: basePrice } = await this.resolvePlanPrice(
        input.planId,
        input.interval,
      );
      const items: { price: string; quantity: number }[] = [
        { price: basePrice, quantity: 1 },
      ];
      if (extras > 0 && plan.lookupKeys.extraDoctor) {
        items.push({
          price: await this.resolvePriceId(plan.lookupKeys.extraDoctor),
          quantity: extras,
        });
      }

      if (input.timing === "immediate") {
        // Upgrade: troca já, com proration. A clínica paga a diferença do que
        // resta do ciclo e ganha a capacidade nova na hora.
        const current = await this.stripe.subscriptions.retrieve(input.stripeSubId);
        await this.stripe.subscriptions.update(input.stripeSubId, {
          items: [
            // Remove os itens atuais e põe os novos: `deleted` no lugar de
            // omitir, porque omitir mantém o item antigo.
            ...current.items.data.map((i) => ({ id: i.id, deleted: true as const })),
            ...items,
          ],
          proration_behavior: "create_prorations",
        });
        return;
      }

      // Downgrade: agenda para a virada. Nada é cobrado nem creditado agora.
      const schedule = await this.stripe.subscriptionSchedules.create({
        from_subscription: input.stripeSubId,
      });
      const faseAtual = schedule.phases[0];
      if (!faseAtual) throw new PaymentError("Assinatura sem fase corrente no Stripe.");

      await this.stripe.subscriptionSchedules.update(schedule.id, {
        phases: [
          {
            // Fase corrente preservada até o fim do ciclo já pago.
            items: faseAtual.items.map((i) => ({
              price: typeof i.price === "string" ? i.price : i.price.id,
              quantity: i.quantity ?? 1,
            })),
            start_date: faseAtual.start_date,
            end_date: faseAtual.end_date,
          },
          // Fase nova sem `end_date`: vale daí em diante. `release` no fim
          // garante que, se um dia ela terminar, a assinatura seja liberada e
          // não cancelada — cancelar por efeito colateral de agendamento
          // seria o pior desfecho possível aqui.
          { items },
        ],
        end_behavior: "release",
      });
    } catch (error) {
      if (error instanceof PaymentError) throw error;
      throw new PaymentError("Falha ao trocar o plano.", { cause: error });
    }
  }

  /** Desfaz o downgrade agendado enquanto o ciclo não virou (1.3.2). */
  async cancelScheduledPlanChange(input: { stripeSubId: string }): Promise<void> {
    try {
      const sub = await this.stripe.subscriptions.retrieve(input.stripeSubId);
      const scheduleId =
        typeof sub.schedule === "string" ? sub.schedule : sub.schedule?.id;
      if (!scheduleId) return; // nada agendado: idempotente
      await this.stripe.subscriptionSchedules.release(scheduleId);
    } catch (error) {
      throw new PaymentError("Falha ao desfazer a troca agendada.", { cause: error });
    }
  }

  /**
   * Cancelamento no FIM DO CICLO PAGO (1.3.1b). Nunca imediato: cancelamento
   * com devolução é conversa de suporte, não autoatendimento — e a clínica
   * pagou até o dia X, então usa até lá.
   */
  async cancelAtPeriodEnd(input: { stripeSubId: string }): Promise<void> {
    try {
      await this.stripe.subscriptions.update(input.stripeSubId, {
        cancel_at_period_end: true,
      });
    } catch (error) {
      throw new PaymentError("Falha ao agendar o cancelamento.", { cause: error });
    }
  }

  /** Volta atrás no cancelamento agendado. */
  async resumeSubscription(input: { stripeSubId: string }): Promise<void> {
    try {
      await this.stripe.subscriptions.update(input.stripeSubId, {
        cancel_at_period_end: false,
      });
    } catch (error) {
      throw new PaymentError("Falha ao retomar a assinatura.", { cause: error });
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

  /**
   * Sincroniza o nº TOTAL de médicos:
   * - assinatura multi-plano: quantity do item "Profissional adicional" =
   *   max(0, total − inclusos), criando/removendo o item conforme 0↔n;
   * - assinatura legada (per-seat, sem lookup_key de plano): quantity do
   *   item único = total (comportamento antigo).
   */
  async syncQuantity(input: SyncQuantityInput): Promise<void> {
    try {
      const sub = await this.stripe.subscriptions.retrieve(input.stripeSubId);
      const parts = await classifyItems(sub, this.resolvePriceRef);

      if (!parts.plan) {
        // Legado per-seat: um item só, quantity = nº de médicos.
        const item = sub.items.data[0];
        if (!item) throw new PaymentError("Assinatura sem itens no Stripe.");
        if (item.quantity === input.quantity) return;
        await this.stripe.subscriptions.update(input.stripeSubId, {
          items: [{ id: item.id, quantity: input.quantity }],
          // proration padrão do Stripe: cobra/credita a diferença no ciclo.
        });
        return;
      }

      const planDef = PLANS[parts.plan.planId];
      const extras = Math.max(0, input.quantity - planDef.includedDoctors);

      if (parts.extraItem) {
        if (extras === 0) {
          await this.stripe.subscriptionItems.del(parts.extraItem.id, {
            proration_behavior: "create_prorations",
          });
        } else if (parts.extraItem.quantity !== extras) {
          await this.stripe.subscriptionItems.update(parts.extraItem.id, {
            quantity: extras,
            proration_behavior: "create_prorations",
          });
        }
        return;
      }

      if (extras > 0) {
        if (!planDef.lookupKeys.extraDoctor) {
          throw new PaymentError(
            `O plano ${planDef.name} não aceita médicos extras — faça upgrade.`,
          );
        }
        await this.stripe.subscriptionItems.create({
          subscription: input.stripeSubId,
          price: await this.resolvePriceId(planDef.lookupKeys.extraDoctor),
          quantity: extras,
          proration_behavior: "create_prorations",
        });
      }
    } catch (error) {
      if (error instanceof PaymentError) throw error;
      throw new PaymentError("Falha ao sincronizar o nº de médicos.", { cause: error });
    }
  }

  /* ── normalização de eventos ─────────────────────────────────────────── */

  private async normalizeEvent(event: Stripe.Event): Promise<BillingWebhookEvent> {
    const empty: BillingWebhookEvent = {
      id: event.id,
      criadoEm: new Date(event.created * 1000),
      type: event.type,
      tenantId: null,
      subscription: null,
      cobranca: null,
    };
    if (!HANDLED_EVENTS.has(event.type)) return empty;

    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.mode !== "subscription" || !session.subscription) return empty;
      const sub = await this.retrieveSubscription(session.subscription);
      return {
        id: event.id,
        criadoEm: new Date(event.created * 1000),
        type: event.type,
        tenantId: session.metadata?.tenantId ?? sub.metadata?.tenantId ?? null,
        subscription: await snapshotFromSubscription(sub, this.resolvePriceRef),
        cobranca: null,
      };
    }

    if (event.type === "checkout.session.expired") {
      // Sem assinatura criada — o handler usa o tenantId para limpar a linha
      // INCOMPLETE órfã do startCheckout.
      const session = event.data.object as Stripe.Checkout.Session;
      return {
        id: event.id,
        criadoEm: new Date(event.created * 1000),
        type: event.type,
        tenantId: session.metadata?.tenantId ?? null,
        subscription: null,
        cobranca: null,
      };
    }

    if (event.type === "invoice.payment_failed" || event.type === "invoice.payment_succeeded") {
      const invoice = event.data.object as Stripe.Invoice;
      const subId = subscriptionIdFromInvoice(invoice);
      if (!subId) return empty;
      // Snapshot LIVE (não o payload): após a falha/recuperação o status
      // corrente já reflete a verdade — e reentregas ficam idempotentes.
      const sub = await this.retrieveSubscription(subId);
      return {
        id: event.id,
        criadoEm: new Date(event.created * 1000),
        type: event.type,
        tenantId: sub.metadata?.tenantId ?? null,
        subscription: await snapshotFromSubscription(sub, this.resolvePriceRef),
        /*
         * ⚠️ A COBRANÇA SAI DO PAYLOAD, E A ASSINATURA SAI DO LIVE. Os dois
         * juntos, de propósito, e a diferença é a razão de o sprint 14 existir.
         *
         * O snapshot da assinatura precisa ser o estado CORRENTE (é estado). A
         * cobrança é um FATO datado: ler o estado atual da fatura para descrever
         * uma tentativa que falhou há três dias devolveria `paid`, e a linha que
         * explica os dois lançamentos no cartão do cliente sumiria.
         */
        /*
         * ⚠️ A RECUSA EXIGE UMA LEITURA A MAIS, E SÓ NA FALHA. Ver
         * `motivoDaRecusa` — o payload da fatura NÃO carrega o motivo do
         * cartão ter sido recusado.
         */
        cobranca: chargeFactFromInvoice(
          invoice,
          event.type,
          event.type === "invoice.payment_failed" ? await this.motivoDaRecusa(invoice) : null,
        ),
      };
    }

    /*
     * ESTORNO (D74). O objeto é um `charge` e não carrega tenant — ele se
     * descobre subindo: charge → invoice → subscription → metadata. São duas
     * leituras a mais, e elas só acontecem em estorno, que é raro por natureza.
     *
     * Sem fatura não há como saber de quem é o estorno, e inventar seria pior
     * que perder: cai em `empty` e o handler ignora.
     */
    if (event.type === "charge.refunded") {
      const charge = event.data.object as Stripe.Charge;
      const invoiceId = await this.invoiceIdFromCharge(charge);
      if (!invoiceId) return empty;

      const invoice = await this.retrieveInvoice(invoiceId);
      const subId = subscriptionIdFromInvoice(invoice);
      if (!subId) return empty;
      const sub = await this.retrieveSubscription(subId);

      return {
        id: event.id,
        criadoEm: new Date(event.created * 1000),
        type: event.type,
        tenantId: sub.metadata?.tenantId ?? null,
        /*
         * ⚠️ `subscription: null` DE PROPÓSITO. Estorno não muda assinatura, e
         * mandar um snapshot aqui faria o handler carimbar `lastStripeEventAt`
         * com o relógio de um evento que não fala de estado — o que faria o
         * PRÓXIMO evento de assinatura ser descartado como "velho" pela guarda
         * do B117. O sprint ganharia o estorno e perderia uma troca de plano.
         */
        subscription: null,
        cobranca: chargeFactFromRefund(charge, invoice),
      };
    }

    // customer.subscription.created | updated | deleted | trial_will_end
    const sub = event.data.object as Stripe.Subscription;
    return {
      id: event.id,
      criadoEm: new Date(event.created * 1000),
      type: event.type,
      tenantId: sub.metadata?.tenantId ?? null,
      subscription: await snapshotFromSubscription(sub, this.resolvePriceRef),
      cobranca: null,
    };
  }

  /**
   * POR QUE O CARTÃO FOI RECUSADO — e por que isso custa uma leitura a mais.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠️ ACHADO 🔴 DO `evaluator` (15/08/2026). A PRIMEIRA VERSÃO LIA O CAMPO ERRADO.
   *
   * Ela usava `invoice.last_finalization_error`, e o SDK é explícito sobre o que
   * esse campo é: *"o erro encontrado na tentativa anterior de FINALIZAR a
   * fatura — limpo quando a fatura finaliza com sucesso"*. Recusa de cartão não
   * é falha de finalização: a fatura de assinatura **finaliza bem** e só então a
   * cobrança é tentada. Em `invoice.payment_failed` aquele campo vem NULO.
   *
   * Consequência do defeito, se tivesse ido a produção: toda tentativa recusada
   * mostraria "O Stripe não informou o motivo da recusa", o código cru nunca
   * seria guardado, e o mapa `MOTIVO_DE_RECUSA` (21 entradas) mais o insumo do
   * sprint 15 virariam código morto. Os acceptance criteria 1 e 13 ficariam
   * verdes em teste e MUDOS em produção.
   *
   * ⚠️ E os 19 testes não pegaram porque a FIXTURE foi escrita a partir da mesma
   * crença errada do código. Teste que constrói o payload à mão confirma a
   * SUPOSIÇÃO de quem o escreveu, não o comportamento do Stripe. É por isso que
   * a fixture de `stripe-cobranca.test.ts` agora carrega as duas formas.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * O CAMINHO CERTO, E O CUSTO DELE
   *
   * O motivo mora em `PaymentIntent.last_payment_error` (`decline_code`, `code`,
   * `message`), e o PaymentIntent não vem expandido no payload do webhook — só o
   * id. Então é UMA leitura a mais, e ela acontece **somente em
   * `invoice.payment_failed`**: sucesso não tem motivo de recusa, e falha é rara
   * por natureza. Mesma forma da leitura que o estorno já faz.
   *
   * ⚠️ FALHAR AQUI NÃO PODE CUSTAR A LINHA. Se a leitura do PaymentIntent cair,
   * a cobrança ainda tem de ser gravada — perder o MOTIVO degrada a tela (ela
   * diz que o Stripe não informou); perder a LINHA apaga o fato de que houve
   * tentativa, e é ela que explica o lançamento que o cliente está vendo no
   * cartão. Por isso o `catch` devolve o que der: o `last_finalization_error`,
   * que continua sendo o campo certo quando a falha foi mesmo de finalização
   * (erro de imposto, dado fiscal faltando), ou nada.
   */
  private async motivoDaRecusa(invoice: Stripe.Invoice): Promise<RecusaDoStripe | null> {
    const daFinalizacao = finalizationErrorOf(invoice);
    const pi = paymentIntentIdFromInvoice(invoice);
    if (!pi) return daFinalizacao;

    try {
      const intent = await this.stripe.paymentIntents.retrieve(pi);
      const erro = intent.last_payment_error;
      if (!erro) return daFinalizacao;
      return {
        // `decline_code` é mais específico que `code` (`insufficient_funds` vs.
        // `card_declined`), e é ele que muda a conversa com o cliente.
        code: erro.decline_code ?? erro.code ?? null,
        message: erro.message ?? null,
        /** O `ch_...` da tentativa — o payload da fatura recusada não o traz. */
        chargeId: idDe(intent.latest_charge),
      };
    } catch {
      /*
       * Sem `captureIssue` aqui de propósito: `packages/core` é a camada
       * portável e não conhece observabilidade. Quem perde é a FRASE, não o
       * fato — e a tela já sabe dizer que não soube o motivo.
       */
      return daFinalizacao;
    }
  }

  private async retrieveInvoice(id: string): Promise<Stripe.Invoice> {
    try {
      return await this.stripe.invoices.retrieve(id);
    } catch (error) {
      throw new PaymentError("Falha ao carregar a fatura no Stripe.", { cause: error });
    }
  }

  /**
   * De qual FATURA é este estorno.
   *
   * ⚠️ `charge.invoice` NÃO EXISTE MAIS na versão de API deste SDK (22.x). O
   * caminho atual é ao contrário: a `InvoicePayment` é que aponta para os dois
   * lados, e se consulta pelo `payment_intent`. Sem isto, o estorno chegaria sem
   * fatura, o `charge.refunded` cairia em `empty`, e a D74 existiria só no texto
   * da SPEC — que é justamente a classe de defeito que este sprint fechou (a
   * feature apagada da tela sem nada ficar vermelho).
   *
   * A forma legada continua aceita primeiro, como em `subscriptionIdFromInvoice`:
   * payload gravado antes do bump de API ainda a carrega.
   */
  private async invoiceIdFromCharge(charge: Stripe.Charge): Promise<string | null> {
    const legacy = (charge as Stripe.Charge & { invoice?: string | { id: string } | null }).invoice;
    if (legacy) return typeof legacy === "string" ? legacy : legacy.id;

    const pi =
      typeof charge.payment_intent === "string"
        ? charge.payment_intent
        : (charge.payment_intent?.id ?? null);
    if (!pi) return null;

    try {
      const pagamentos = await this.stripe.invoicePayments.list({
        payment: { type: "payment_intent", payment_intent: pi },
        limit: 1,
      });
      const invoice = pagamentos.data[0]?.invoice;
      if (!invoice) return null;
      return typeof invoice === "string" ? invoice : invoice.id;
    } catch (error) {
      throw new PaymentError("Falha ao ligar o estorno à fatura no Stripe.", { cause: error });
    }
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

/* ── O FATO DE COBRANÇA (Sprint 14) ───────────────────────────────────────── */

/**
 * O PERÍODO DE SERVIÇO da fatura — a âncora da duplicata entre faturas.
 *
 * Mesma extração que a importação de receita do sprint 9 já faz
 * (`listarFaturasPagas`): a primeira linha da fatura. Não é leitura nova nem
 * permissão nova; o dado já vem no payload do webhook.
 *
 * Fatura sem período (avulsa, ajuste manual) devolve `null` nos dois — e o
 * classificador simplesmente não aplica a regra de sobreposição a ela, em vez de
 * cair numa heurística de valor.
 */
function servicePeriodOf(invoice: Stripe.Invoice): {
  periodStart: Date | null;
  periodEnd: Date | null;
} {
  const periodo = invoice.lines?.data?.[0]?.period;
  if (!periodo?.start) return { periodStart: null, periodEnd: null };
  return {
    periodStart: new Date(periodo.start * 1000),
    periodEnd: new Date((periodo.end ?? periodo.start) * 1000),
  };
}

/**
 * O `ch_...` da fatura. O Stripe mudou o caminho entre versões de API e o campo
 * é expansível, então nenhuma das formas está garantida — aceita as três e
 * devolve `null` quando não achar.
 *
 * Ele NÃO é a chave de nada: serve para o estorno reencontrar a cobrança que
 * devolveu quando o evento do estorno chega sem a fatura.
 */
function chargeIdFromInvoice(invoice: Stripe.Invoice): string | null {
  const legacy = (invoice as Stripe.Invoice & { charge?: string | { id: string } | null }).charge;
  if (legacy) return idDe(legacy);
  const pagamento = pagamentoDaFatura(invoice)?.charge;
  return pagamento ? idDe(pagamento) : null;
}

/** Id de um campo que o Stripe alterna entre string e objeto expandido. */
function idDe(ref: string | { id: string } | null | undefined): string | null {
  if (!ref) return null;
  return typeof ref === "string" ? ref : ref.id;
}

/** O primeiro `InvoicePayment` do payload — onde moram o charge e o PI. */
function pagamentoDaFatura(
  invoice: Stripe.Invoice,
): { charge?: string | { id: string } | null; payment_intent?: string | { id: string } | null } | null {
  return (
    (
      invoice as Stripe.Invoice & {
        payments?: {
          data?: {
            payment?: {
              charge?: string | { id: string } | null;
              payment_intent?: string | { id: string } | null;
            };
          }[];
        };
      }
    ).payments?.data?.[0]?.payment ?? null
  );
}

/**
 * O PaymentIntent da fatura. Formato atual (`payments[].payment.payment_intent`)
 * e o legado (`invoice.payment_intent`), na mesma disciplina do
 * `subscriptionIdFromInvoice`.
 */
function paymentIntentIdFromInvoice(invoice: Stripe.Invoice): string | null {
  const legacy = (
    invoice as Stripe.Invoice & { payment_intent?: string | { id: string } | null }
  ).payment_intent;
  if (legacy) return idDe(legacy);
  return idDe(pagamentoDaFatura(invoice)?.payment_intent);
}

/** A recusa já normalizada, venha ela do PaymentIntent ou da finalização. */
interface RecusaDoStripe {
  code: string | null;
  message: string | null;
  /** `ch_...` da tentativa, quando o PaymentIntent o entrega. */
  chargeId?: string | null;
}

/**
 * O erro de FINALIZAÇÃO da fatura — imposto, dado fiscal faltando, etc.
 *
 * ⚠️ Ele NÃO é a recusa do cartão (foi confundir os dois que gerou o 🔴 do
 * `evaluator`), mas continua sendo um motivo de falha legítimo e é o único que
 * existe quando a fatura nem chegou a ser cobrada. Fica como retaguarda.
 */
function finalizationErrorOf(invoice: Stripe.Invoice): RecusaDoStripe | null {
  const e = (
    invoice as Stripe.Invoice & {
      last_finalization_error?: { code?: string; decline_code?: string; message?: string } | null;
    }
  ).last_finalization_error;
  if (!e) return null;
  return { code: e.decline_code ?? e.code ?? null, message: e.message ?? null };
}

/**
 * A cobrança que um `invoice.payment_*` carrega.
 *
 * ⚠️ SUCESSO E FALHA LEEM CAMPOS DIFERENTES, e trocar os dois é silencioso.
 * `amount_paid` é o que ENTROU; numa fatura recusada ele é zero, e uma tentativa
 * recusada registrada com valor zero na tela responde "não foi cobrado nada" a
 * quem está vendo uma autorização de R$ 249 pendente no cartão. Na falha o
 * número certo é o que se TENTOU cobrar (`amount_due`).
 */
function chargeFactFromInvoice(
  invoice: Stripe.Invoice,
  tipo: "invoice.payment_succeeded" | "invoice.payment_failed",
  /**
   * A recusa JÁ RESOLVIDA por `motivoDaRecusa` — que é assíncrona, porque o
   * motivo mora no PaymentIntent e ele não vem no payload. `null` no sucesso.
   */
  recusa: RecusaDoStripe | null,
): BillingChargeFact {
  const sucesso = tipo === "invoice.payment_succeeded";
  const { periodStart, periodEnd } = servicePeriodOf(invoice);

  /*
   * ⚠️ OS `??` NÃO SÃO DESLEIXO — SÃO A ESCOLHA DE NÃO PERDER O EVENTO INTEIRO.
   *
   * Este fato é montado dentro do `parseWebhook`, e o resultado passa por um
   * `BillingWebhookEventSchema.parse`. Um campo ausente num payload atípico
   * (fatura de ajuste, bump de API que renomeia um campo) faria o Zod LANÇAR —
   * e aí não se perde só a linha de cobrança: se perde o evento todo, incluindo
   * o snapshot da assinatura, que é o que decide acesso ao produto.
   *
   * Trocar um valor por `0`/`brl` degrada UMA linha da tela de cobrança.
   * Derrubar o parse degrada o gate de acesso da clínica. A escolha não é dura.
   */
  return {
    kind: sucesso ? "SUCESSO" : "FALHA",
    amountCents: (sucesso ? invoice.amount_paid : invoice.amount_due) ?? 0,
    currency: invoice.currency ?? "brl",
    stripeInvoiceId: invoice.id ?? null,
    /*
     * ⚠️ O `ch_...` da FALHA só existe no PaymentIntent. Numa fatura recusada o
     * payload não traz charge nenhum — e é por ele que o estorno reencontra a
     * cobrança quando o evento do estorno chega sem a fatura.
     */
    stripeChargeId: chargeIdFromInvoice(invoice) ?? recusa?.chargeId ?? null,
    periodStart,
    periodEnd,
    failureCode: sucesso ? null : (recusa?.code ?? null),
    failureMessage: sucesso ? null : (recusa?.message ?? null),
  };
}

/**
 * O estorno (D74), a partir de `charge.refunded`.
 *
 * ⚠️ `amount_refunded` É CUMULATIVO, E ESSA É A ARMADILHA DESTE EVENTO. Dois
 * estornos parciais disparam DOIS `charge.refunded`, e o segundo traz a SOMA dos
 * dois. Gravar esse número nas duas linhas contaria o primeiro estorno duas
 * vezes — e o saldo da duplicata passaria a dizer "já devolvemos" com dinheiro
 * do cliente ainda parado aqui.
 *
 * Por isso o valor sai do estorno MAIS RECENTE da lista (o Stripe a devolve do
 * mais novo para o mais antigo). O cumulativo fica como último recurso, para o
 * caso de a lista não vir no payload — e aí o erro é sobrestimar a devolução,
 * que empurra o painel para "confira no Stripe" em vez de para "estorne de novo".
 */
function chargeFactFromRefund(charge: Stripe.Charge, invoice: Stripe.Invoice): BillingChargeFact {
  const ultimo = charge.refunds?.data?.[0];
  const { periodStart, periodEnd } = servicePeriodOf(invoice);

  return {
    kind: "ESTORNO",
    amountCents: ultimo?.amount ?? charge.amount_refunded ?? 0,
    currency: charge.currency ?? "brl",
    stripeInvoiceId: invoice.id ?? null,
    stripeChargeId: charge.id,
    periodStart,
    periodEnd,
    failureCode: null,
    failureMessage: null,
  };
}

/**
 * Classifica os itens da assinatura em plano × extras (D9.2).
 *
 * - Item de PLANO: resolvido por `stripePriceId` via `resolvePriceRef`, que
 *   busca ATIVAS **e** INATIVAS no catálogo — é o que mantém uma assinatura
 *   grandfathered (Price antigo, `active:false`) classificando certo.
 * - Item EXTRA ("Profissional adicional"): continua por `lookup_key`
 *   (`planFromLookupKey`, `kind:"extra"`) — o extra não vive em `PlanPricing`.
 */
async function classifyItems(
  sub: Stripe.Subscription,
  resolvePriceRef: ResolvePriceRef,
): Promise<{
  plan: { planId: PlanId; interval: BillingInterval } | null;
  planItem: Stripe.SubscriptionItem | null;
  extraItem: Stripe.SubscriptionItem | null;
}> {
  let plan: { planId: PlanId; interval: BillingInterval } | null = null;
  let planItem: Stripe.SubscriptionItem | null = null;
  let extraItem: Stripe.SubscriptionItem | null = null;

  for (const item of sub.items?.data ?? []) {
    const priceId = item.price?.id;
    const ref = priceId ? await resolvePriceRef(priceId) : null;
    if (ref) {
      plan = { planId: ref.planId, interval: ref.interval };
      planItem = item;
      continue;
    }
    // Não é plano do catálogo: pode ser o item de médico extra (por lookup_key).
    if (planFromLookupKey(item.price?.lookup_key)?.kind === "extra") {
      extraItem = item;
    }
  }
  return { plan, planItem, extraItem };
}

export async function snapshotFromSubscription(
  sub: Stripe.Subscription,
  resolvePriceRef: ResolvePriceRef,
): Promise<BillingSubscriptionSnapshot> {
  const { plan, planItem, extraItem } = await classifyItems(sub, resolvePriceRef);
  const firstItem = sub.items?.data?.[0];

  // Nº de médicos pagos: plano novo = inclusos + extras; legado = quantity
  // do item único (per-seat antigo).
  const quantity = plan
    ? PLANS[plan.planId].includedDoctors + (extraItem?.quantity ?? 0)
    : firstItem?.quantity && firstItem.quantity > 0
      ? firstItem.quantity
      : null;

  return {
    stripeCustomerId: customerIdOf(sub.customer),
    stripeSubId: sub.id,
    status: mapStripeStatus(sub.status),
    priceId: (planItem ?? firstItem)?.price?.id ?? null,
    quantity,
    currentPeriodEnd: currentPeriodEndOf(sub),
    plan: plan?.planId ?? null,
    billingInterval: plan?.interval ?? null,
    extraSeatItemId: extraItem?.id ?? null,
    // Cancelamento agendado (Épico 21, 1.3.1b): o webhook é a fonte da
    // verdade, então o estado vem do Stripe e a UI só lê.
    cancelAtPeriodEnd: sub.cancel_at_period_end ?? false,
  };
}
