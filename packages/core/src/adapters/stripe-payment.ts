import Stripe from "stripe";
import {
  BillingWebhookEventSchema,
  PLANS,
  planFromLookupKey,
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

/** Eventos que alteram a Subscription local ou disparam side effects. */
const HANDLED_EVENTS = new Set([
  "checkout.session.completed",
  "checkout.session.expired",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.trial_will_end",
  "invoice.payment_failed",
  "invoice.payment_succeeded",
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
