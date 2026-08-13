import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { prisma, withTenant, type Subscription } from "@repo/db";
import {
  PLANS,
  isSubscriptionActive,
  limitOf,
  type SeatCostPreview,
} from "@repo/contracts";
import type { PaymentPort } from "@repo/core";
import { StripePaymentAdapter } from "@repo/core/adapters";
import { buildPlanPriceResolvers } from "@/lib/plan-pricing";
import { eventoDeAssentos } from "./subscription-events";
import { captureIssue, log } from "@/lib/observability";

/**
 * Billing (M3 + Épico 2): composição do PaymentPort + gating, planos,
 * franquia de IA e seats. Segue o padrão de scribe-services.ts: provedor real
 * quando a env existe; sem STRIPE_SECRET_KEY em dev o gating é DESLIGADO (o
 * app roda livre em qualquer máquina) — em produção a ausência é erro, nunca
 * acesso grátis.
 */

const isProd = process.env.NODE_ENV === "production";

export const billingProviders = {
  stripe: !!process.env.STRIPE_SECRET_KEY,
};

/** Trial decidido no plano (13/07): 14 dias, cartão exigido no checkout. */
export const TRIAL_DAYS = 14;

// Instância única por processo: preserva o cache do extra (lookup_key → price
// id) e o snapshot de PlanPricing dos resolvers (D9.2).
let payment: StripePaymentAdapter | null = null;

export function buildPayment(): PaymentPort {
  if (!process.env.STRIPE_SECRET_KEY) {
    throw new Error("Stripe não configurado (STRIPE_SECRET_KEY).");
  }
  /*
   * Configuração do Customer Portal (Épico 21b, 3.2).
   *
   * ⚠️ A ausência é ERRO EM PRODUÇÃO, nunca "usa o padrão". Sem este id o
   * Stripe abre o portal com a configuração padrão do painel, que pode ter
   * troca de plano e cancelamento ligados — e aí existem dois caminhos de
   * downgrade, só um dos quais reconcilia os assentos.
   *
   * É o pior tipo de regressão possível: não quebra nada visivelmente, só
   * volta a permitir que uma clínica de 10 médicos vire Solo em silêncio.
   */
  const portalConfigurationId = process.env.STRIPE_PORTAL_CONFIGURATION_ID;
  if (isProd && !portalConfigurationId) {
    throw new Error(
      "STRIPE_PORTAL_CONFIGURATION_ID ausente em produção. Rode " +
        "`node scripts/stripe-setup.mjs` com a chave live e cole o id impresso.",
    );
  }
  if (!payment) {
    // D9.2: a base de preço do plano passa a vir de `PlanPricing` (banco), via
    // dois resolvers injetados. O catálogo é lido em `apps/web` (aqui) porque
    // `packages/core` não conhece `@repo/db`. Fail-closed: sem linha `active`
    // para o par (plano, intervalo), o checkout ERRA (nunca cai no `PLANS`).
    const { resolvePlanPrice, resolvePriceRef } = buildPlanPriceResolvers();
    payment = new StripePaymentAdapter({
      secretKey: process.env.STRIPE_SECRET_KEY,
      webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
      portalConfigurationId,
      resolvePlanPrice,
      resolvePriceRef,
    });
  }
  return payment;
}

/** Assinatura da clínica — cache por request (layout + página + actions). */
export const getSubscription = cache(
  async (tenantId: string): Promise<Subscription | null> =>
    withTenant(tenantId, (tx) => tx.subscription.findUnique({ where: { tenantId } })),
);

/**
 * Gating (arquitetura §10): status ∉ {TRIALING, ACTIVE} bloqueia o app e
 * manda para Ajustes → Cobrança. Chamado pelo requireAppContext de TODA
 * página/ação do grupo (app) — a própria Cobrança usa skipBillingGate.
 */
export async function enforceSubscriptionGate(tenantId: string): Promise<void> {
  if (!billingProviders.stripe) {
    if (isProd) throw new Error("Stripe não configurado em produção (STRIPE_SECRET_KEY).");
    return; // dev sem Stripe: app aberto (mesmo espírito dos placeholders do scribe)
  }
  const subscription = await getSubscription(tenantId);
  if (!isSubscriptionActive(subscription?.status)) redirect("/ajustes/cobranca");
}

/**
 * Gate de assinatura para ROTAS API (JSON, sem redirect): retorna a Response
 * 402 quando a clínica está bloqueada, null quando liberada. Mesma regra do
 * enforceSubscriptionGate (dev sem Stripe = aberto; em produção a ausência de
 * config bloqueia — nunca acesso pago de graça).
 */
export async function assertActiveSubscriptionApi(
  tenantId: string,
): Promise<Response | null> {
  if (!billingProviders.stripe) {
    if (isProd) {
      return Response.json({ error: "assinatura_inativa" }, { status: 402 });
    }
    return null;
  }
  const subscription = await getSubscription(tenantId);
  if (!isSubscriptionActive(subscription?.status)) {
    return Response.json({ error: "assinatura_inativa" }, { status: 402 });
  }
  return null;
}

