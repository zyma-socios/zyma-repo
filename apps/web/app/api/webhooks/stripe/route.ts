import { NextResponse, type NextRequest } from "next/server";
import { Prisma, prisma, withTenant } from "@repo/db";
import { PaymentError } from "@repo/core";
import type { BillingWebhookEvent } from "@repo/contracts";
import { billingProviders, buildPayment } from "@/lib/billing";
import { applyPendingPlanChange } from "@/lib/plan-change";
import { derivarEventosDaAssinatura } from "@/lib/subscription-events";
import { sendBillingEmail, type BillingEmailKind } from "@/lib/billing-emails";
import { captureIssue, log } from "@/lib/observability";

export const runtime = "nodejs";

/**
 * Webhook do Stripe (arquitetura §10 + Épico 2). Fonte da verdade do estado
 * da assinatura: todo evento tratado vira upsert em Subscription + AuditLog.
 *
 * Confiança: assinatura HMAC verificada pelo adapter sobre o RAW body — o
 * tenantId do metadata só é usado depois disso.
 *
 * Idempotência: `StripeEvent.id` (PK) criado NA MESMA transação do upsert —
 * reprocessar o mesmo evento (reentrega/replay do Stripe CLI) cai no unique
 * e responde 200 sem duplicar efeito. E-mails saem APÓS o commit
 * (best-effort) — nunca dentro da transação.
 */
