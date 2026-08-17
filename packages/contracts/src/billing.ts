import { z } from "zod";
import { TenantIdSchema } from "./common";
import { mesNoFusoDoNegocio } from "./fuso";
import { BillingChargeFactSchema } from "./tenant-charge";

/**
 * Billing (Stripe) — M3 + Épico 2 (planos). A assinatura é POR CLÍNICA
 * (tenant) num de 3 planos (Solo/Clínica/Pro); médicos além dos inclusos
 * entram como item adicional "Profissional adicional".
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

/**
 * Diz se a clínica ainda não passou pelo checkout — sem assinatura
 * (`undefined`/`null`) ou com `INCOMPLETE`. É a janela em que o criador é o
 * primeiro assento e não existe plano: o teto de profissionais não pode se
 * aplicar a ele. Assim que a assinatura passa a existir, o teto volta a valer.
 */
export function isPreCheckout(status: SubscriptionStatus | null | undefined): boolean {
  return !status || status === "INCOMPLETE";
}

/* ── Escolha da clínica da sessão no login (B4) ──────────────────────── */

/**
 * Um vínculo do usuário anotado com o que decide a clínica ativa no login.
 * `seatActive` = assento não desativado por downgrade (Épico 21, 1.3.5);
 * `subscriptionActive` = a assinatura da clínica libera o app. Eixos
 * INDEPENDENTES: dá para ter assento ativo numa clínica com assinatura bloqueada.
 */
export interface SessionOrgCandidate {
  organizationId: string;
  seatActive: boolean;
  subscriptionActive: boolean;
}

/**
 * Qual clínica abrir no login (B4). Recebe os vínculos JÁ ordenados por
 * `createdAt asc` e prefere, em ordem:
 *   1. assento ativo E assinatura ativa — entra e o app abre direto;
 *   2. assento ativo — entra (pode cair no gate de cobrança, mas é onde trabalha);
 *   3. qualquer vínculo — sem assento em lugar nenhum, /acesso-suspenso decide.
 *
 * Antes o login pegava o assento ativo MAIS ANTIGO sem olhar a assinatura: quem
 * tinha uma clínica bloqueada (antiga) e uma ativa (nova) caía sempre na
 * bloqueada, e deslogar não resolvia — voltava para o mesmo beco. A camada 1 é
 * a saída do loop. Devolve `undefined` quando não há vínculo nenhum.
 */
export function pickSessionOrganization(
  candidates: readonly SessionOrgCandidate[],
): string | undefined {
  return (
    candidates.find((c) => c.seatActive && c.subscriptionActive)?.organizationId ??
    candidates.find((c) => c.seatActive)?.organizationId ??
    candidates[0]?.organizationId
  );
}

/* ── Planos (02-regras-de-negocio.md §1.2 — FONTE ÚNICA de preço/limite) ── */

export const PlanIdSchema = z.enum(["SOLO", "CLINICA", "PRO"]);
export type PlanId = z.infer<typeof PlanIdSchema>;

export const BillingIntervalSchema = z.enum(["month", "year"]);
export type BillingInterval = z.infer<typeof BillingIntervalSchema>;

export interface PlanDef {
  name: string;
  /** Preço mensal/anual do plano em centavos (BRL). Anual = 2 meses grátis. */
  monthlyCents: number;
  annualCents: number;
  /** Médicos inclusos no preço base. */
  includedDoctors: number;
  /** Preço do médico extra POR MÊS (centavos); null = plano não aceita extra. */
  extraDoctorCents: number | null;
  /** Teto de médicos do plano; null = sem teto (Pro 10+ → vendas). */
  maxDoctors: number | null;
  freeSecretaries: number | "unlimited";
  /** Franquia de consultas com IA por mês (pool da clínica); "unlimited" no Pro. */
  aiConsultsPerMonth: number | "unlimited";
  /** lookup_keys estáveis no Stripe (scripts/stripe-setup.mjs cria por eles). */
  lookupKeys: {
    monthly: string;
    annual: string;
    /** Price do item "Profissional adicional" (licensed, mensal). */
    extraDoctor: string | null;
  };
}

export const PLANS: Record<PlanId, PlanDef> = {
  SOLO: {
    name: "Solo",
    monthlyCents: 14900,
    annualCents: 149000,
    includedDoctors: 1,
    extraDoctorCents: null,
    maxDoctors: 1,
    freeSecretaries: 1,
    aiConsultsPerMonth: 50,
    lookupKeys: {
      monthly: "zyma_solo_monthly_brl",
      annual: "zyma_solo_annual_brl",
      extraDoctor: null,
    },
  },
  CLINICA: {
    name: "Clínica",
    monthlyCents: 44900,
    annualCents: 449000,
    includedDoctors: 3,
    extraDoctorCents: 12900,
    maxDoctors: 10,
    freeSecretaries: "unlimited",
    aiConsultsPerMonth: 200,
    lookupKeys: {
      monthly: "zyma_clinica_monthly_brl",
      annual: "zyma_clinica_annual_brl",
      extraDoctor: "zyma_extra_doctor_clinica_brl",
    },
  },
  PRO: {
    name: "Pro",
    monthlyCents: 89900,
    annualCents: 899000,
    includedDoctors: 6,
    extraDoctorCents: 11900,
    maxDoctors: null,
    freeSecretaries: "unlimited",
    aiConsultsPerMonth: "unlimited",
    lookupKeys: {
      monthly: "zyma_pro_monthly_brl",
      annual: "zyma_pro_annual_brl",
      extraDoctor: "zyma_extra_doctor_pro_brl",
    },
  },
};

