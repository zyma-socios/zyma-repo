import { z } from "zod";
import { TenantIdSchema } from "./common";

/**
 * Billing (Stripe) — M3. A assinatura é POR CLÍNICA (tenant), cobrada por
 * seat: quantity = nº de usuários com papel MEDICO ativos.
 *
 * INCOMPLETE = customer criado mas checkout não concluído (estado local,
 * pré-assinatura). Os demais espelham o ciclo de vida no Stripe.
 */
export const SubscriptionStatusSchema = z.enum([
  "INCOMPLETE",
  "TRIALING",
  "ACTIVE",
  "PAST_DUE",
  "CANCELED",
]);
export type SubscriptionStatus = z.infer<typeof SubscriptionStatusSchema>;

export const SUBSCRIPTION_STATUS_LABEL: Record<SubscriptionStatus, string> = {
  INCOMPLETE: "Assinatura pendente",
  TRIALING: "Período de teste",
  ACTIVE: "Ativa",
  PAST_DUE: "Pagamento pendente",
  CANCELED: "Cancelada",
};

/** Status que liberam o app no gating (arquitetura §10). */
export const ACTIVE_SUBSCRIPTION_STATUSES: readonly SubscriptionStatus[] = [
  "TRIALING",
  "ACTIVE",
];

export function isSubscriptionActive(status: SubscriptionStatus | null | undefined): boolean {
  return !!status && ACTIVE_SUBSCRIPTION_STATUSES.includes(status);
}

/** Preço por seat em centavos (R$ 249,00 por médico/mês) — para exibição. */
export const SEAT_PRICE_CENTS = 24900;

/**
 * Snapshot normalizado da assinatura extraído de um evento de webhook.
 * O adapter (Stripe) resolve tudo — o route handler só persiste.
 */
export const BillingSubscriptionSnapshotSchema = z.object({
  stripeCustomerId: z.string().min(1),
  stripeSubId: z.string().min(1),
  status: SubscriptionStatusSchema,
  priceId: z.string().nullable(),
  quantity: z.number().int().min(1).nullable(),
  currentPeriodEnd: z.date().nullable(),
});
export type BillingSubscriptionSnapshot = z.infer<typeof BillingSubscriptionSnapshotSchema>;

export const BillingWebhookEventSchema = z.object({
  /** event.id do Stripe — chave da idempotência (StripeEvent). */
  id: z.string().min(1),
  type: z.string().min(1),
  /** tenantId do metadata (checkout/subscription). null = evento ignorável. */
  tenantId: TenantIdSchema.nullable(),
  /** null quando o evento não carrega assinatura (ex.: tipos não tratados). */
  subscription: BillingSubscriptionSnapshotSchema.nullable(),
});
export type BillingWebhookEvent = z.infer<typeof BillingWebhookEventSchema>;