/* ── Seats ────────────────────────────────────────────────────────────── */

/**
 * Quantos profissionais de saúde a clínica tem HOJE. Número real, sem piso.
 *
 * ⚠️ Épico 21, Bloco 1.5 — bug contra o cliente, corrigido aqui. Esta função
 * tinha `Math.max(1, medicos)` embutido, porque o Stripe não aceita
 * `quantity: 0`. Só que ela também alimentava a CHECAGEM DE LIMITE: numa
 * clínica Solo cujo fundador é ADMIN sem ser médico, a conta virava
 * `max(1, 0) = 1`, e `1 + 1 > 1` bloqueava o convite do PRIMEIRO médico.
 * O cliente pagava e não conseguia montar a clínica.
 *
 * A separação é a correção: contagem real aqui, piso só onde o Stripe exige
 * (`stripeSeatQuantity`). Uma preocupação de cobrança tinha vazado para
 * dentro de uma regra de produto.
 */
export async function countMedicoSeats(tenantId: string): Promise<number> {
  const members = await prisma.member.findMany({
    // Épico 21, 1.3.5: só assentos ATIVOS contam. Quem foi desativado por um
    // downgrade continua MEDICO e continua na lista da equipe, mas não ocupa
    // assento nem é cobrado — é o que faz o downgrade realmente reduzir a
    // conta em vez de só mudar o rótulo do plano.
    where: { organizationId: tenantId, seatState: "ACTIVE" },
    select: { role: true },
  });
  return members.filter((m) => m.role.includes("MEDICO")).length;
}

/**
 * Quantidade a mandar para o Stripe. Aqui sim com piso 1: o Stripe recusa
 * `quantity: 0` e toda clínica assinante paga ao menos um assento.
 */
export async function stripeSeatQuantity(tenantId: string): Promise<number> {
  return Math.max(1, await countMedicoSeats(tenantId));
}

/**
 * Recalcula os seats e sincroniza no Stripe (item de extras; proration
 * padrão). Best-effort de propósito: é chamada dos hooks de membro do Better
 * Auth e NUNCA pode derrubar um convite/troca de papel.
 *
 * ⚠️ Épico 21, Bloco 1.4: antes a falha virava só `console.error`. Se o
 * Stripe caísse, o médico extra existia, atendia e NUNCA era cobrado — e
 * ninguém ficava sabendo. Best-effort continua certo (não derrubar o
 * convite), mas agora deixa RASTRO ACIONÁVEL: a falha entra no AuditLog com
 * a quantidade pretendida, então a reconciliação do futuro admin tem o que
 * procurar. Log de console não é rastro; é esperança de alguém estar olhando.
 */
export async function syncSeatQuantity(tenantId: string): Promise<void> {
  if (!billingProviders.stripe) return;
  let intended: number | null = null;
  let previous: number | null = null;
  try {
    const subscription = await getSubscription(tenantId);
    if (!subscription?.stripeSubId) return;
    if (subscription.status === "CANCELED") return;

    const quantity = await stripeSeatQuantity(tenantId);
    intended = quantity;
    previous = subscription.quantity;
    if (quantity === subscription.quantity) return;

    await buildPayment().syncQuantity({ stripeSubId: subscription.stripeSubId, quantity });
    await withTenant(tenantId, async (tx) => {
      /*
       * ⚠️ COMPARE-AND-SWAP, e não um `update` seco.
       *
       * Duas mudanças de assento em voo (dois convites aceitos junto) liam o
       * mesmo `subscription.quantity` no começo desta função e as duas gravavam
       * — a segunda sobrescrevendo a primeira e produzindo um evento com um
       * `de` que já não era verdade. O `where` com o valor ANTIGO faz a segunda
       * não casar linha nenhuma, e aí ela não grava evento.
       */
      const trocou = await tx.subscription.updateMany({
        where: { tenantId, quantity: subscription.quantity },
        data: { quantity },
      });
      if (trocou.count === 0) return;

      await tx.auditLog.create({
        data: {
          tenantId,
          action: "subscription.quantity_synced",
          metadata: { from: subscription.quantity, to: quantity },
        },
      });
      /*
       * O EVENTO DA LINHA DO TEMPO (Sprint 10), e ele nasce AQUI de propósito.
       *
       * O webhook chega segundos depois e compara a nossa cópia com o snapshot
       * do Stripe — mas a cópia já foi atualizada na linha acima, então o diff
       * dele sai vazio. Esperar o webhook fazia "comprou um assento" nunca virar
       * evento, que era o defeito exato que o gate do sprint 10 encontrou.
       *
       * Na MESMA transação da escrita que ele descreve: ou os dois entram, ou
       * nenhum. Evento sem a mudança correspondente seria pior que ausência.
       */
      await tx.subscriptionEvent.create({
        data: {
          tenantId,
          ...eventoDeAssentos({
            de: subscription.quantity,
            para: quantity,
            motivo: "zyma.seat_sync",
          }),
        },
      });
    });
  } catch (error) {
    /*
     * Épico 24: o AuditLog abaixo continua sendo o rastro DENTRO do produto
     * (para a reconciliação achar). Isto aqui é o rastro FORA: sem ele, a
     * falha só é vista por quem for procurar, e ninguém procura o que não
     * sabe que existe. Cobrança a menos não gera reclamação de cliente.
     */
    void captureIssue(log.billing, "falha ao sincronizar seats no Stripe", error, {
      tenantId,
      seats: intended,
    });
    // O rastro. Se ISTO também falhar, aí não há mais o que fazer sem
    // derrubar o convite — mas aí já são duas falhas independentes.
    try {
      await withTenant(tenantId, (tx) =>
        tx.auditLog.create({
          data: {
            tenantId,
            action: "subscription.quantity_sync_failed",
            metadata: {
              from: previous,
              intended,
              error: error instanceof Error ? error.message : String(error),
            },
          },
        }),
      );
    } catch (auditError) {
      // Duas falhas independentes: nem o Stripe nem o próprio rastro.
      void captureIssue(log.billing, "falha ao registrar a falha de sync de seats", auditError, {
        tenantId,
      });
    }
  }
}