export const PLAN_IDS: readonly PlanId[] = ["SOLO", "CLINICA", "PRO"];

export function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  });
}

/** Que price é esse? Resolve pelo lookup_key (plano+intervalo OU extra). */
export function planFromLookupKey(
  lookupKey: string | null | undefined,
):
  | { kind: "plan"; planId: PlanId; interval: BillingInterval }
  | { kind: "extra"; planId: PlanId }
  | null {
  if (!lookupKey) return null;
  for (const planId of PLAN_IDS) {
    const keys = PLANS[planId].lookupKeys;
    if (lookupKey === keys.monthly) return { kind: "plan", planId, interval: "month" };
    if (lookupKey === keys.annual) return { kind: "plan", planId, interval: "year" };
    if (keys.extraDoctor && lookupKey === keys.extraDoctor) {
      return { kind: "extra", planId };
    }
  }
  return null;
}

/** Entrada do checkout com escolha de plano (form da tela de cobrança). */
export const StartCheckoutSchema = z.object({
  planId: PlanIdSchema,
  interval: BillingIntervalSchema,
});
export type StartCheckoutInput = z.infer<typeof StartCheckoutSchema>;

/**
 * Query de plano vinda do site (Épico 10): `?plano=CLINICA&intervalo=anual`
 * atravessa signup → onboarding → cobrança, que pré-seleciona o PlanPicker.
 */
export const PlanQuerySchema = z.object({
  plano: PlanIdSchema,
  intervalo: z.enum(["mensal", "anual"]),
});

/** Parse tolerante da query (param ausente/ruim = null, sem erro). */
export function parsePlanQuery(params: {
  plano?: string | null;
  intervalo?: string | null;
}): { planId: PlanId; interval: BillingInterval } | null {
  const parsed = PlanQuerySchema.safeParse({
    plano: params.plano ?? undefined,
    intervalo: params.intervalo ?? undefined,
  });
  if (!parsed.success) return null;
  return {
    planId: parsed.data.plano,
    interval: parsed.data.intervalo === "anual" ? "year" : "month",
  };
}

/** Reconstrói a query (`plano=...&intervalo=...`) para repasse entre rotas. */
export function planQueryString(params: {
  plano?: string | null;
  intervalo?: string | null;
}): string | null {
  const parsed = PlanQuerySchema.safeParse({
    plano: params.plano ?? undefined,
    intervalo: params.intervalo ?? undefined,
  });
  if (!parsed.success) return null;
  return `plano=${parsed.data.plano}&intervalo=${parsed.data.intervalo}`;
}

/* ── Snapshot do webhook ─────────────────────────────────────────────── */

/**
 * Snapshot normalizado da assinatura extraído de um evento de webhook.
 * O adapter (Stripe) resolve tudo — o route handler só persiste.
 * `quantity` = nº de médicos pagos (inclusos + extras; legado per-seat usa a
 * quantity do item único).
 */
export const BillingSubscriptionSnapshotSchema = z.object({
  stripeCustomerId: z.string().min(1),
  stripeSubId: z.string().min(1),
  status: SubscriptionStatusSchema,
  priceId: z.string().nullable(),
  quantity: z.number().int().min(1).nullable(),
  currentPeriodEnd: z.date().nullable(),
  plan: PlanIdSchema.nullable(),
  billingInterval: BillingIntervalSchema.nullable(),
  /** id do subscription item "Profissional adicional" (quando existir). */
  extraSeatItemId: z.string().nullable(),
  /** Cancelamento agendado para o fim do ciclo (Épico 21, 1.3.1b). */
  cancelAtPeriodEnd: z.boolean().default(false),
});
export type BillingSubscriptionSnapshot = z.infer<typeof BillingSubscriptionSnapshotSchema>;

