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
/**
 * Perdemos a corrida: outro worker aplicou um evento nesta assinatura entre a
 * nossa leitura e a nossa escrita (B116).
 *
 * Vira 500 DE PROPÓSITO. É a única resposta que faz o Stripe reentregar — e na
 * reentrega este mesmo código lê o estado fresco e ou aplica certo, ou descarta
 * por ser velho. Responder 200 aqui perderia o evento em silêncio.
 */
class CorridaNoWebhookError extends Error {
  constructor(tenantId: string, eventId: string) {
    super(`Corrida no webhook: ${eventId} perdeu para outro evento em ${tenantId}.`);
    this.name = "CorridaNoWebhookError";
  }
}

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

  // Evento sem tenant = tipo não tratado (ou checkout de outro modo). Nada a
  // persistir — 200 para o Stripe não reentregar.
  if (!event.tenantId) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  /*
   * ═══════════════════════════════════════════════════════════════════════
   * ⚠️ EVENTO COM COBRANÇA E SEM ASSINATURA — E ELE EXISTE (Sprint 14, D74).
   *
   * Até aqui, "sem `subscription`" era sinônimo de "nada a persistir", e o
   * `return` de cima cobria os dois casos numa condição só. O estorno quebrou
   * essa equivalência: o objeto dele é um `charge`, não uma assinatura, e ele
   * é justamente o fato que impede o painel de mandar estornar duas vezes.
   *
   * Deixar o `!event.subscription` no `return` de cima faria o sprint perder,
   * em silêncio e com tudo verde, a metade da D74 — a mesma forma do defeito
   * que dominou a sessão anterior (feature entregue, nada vermelho ao apagá-la).
   * ═══════════════════════════════════════════════════════════════════════
   */
  if (!event.subscription) {
    if (!event.cobranca) return NextResponse.json({ ok: true, ignored: true });
    try {
      await withTenant(event.tenantId, async (tx) => {
        await tx.stripeEvent.create({ data: { id: event.id, type: event.type } });
        await gravarCobranca(tx, event);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return NextResponse.json({ ok: true, duplicate: true });
      }
      void captureIssue(log.webhook, "falha ao persistir a cobrança do Stripe", error);
      return NextResponse.json({ error: "persist_failed" }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  const { tenantId } = event;
  const snapshot = event.subscription;
  let previousStatus: string | null = null;
  try {
    await withTenant(tenantId, async (tx) => {
      const existing = await tx.subscription.findUnique({ where: { tenantId } });
      previousStatus = existing?.status ?? null;

      await tx.stripeEvent.create({ data: { id: event.id, type: event.type } });

      /*
       * ═══════════════════════════════════════════════════════════════════
       * ⚠️ A COBRANÇA VEM ANTES DO DESCARTE DE EVENTO VELHO. NÃO MOVA PARA BAIXO.
       *
       * A guarda do B117, logo abaixo, dá `return` e sai da transação. Ela existe
       * para proteger um snapshot MUTÁVEL de assinatura, onde aplicar o passado
       * sobre o presente inverte o estado.
       *
       * Log append-only de cobrança NÃO tem esse problema: uma tentativa que
       * chegou atrasada continua sendo um fato verdadeiro sobre o passado. E, em
       * cobrança recusada e recobrada, ela é o fato MAIS provável de chegar fora
       * de ordem — o Stripe reentrega por até três dias, e é exatamente essa
       * linha que explica ao cliente os dois lançamentos no cartão.
       *
       * Escrever isto DEPOIS do `return` faria o sprint perder em silêncio
       * justamente as linhas para as quais ele foi feito, e nada ficaria
       * vermelho. `webhook-cobranca.test.ts` prova a ordem.
       * ═══════════════════════════════════════════════════════════════════
       */
      await gravarCobranca(tx, event);

      /*
       * ═══════════════════════════════════════════════════════════════════
       * ⚠️ EVENTO VELHO NÃO SOBRESCREVE ESTADO NOVO (B117).
       *
       * O Stripe reentrega por até TRÊS DIAS. Um aviso de terça chegando na
       * sexta traz um snapshot de terça — e até aqui o código o aplicava
       * contra o estado de SEXTA. Dois estragos de uma vez: a linha do tempo
       * ganhava um fato invertido ("5 → 3", datado na terça) e a `quantity`
       * RETROCEDIA.
       *
       * O segundo é o pior, e não é sobre a aba: quem lê `quantity` é o gate
       * de acesso. Payload velho sobrescrevendo o novo tira assento de quem
       * pagou.
       *
       * Descartar É a resposta certa. Não dá para reconstruir um fato que
       * chegou fora de ordem — o que dá é não INVENTAR outro no lugar. O
       * `StripeEvent` já foi gravado acima, então o Stripe para de reentregar;
       * e a `auditLog` registra o descarte, para ninguém procurar depois por
       * que aquele evento não aparece em lugar nenhum.
       * ═══════════════════════════════════════════════════════════════════
       */
      if (existing?.lastStripeEventAt && event.criadoEm <= existing.lastStripeEventAt) {
        await tx.auditLog.create({
          data: {
            tenantId,
            action: "subscription.stale_event_ignored",
            metadata: {
              eventId: event.id,
              type: event.type,
              eventoEm: event.criadoEm.toISOString(),
              ultimoAplicadoEm: existing.lastStripeEventAt.toISOString(),
            },
          },
        });
        return;
      }
      /*
       * ═══════════════════════════════════════════════════════════════════
       * ⚠️ COMPARE-AND-SWAP NO RELÓGIO (B116) — E A PRÉ-CONDIÇÃO É O `where`.
       *
       * Dois eventos simultâneos liam o mesmo `existing` antes de qualquer um
       * gravar (READ COMMITTED, sem lock) e escreviam dois fatos partindo do
       * MESMO valor: 2→3 e 2→4, quando a realidade foi 2→3→4. Pior, a
       * `quantity` terminava com o valor de quem commitou por ÚLTIMO — o
       * evento mais velho vencendo o mais novo.
       *
       * O `where` casa pelo `lastStripeEventAt` que ESTE fluxo leu. Se outro
       * worker aplicou alguma coisa nesse meio-tempo, o relógio mudou, nenhuma
       * linha casa, e a transação inteira é revertida — incluindo o
       * `StripeEvent`. O Stripe reentrega, e na segunda passada este mesmo
       * código lê o estado fresco e ou aplica certo, ou cai na guarda de
       * evento velho acima. Perder a corrida vira 500 de propósito: é a única
       * resposta que faz o Stripe tentar de novo.
       *
       * ⚠️ TIRAR `lastStripeEventAt` DO `where` DESFAZ O CONSERTO e não deixa
       * nada vermelho — o `data` continuaria gravando o relógio, e o código
       * pareceria certo. É por isso que este comentário existe.
       *
       * `upsert` não serve aqui: ele não aceita pré-condição no `where` além
       * da chave única. Por isso a criação e a atualização foram separadas.
       * ═══════════════════════════════════════════════════════════════════
       */
      if (existing) {
        const aplicou = await tx.subscription.updateMany({
          where: { tenantId, lastStripeEventAt: existing.lastStripeEventAt },
          data: {
            stripeCustomerId: snapshot.stripeCustomerId,
            stripeSubId: snapshot.stripeSubId,
            status: snapshot.status,
            ...(snapshot.priceId ? { priceId: snapshot.priceId } : {}),
            ...(snapshot.quantity ? { quantity: snapshot.quantity } : {}),
            currentPeriodEnd: snapshot.currentPeriodEnd,
            // D9.2: `plan`/`billingInterval` vêm de `classifyItems`/`resolvePriceRef`
            // (catálogo `PlanPricing` com cache de processo). Um miss TRANSITÓRIO do
            // cache devolveria `plan:null` — e sobrescrever aqui APAGARIA o plano
            // correto que o `startCheckout` já gravou. Só sobrescreve quando o
            // snapshot REALMENTE resolveu um plano.
            ...(snapshot.plan
              ? { plan: snapshot.plan, billingInterval: snapshot.billingInterval }
              : {}),
            extraSeatItemId: snapshot.extraSeatItemId,
            cancelAtPeriodEnd: snapshot.cancelAtPeriodEnd,
            lastStripeEventAt: event.criadoEm,
          },
        });
        if (aplicou.count === 0) throw new CorridaNoWebhookError(tenantId, event.id);
      } else {
        await tx.subscription.create({
          data: {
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
            lastStripeEventAt: event.criadoEm,
          },
        });
      }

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
    /*
     * A corrida do B116 também sai por 500, mas NÃO é falha: é o desenho
     * funcionando. Dois eventos chegaram juntos, um perdeu, e o 500 existe para
     * o Stripe reentregar o perdedor contra o estado já atualizado.
     *
     * Fica fora do `captureIssue` de propósito. Alarme que dispara no
     * comportamento esperado é como todo mundo aprende a ignorar o alarme — e o
     * caso do parágrafo seguinte, que é de verdade grave, se perderia no meio.
     */
    if (error instanceof CorridaNoWebhookError) {
      log.webhook.info("corrida entre eventos do Stripe — o perdedor será reentregue", {
        tenantId,
        eventId: event.id,
      });
      return NextResponse.json({ error: "corrida", retry: true }, { status: 500 });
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

/**
 * A movimentação no cartão do cliente vira UMA linha (Sprint 14, D71-D74).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE O WEBHOOK, E NÃO UMA VARREDURA POR BOTÃO (D72)
 *
 * O que se registra aqui é um EVENTO (uma tentativa), não um estado.
 * `invoices.list` devolve o estado ATUAL da fatura: uma fatura que falhou e
 * depois foi paga aparece como `paid`, e a tentativa recusada — a linha que
 * explica os dois lançamentos que o cliente está vendo — simplesmente não está
 * lá. Reconstruí-la exigiria descer a `payment_intents`/`charges` fatura a
 * fatura, o que é N+1 e ainda assim chega depois do fato.
 *
 * ⚠️ E ISSO NÃO ATRAVESSA A FRONTEIRA QUE A D68 DESENHOU. O docblock de
 * `importarReceitaAction` diz que estender o webhook "misturaria dois domínios":
 * aquilo vale para o LIVRO-CAIXA da empresa, que não tem tenant. `TenantCharge`
 * TEM tenant e vive sob RLS — é o mesmo domínio em que este handler já escreve
 * (`SubscriptionEvent`, algumas linhas acima). O webhook fica do lado dele.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ A CHAVE É A ENTREGA (`evt_...`), NUNCA A FATURA.
 *
 * `externalRef` é o id do evento. Duas tentativas da MESMA fatura são dois
 * eventos e viram DUAS linhas; a reentrega do MESMO evento bate no `@unique` e
 * reverte a transação inteira. São duas garantias opostas — não colapsar
 * tentativas × não duplicar entrega — e é entre elas que a chave erra.
 */
async function gravarCobranca(
  tx: Prisma.TransactionClient,
  event: BillingWebhookEvent,
): Promise<void> {
  const { cobranca, tenantId } = event;
  if (!cobranca || !tenantId) return;

  await tx.tenantCharge.create({
    data: {
      tenantId,
      kind: cobranca.kind,
      amountCents: cobranca.amountCents,
      currency: cobranca.currency,
      stripeInvoiceId: cobranca.stripeInvoiceId,
      stripeChargeId: cobranca.stripeChargeId,
      periodStart: cobranca.periodStart,
      periodEnd: cobranca.periodEnd,
      failureCode: cobranca.failureCode,
      failureMessage: cobranca.failureMessage,
      externalRef: event.id,
      stripeEventType: event.type,
      // `origem` fica no default WEBHOOK: é o único caminho que existe hoje, e
      // deixá-lo explícito aqui esconderia que a coluna serve para distinguir
      // dele uma conciliação futura.
      //
      // ⚠️ `occurredAt` é o instante do FATO no Stripe (`event.created`), NÃO o
      // da gravação. Um webhook que chega hoje sobre um fato de ontem precisa
      // aparecer em ONTEM na tela — a mesma lição do `observedAt` do sprint 13,
      // e aqui ela vale mais, porque webhook atrasa por desenho.
      occurredAt: event.criadoEm,
    },
  });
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