export async function POST(req: NextRequest) {
  if (!billingProviders.stripe || !process.env.STRIPE_WEBHOOK_SECRET) {
    return NextResponse.json({ error: "stripe_not_configured" }, { status: 503 });
  }

  const rawBody = await req.text();
  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "missing_signature" }, { status: 400 });
  }

  let event: BillingWebhookEvent;
  try {
    event = await buildPayment().parseWebhook({ rawBody, signature });
  } catch (error) {
    // Assinatura inválida OU falha ao normalizar (ex.: Stripe fora do ar ao
    // buscar a assinatura). 400 nos dois casos: o Stripe reentrega.
    // Assinatura inválida: pode ser segredo errado no deploy — e aí TODO
    // evento é rejeitado em silêncio até alguém reclamar de cobrança.
    void captureIssue(log.webhook, "evento do Stripe rejeitado na verificação", error);
    const status = error instanceof PaymentError ? 400 : 500;
    return NextResponse.json({ error: "invalid_event" }, { status });
  }

  // Fast path da idempotência (o unique na transação cobre a corrida).
  const seen = await prisma.stripeEvent.findUnique({ where: { id: event.id } });
  if (seen) return NextResponse.json({ ok: true, duplicate: true });

  // Abandono de checkout: limpa a Subscription INCOMPLETE órfã criada no
  // startCheckout (só ela — se o webhook de conclusão já promoveu, não toca).
  if (event.type === "checkout.session.expired" && event.tenantId) {
    const { tenantId } = event;
    try {
      await withTenant(tenantId, async (tx) => {
        await tx.stripeEvent.create({ data: { id: event.id, type: event.type } });
        const removed = await tx.subscription.deleteMany({
          where: { tenantId, status: "INCOMPLETE", stripeSubId: null },
        });
        await tx.auditLog.create({
          data: {
            tenantId,
            action: "checkout.expired",
            metadata: { eventId: event.id, removedIncomplete: removed.count },
          },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return NextResponse.json({ ok: true, duplicate: true });
      }
      void captureIssue(log.webhook, "falha ao limpar checkout expirado", error);
      return NextResponse.json({ error: "persist_failed" }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  // Evento sem tenant/assinatura = tipo não tratado (ou checkout de outro
  // modo). Nada a persistir — 200 para o Stripe não reentregar.
  if (!event.tenantId || !event.subscription) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const { tenantId } = event;
  const snapshot = event.subscription;
  let previousStatus: string | null = null;
  try {
    await withTenant(tenantId, async (tx) => {
      const existing = await tx.subscription.findUnique({ where: { tenantId } });
      previousStatus = existing?.status ?? null;

      await tx.stripeEvent.create({ data: { id: event.id, type: event.type } });
      await tx.subscription.upsert({
        where: { tenantId },
        create: {
          tenantId,
          stripeCustomerId: snapshot.stripeCustomerId,
          stripeSubId: snapshot.stripeSubId,
          status: snapshot.status,
          priceId: snapshot.priceId ?? "desconhecido",
          quantity: snapshot.quantity ?? 1,
          currentPeriodEnd: snapshot.currentPeriodEnd,
          plan: snapshot.plan,
          billingInterval: snapshot.billingInterval,
          extraSeatItemId: snapshot.extraSeatItemId,
          cancelAtPeriodEnd: snapshot.cancelAtPeriodEnd,
        },
        update: {
          stripeCustomerId: snapshot.stripeCustomerId,
          stripeSubId: snapshot.stripeSubId,
          status: snapshot.status,
          ...(snapshot.priceId ? { priceId: snapshot.priceId } : {}),
          ...(snapshot.quantity ? { quantity: snapshot.quantity } : {}),
          currentPeriodEnd: snapshot.currentPeriodEnd,
          // D9.2: `plan`/`billingInterval` vêm de `classifyItems`/`resolvePriceRef`
          // (catálogo `PlanPricing` com cache de processo). Um miss TRANSITÓRIO do
          // cache (ex.: instância com snapshot velho logo após uma edição de preço)
          // devolveria `plan:null` — e sobrescrever aqui APAGARIA o plano correto
          // que o `startCheckout` já gravou (INCOMPLETE com `plan: planId`). Só
          // sobrescreve quando o snapshot REALMENTE resolveu um plano; caso null,
          // preserva o que já está (fail-closed sem destruir dado bom). Assinatura
          // legada per-seat tem plano null legítimo e assim continua null.
          ...(snapshot.plan
            ? { plan: snapshot.plan, billingInterval: snapshot.billingInterval }
            : {}),
          extraSeatItemId: snapshot.extraSeatItemId,
          cancelAtPeriodEnd: snapshot.cancelAtPeriodEnd,
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId,
          action: "subscription.updated",
          metadata: {
            eventId: event.id,
            type: event.type,
            status: snapshot.status,
            plan: snapshot.plan,
            quantity: snapshot.quantity,
          },
        },
      });

      /*
       * ⚠️ A MEMÓRIA DO QUE MUDOU (Sprint 10) — e ela é DIFERENTE da linha acima.
       *
       * A `auditLog` do tenant registra "chegou um evento e o estado agora é
       * este". É trilha da CLÍNICA, e o painel não tem GRANT para lê-la — de
       * propósito. Além disso ela guarda o estado FINAL, não a diferença: o
       * `upsert` logo acima acabou de sobrescrever `quantity`, e com isso o
       * número anterior deixou de existir em qualquer lugar do sistema.
       *
       * Era por isso que "quando esta clínica comprou um assento?" não tinha
       * resposta. O `existing` lido no começo desta transação é a última chance
       * de saber o que havia antes, e é dele que os eventos saem.
       *
       * Nada é gravado quando nada muda: o diff é a condição. E os `create`
       * ficam DENTRO desta transação, junto do `StripeEvent` — reentrega do
       * mesmo evento bate no unique da PK e reverte tudo, então não existe
       * caminho em que a linha do tempo ganhe duplicata.
       */
      /*
       * ⚠️ A LINHA `INCOMPLETE` DO CHECKOUT NÃO CONTA COMO "JÁ TINHA ASSINATURA".
       *
       * `startCheckout` cria uma linha provisória (status INCOMPLETE, sem
       * `stripeSubId`) só para guardar o customer. Quando o checkout conclui, o
       * `existing` não é nulo — e o diff produzia "status incompleta → em teste"
       * em vez de "assinou o plano X". O evento que interessa a quem lê a ficha
       * é o segundo.
       *
       * A condição é estreita de propósito: INCOMPLETE **e sem assinatura no
       * Stripe** é, por construção, a linha do checkout que ainda não completou.
       */
      const soPlaceholder = existing?.status === "INCOMPLETE" && existing.stripeSubId === null;
      const eventos = derivarEventosDaAssinatura({
        anterior: existing && !soPlaceholder
          ? {
              status: existing.status,
              plan: existing.plan,
              billingInterval: existing.billingInterval,
              quantity: existing.quantity,
              cancelAtPeriodEnd: existing.cancelAtPeriodEnd,
              currentPeriodEnd: existing.currentPeriodEnd,
            }
          : null,
        snapshot,
        evento: { id: event.id, type: event.type, criadoEm: event.criadoEm },
      });
      if (eventos.length > 0) {
        await tx.subscriptionEvent.createMany({
          data: eventos.map((e) => ({ ...e, tenantId })),
        });
      }
    });
  } catch (error) {
    // Corrida entre reentregas: outro worker gravou o evento primeiro.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ ok: true, duplicate: true });
    }
    // O pior caso do arquivo: o Stripe mudou a assinatura e o banco não
    // acompanhou. O gate de acesso passa a decidir pelo dado errado.
    void captureIssue(log.webhook, "falha ao persistir o evento do Stripe", error);
    return NextResponse.json({ error: "persist_failed" }, { status: 500 });
  }

  /*
   * PASSO 3 da troca de plano (Épico 21, 1.3.6): agora que o Stripe CONFIRMOU
   * o plano novo, as desativações escolhidas pela clínica são aplicadas.
   *
   * ⚠️ Este NÃO é mais o único ponto do sistema que desativa assento — era, até
   * o B70. Quando a troca é IMEDIATA (upgrade), `confirmPlanChange` chama
   * `applyPendingPlanChange` na hora (`lib/actions/plan-change.ts`), porque
   * esperar o webhook deixava a escolha da clínica sem efeito visível. Este
   * caminho segue valendo para a troca AGENDADA, que é quando o Stripe confirma
   * depois. Os dois convergem na mesma função, que é idempotente de propósito:
   * o webhook pode chegar depois de o imediato já ter aplicado.
   *
   * Best-effort e pós-commit: falhar em desativar deixa alguém com acesso a
   * mais, que é recuperável; derrubar o webhook deixaria a assinatura local
   * dessincronizada, que é pior.
   */
  try {
    await applyPendingPlanChange(tenantId, snapshot.plan);
  } catch (error) {
    void captureIssue(log.webhook, "falha ao aplicar troca de plano pendente", error);
  }

  // Side effects pós-commit (best-effort; idempotentes pela StripeEvent).
  const email = billingEmailFor(event.type, previousStatus, snapshot.status);
  if (email) await sendBillingEmail(tenantId, email);

  return NextResponse.json({ ok: true });
}

/** Qual e-mail (se algum) o evento dispara. */
function billingEmailFor(
  type: string,
  previousStatus: string | null,
  newStatus: string,
): BillingEmailKind | null {
  if (type === "customer.subscription.trial_will_end") return "trial_ending";
  if (type === "invoice.payment_failed") return "payment_failed";
  if (type === "customer.subscription.deleted") return "subscription_canceled";
  if (
    type === "invoice.payment_succeeded" &&
    previousStatus === "PAST_DUE" &&
    (newStatus === "ACTIVE" || newStatus === "TRIALING")
  ) {
    return "payment_recovered";
  }
  return null;
}