/* ── Custo de assento adicional (Épico 21, Bloco 1.6.1) ───────────────── */

/**
 * Quanto custaria convidar mais um profissional de saúde. `null` quando o
 * convite NÃO gera custo (ainda cabe nos inclusos, ou dev sem Stripe).
 *
 * ⚠️ O problema que isto resolve: numa Clínica com 3 inclusos, convidar o 4º
 * disparava `syncSeatQuantity`, que criava o item "Profissional adicional" no
 * Stripe com proration — **R$ 129/mês a mais, sem nenhuma confirmação e sem
 * nenhum aviso**. A pessoa convidava um colega e descobria na fatura.
 *
 * A proporcional é CALCULADA aqui, não pedida ao Stripe: um preview de fatura
 * é uma ida de rede a mais no meio de um convite, e o número que importa para
 * a decisão é a ordem de grandeza. Por isso a UI diz "aproximadamente" — o
 * valor exato quem fecha é o Stripe, e mentir precisão seria pior que
 * arredondar com honestidade.
 */
export async function previewExtraSeatCost(
  tenantId: string,
): Promise<SeatCostPreview | null> {
  if (!billingProviders.stripe) return null;

  const { entitlements } = await import("./entitlements");
  const { values } = await entitlements(tenantId);

  const included = limitOf(values, "included_doctors") ?? 0;
  const current = await countMedicoSeats(tenantId);
  // Ainda cabe nos inclusos: convite de graça.
  if (current + 1 <= included) return null;

  const extraCents = values.extra_doctor_cents;
  // Plano que não vende adicional (Solo). O teto já barra antes daqui; se
  // chegou, não há preço para mostrar — e inventar um seria pior.
  if (typeof extraCents !== "number" || extraCents <= 0) return null;

  const subscription = await getSubscription(tenantId);
  const periodEnd = subscription?.currentPeriodEnd ?? null;

  // Ciclo de 30 dias como referência quando não há `currentPeriodEnd`
  // (trial recém-criado). Aproximação declarada, não precisão fingida.
  const now = Date.now();
  const daysRemaining = periodEnd
    ? Math.max(0, Math.ceil((periodEnd.getTime() - now) / 86_400_000))
    : 30;
  const cycleDays = subscription?.billingInterval === "year" ? 365 : 30;
  const proratedNowCents = Math.round(
    extraCents * (Math.min(daysRemaining, cycleDays) / cycleDays),
  );

  const extraSeatNumber = current + 1 - included;
  const baseMonthly = planMonthlyCents(subscription);

  return {
    extraSeatNumber,
    monthlyCents: extraCents,
    newMonthlyTotalCents: baseMonthly + extraCents * extraSeatNumber,
    proratedNowCents,
    daysRemaining,
  };
}

/** Mensalidade do plano (0 quando não há plano resolvido). */
function planMonthlyCents(subscription: Subscription | null): number {
  const planId = subscription?.plan;
  if (!planId) return 0;
  // Bug pré-existente (D9.4): ignorava o billingInterval e sempre usava
  // monthlyCents — numa assinatura ANUAL a base mensal é annualCents/12.
  // Fonte segue em PLANS de propósito: isto é só um preview APROXIMADO do custo
  // de assento EXTRA (fora do escopo do D9); mover pra banco exigiria async.
  return subscription.billingInterval === "year"
    ? Math.round(PLANS[planId].annualCents / 12)
    : PLANS[planId].monthlyCents;
}
