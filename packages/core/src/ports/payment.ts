import type {
  BillingInterval,
  BillingWebhookEvent,
  PlanId,
} from "@repo/contracts";

export interface CreateCheckoutInput {
  tenantId: string;
  /** Customer existente da clínica — quando ausente, o adapter cria um. */
  customerId?: string;
  /** Usados só na criação do customer (1º checkout da clínica). */
  customerEmail?: string;
  clinicName?: string;
  /** Plano escolhido + intervalo (mensal/anual) — prices por lookup_key. */
  planId: PlanId;
  interval: BillingInterval;
  /** Nº TOTAL de médicos da clínica; extras além dos inclusos viram item. */
  doctorCount: number;
  trialDays: number;
  successUrl: string;
  cancelUrl: string;
}

export interface CreatePortalSessionInput {
  customerId: string;
  returnUrl: string;
}

export interface ParseWebhookInput {
  rawBody: string;
  signature: string;
}

export interface SyncQuantityInput {
  stripeSubId: string;
  /** Nº TOTAL de médicos (o adapter converte em quantity do item de extras). */
  quantity: number;
}

/**
 * Port de cobrança recorrente (arquitetura §6/§10). Adapter MVP: Stripe.
 * `parseWebhook` verifica a assinatura E normaliza o evento — o route handler
 * só persiste o snapshot devolvido.
 */
export interface PaymentPort {
  /** Cria a sessão de Checkout; cria o customer quando `customerId` falta. */
  createCheckout(input: CreateCheckoutInput): Promise<{ url: string; customerId: string }>;
  /** Sessão do Customer Portal (gestão de cartão/cancelamento no Stripe). */
  createPortalSession(input: CreatePortalSessionInput): Promise<{ url: string }>;
  /** Verifica assinatura do webhook e devolve o evento normalizado. */
  parseWebhook(input: ParseWebhookInput): Promise<BillingWebhookEvent>;
  /** Sincroniza o nº de médicos na assinatura do provedor (item de extras). */
  syncQuantity(input: SyncQuantityInput): Promise<void>;
  /**
   * Troca de plano (Épico 21, 1.3.2). `timing: "immediate"` aplica agora com
   * proration (upgrade); `"end_of_cycle"` AGENDA para a virada do ciclo pago
   * (downgrade) — a clínica já pagou até lá, então usa até lá.
   */
  changePlan(input: ChangePlanInput): Promise<void>;
  /** Desfaz um downgrade agendado que ainda não virou o ciclo. */
  cancelScheduledPlanChange(input: { stripeSubId: string }): Promise<void>;
  /** Cancelamento no fim do ciclo pago (nunca imediato — 1.3.1b). */
  cancelAtPeriodEnd(input: { stripeSubId: string }): Promise<void>;
  /** Desfaz o cancelamento agendado. */
  resumeSubscription(input: { stripeSubId: string }): Promise<void>;
}

export interface ChangePlanInput {
  stripeSubId: string;
  planId: PlanId;
  interval: BillingInterval;
  /** Nº de profissionais que a clínica terá DEPOIS da troca. */
  doctorCount: number;
  timing: "immediate" | "end_of_cycle";
}