export const BillingWebhookEventSchema = z.object({
  /** event.id do Stripe — chave da idempotência (StripeEvent). */
  id: z.string().min(1),
  type: z.string().min(1),
  /**
   * Quando o fato aconteceu NO STRIPE (`event.created`), não quando chegou aqui.
   *
   * A diferença deixou de ser acadêmica no sprint 10: o Stripe reentrega por até
   * três dias, e a linha do tempo do cliente ordena e data os eventos pelo FATO.
   * Usar a hora do processamento faria um evento de terça aparecer como de
   * sexta — errado na data e, pior, fora de ordem em relação ao que veio depois.
   */
  criadoEm: z.date(),
  /** tenantId do metadata (checkout/subscription). null = evento ignorável. */
  tenantId: TenantIdSchema.nullable(),
  /** null quando o evento não carrega assinatura (ex.: checkout expirado). */
  subscription: BillingSubscriptionSnapshotSchema.nullable(),
  /**
   * O FATO de cobrança que o evento carrega (Sprint 14, D72). `null` na maioria
   * dos tipos — só `invoice.payment_*` e `charge.refunded` movem dinheiro.
   *
   * ⚠️ CAMPO IRMÃO DE `subscription`, NÃO FILHO. Um evento pode ter cobrança e
   * NÃO ter assinatura utilizável (é o caso do estorno, cujo objeto é um
   * `charge`), e o handler precisa gravar a cobrança mesmo assim. Aninhar isto
   * dentro de `subscription` faria a linha se perder exatamente nos eventos que
   * o sprint existe para registrar.
   */
  cobranca: BillingChargeFactSchema.nullable().default(null),
});
export type BillingWebhookEvent = z.infer<typeof BillingWebhookEventSchema>;

/* ── Franquia de IA (UsageCounter) ───────────────────────────────────── */

/** kind do UsageCounter que conta consultas com IA no mês. */
export const AI_USAGE_KIND = "ai_consults";

/**
 * kind do UsageCounter que conta EXTRAÇÕES de prontuário importado por IA
 * (Sprint 2, feature 2.2). Eixo de custo PRÓPRIO, separado de `ai_consults`: a
 * migração de acervo é o maior consumo do produto e tem franquia própria
 * (`ai_imports_per_month`). O modelo `UsageCounter` já é genérico por `kind`,
 * então nenhum campo novo — só um valor de `kind` novo.
 */
export const AI_IMPORTS_USAGE_KIND = "ai_imports";

/**
 * Período corrente no formato do UsageCounter ("2026-07"), **no fuso de São
 * Paulo** — nunca no fuso do processo (B352, D77).
 *
 * ⚠️ ATÉ 17/08/2026 ESTA FUNÇÃO USAVA `getFullYear()`/`getMonth()`, que são hora
 * LOCAL DO PROCESSO. Não há `TZ` configurado no repositório e na Vercel o
 * runtime é UTC, então **toda consulta feita entre 21h e meia-noite do último
 * dia do mês era debitada da franquia do mês SEGUINTE**. A clínica perdia uma
 * consulta de um mês que ainda nem tinha começado — e o defeito era invisível
 * para quem desenvolve, porque a máquina de quem desenvolve está em São Paulo.
 *
 * É ela que grava `UsageCounter.period` e `AiUsageEvent.period`, então o erro
 * não era de relatório: era de FRANQUIA, o que a clínica pode ou não fazer.
 *
 * ⚠️ E isto corrige uma afirmação que estava escrita no docblock do B227 em
 * `costs.ts`: que o período do consumo era "gravado no fuso de São Paulo". A
 * LEITURA era; a ESCRITA não. O descasamento do B227 nunca foi numerador ×
 * denominador — era o denominador brigando consigo mesmo.
 */
export function usagePeriod(date: Date = new Date()): string {
  return mesNoFusoDoNegocio(date);
}

/** Código de erro estável quando a franquia de IA do mês estourou. */
export const AI_QUOTA_ERROR = "franquia_ia_esgotada";

/**
 * Mensagem gravada no rascunho quando o WORKER recusa o job por franquia — e o
 * sinal que a tela usa para saber que "Tentar novamente" não tem chance.
 *
 * ⚠️ POR QUE UMA CONSTANTE COMPARTILHADA E NÃO PROSA SOLTA (D78, critério 9).
 *
 * Chegar a FALHOU por franquia e chegar a FALHOU porque o Deepgram caiu levam a
 * lugares DIFERENTES: o segundo pode dar certo na próxima tentativa, o primeiro
 * não dá até virar o mês. A tela oferecia "Tentar novamente" nos dois — um botão
 * que, no caso da franquia, só repete a negativa.
 *
 * O worker escreve esta string em `ProntuarioDraft.errorMessage`; o stream SSE
 * compara a `errorMessage` com ESTA constante e publica um booleano. Comparar
 * contra o símbolo (e não contra um trecho de frase) é o que impede que uma
 * revisão de copy desligue a lógica em silêncio: quem edita o texto edita as
 * duas pontas de uma vez, porque só existe um texto.
 */
export const AI_QUOTA_DRAFT_FAILURE =
  "A franquia de consultas com IA do mês acabou, então este áudio não foi processado. O registro manual continua disponível.";
