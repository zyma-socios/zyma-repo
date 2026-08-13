"use server";

import { revalidatePath } from "next/cache";
import { PlanIdSchema, can, type PlanId } from "@repo/contracts";
import { prisma, withTenant } from "@repo/db";
import { z } from "zod";
import { requireAppContext } from "@/lib/app-context";
import { billingProviders, buildPayment, getSubscription } from "@/lib/billing";
import {
  activeAdminIdsOf,
  applyPendingPlanChange,
  previewPlanChange,
  type PlanChangePreview,
} from "@/lib/plan-change";
import { eventoDePlano } from "@/lib/subscription-events";
import { captureIssue, log } from "@/lib/observability";

/**
 * Troca de plano e cancelamento pela UI da Zyma (Épico 21, 1.3).
 *
 * ⚠️ A ORDEM É A REGRA CENTRAL (1.3.6):
 *
 *   1. registra a INTENÇÃO com as desativações escolhidas, em PENDENTE;
 *   2. chama o Stripe;
 *   3. aplica as desativações DEPOIS que o Stripe confirmou — sempre via
 *      `applyPendingPlanChange`, aqui mesmo no caminho imediato ou no webhook
 *      quando o ciclo virar. Um dono só para a transição (B70).
 *
 * Se o Stripe falhar, a intenção morre em FALHOU e **nada mudou na clínica**.
 * Nunca desative alguém antes da confirmação — desativar médico por causa de
 * erro de rede é o pior desfecho possível deste fluxo.
 */

type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

const COBRANCA = "/ajustes/cobranca";

function assertCanManageBilling(memberRole: string): string | null {
  return can(memberRole, "billing", "manage")
    ? null
    : "Somente a gestão da clínica gerencia a cobrança.";
}

/** Simula a troca — é o que alimenta a tela de confirmação. */
export async function planChangePreview(
  input: unknown,
): Promise<ActionResult<PlanChangePreview>> {
  const ctx = await requireAppContext({ skipBillingGate: true });
  const denied = assertCanManageBilling(ctx.memberRole);
  if (denied) return { ok: false, error: denied };

  const parsed = PlanIdSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Plano inválido." };

  const subscription = await getSubscription(ctx.tenantId);
  const preview = await previewPlanChange(
    ctx.tenantId,
    parsed.data,
    (subscription?.plan ?? null) as PlanId | null,
    subscription?.currentPeriodEnd ?? null,
  );
  return { ok: true, data: preview };
}

const ConfirmSchema = z.object({
  toPlan: PlanIdSchema,
  interval: z.enum(["month", "year"]),
  /** Quem perde o assento. Vazio quando a clínica cabe no destino. */
  deactivateUserIds: z.array(z.string().min(1)).default([]),
  /** Consentimento reforçado quando alguém da lista tem pendência clínica. */
  acceptPendingWork: z.boolean().optional(),
});

/**
 * Confirma a troca. **Nunca efetiva o downgrade para resolver depois** —
 * estado inconsistente que alguém precisa reconciliar é exatamente o problema
 * que este bloco existe para matar.
 */
export async function confirmPlanChange(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext({ skipBillingGate: true });
  const denied = assertCanManageBilling(ctx.memberRole);
  if (denied) return { ok: false, error: denied };
  if (!billingProviders.stripe) {
    return { ok: false, error: "A cobrança não está configurada neste ambiente." };
  }

  const parsed = ConfirmSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Dados inválidos." };
  const { toPlan, interval, deactivateUserIds, acceptPendingWork } = parsed.data;

  const subscription = await getSubscription(ctx.tenantId);
  if (!subscription?.stripeSubId) {
    return { ok: false, error: "A clínica ainda não tem assinatura ativa." };
  }

  // Recalcula NO SERVIDOR: o preview que a tela viu é conveniência, e entre
  // ele e este clique a equipe pode ter mudado.
  const preview = await previewPlanChange(
    ctx.tenantId,
    toPlan,
    (subscription.plan ?? null) as PlanId | null,
    subscription.currentPeriodEnd,
  );

  const alvos = new Set(deactivateUserIds);

  if (preview.outcome.kind === "requires_choice") {
    const restantes = preview.professionals.filter(
      (p) => p.seatState === "ACTIVE" && !alvos.has(p.userId),
    ).length;
    const teto = preview.outcome.maxDoctors;
    const cabe = teto === null ? true : restantes <= teto;
    if (!cabe) {
      return {
        ok: false,
        error: `Ainda sobram ${restantes} profissionais para um plano que comporta ${teto}. Escolha quem permanece.`,
      };
    }
  }

  // Invariantes da etapa "quem permanece" (1.3.4), revalidadas aqui.
  for (const userId of alvos) {
    const p = preview.professionals.find((x) => x.userId === userId);
    if (!p) return { ok: false, error: "Profissional não encontrado na clínica." };
    /*
     * Já inativo não é alvo válido. Sem isto dava para SUBCOBRAR: a lista
     * `professionals` traz ativos e inativos, então bastava postar os ids de
     * quem já estava inativo junto para inflar `alvos.size` e reduzir o
     * `doctorCount` mandado ao Stripe. A UI nunca faria isso — mas server
     * action é endpoint HTTP, e confiar na UI é o furo.
     */
    if (p.seatState === "INACTIVE") {
      return { ok: false, error: `${p.name} já está com o acesso pausado.` };
    }
    if (p.lastAdmin) {
      return {
        ok: false,
        error: `${p.name} é a única pessoa na gestão. A clínica não pode ficar sem gestão.`,
      };
    }
    const pendencia = p.draftsAwaitingReview + p.entriesAwaitingSignature;
    if (pendencia > 0 && !acceptPendingWork) {
      return {
        ok: false,
        error:
          `${p.name} tem ${pendencia} item(ns) de trabalho clínico pendente. ` +
          "Só quem conduziu a consulta pode revisar e assinar: desativando agora, esse trabalho fica preso. Confirme explicitamente para continuar.",
      };
    }
  }

  /*
   * B77 — a mesma invariante, agora perguntada sobre o CONJUNTO.
   *
   * O `lastAdmin` do laço acima responde "ESTA pessoa é a última?". Com DOIS
   * admins ativos nenhum dos dois é o último, então dava para mandar os dois em
   * `deactivateUserIds` e a porta aceitava — deixando a clínica sem ninguém que
   * pudesse administrá-la. A pergunta certa é "sobra admin depois de tirar
   * TODOS os marcados?", e é esta.
   *
   * As duas coexistem de propósito: a individual nomeia a pessoa (mensagem
   * melhor no caso comum) e é o que a UI usa para desabilitar a caixa; esta é a
   * rede que faltava.
   *
   * ⚠️ A contagem vem de `activeAdminIdsOf` (tabela `member`), NÃO de
   * `preview.professionals` — gestão não é privilégio de médico, e contar da
   * lista de profissionais recusaria troca legítima de clínica cuja gestão
   * inclui quem não atende. O porquê inteiro está no docblock daquela função.
   *
   * E isto NÃO substitui o `selecionarAlvos` da aplicação (B73): no fim de
   * ciclo a intenção espera até um mês, e a equipe muda nesse intervalo. Porta
   * e aplicação checam o mesmo, em momentos diferentes.
   */
  if (alvos.size > 0) {
    const gestaoAtiva = await activeAdminIdsOf(ctx.tenantId);
    const gestaoRestante = [...gestaoAtiva].filter((id) => !alvos.has(id)).length;
    // `size > 0` de propósito: clínica que JÁ está sem gestão ativa chegou
    // assim por outro caminho, e recusar aqui não devolve nenhum admin — só
    // travaria a troca de plano por um estado que esta action não conserta.
    if (gestaoAtiva.size > 0 && gestaoRestante === 0) {
      return {
        ok: false,
        error:
          "Os profissionais selecionados incluem toda a gestão da clínica. " +
          "A clínica não pode ficar sem gestão: mantenha pelo menos uma pessoa com acesso de gestão.",
      };
    }
  }

  // (1) INTENÇÃO primeiro. Se o Stripe cair no passo 2, ela vira FALHOU e a
  // clínica fica exatamente como estava.
  const intent = await withTenant(ctx.tenantId, (tx) =>
    tx.planChangeIntent.create({
      data: {
        tenantId: ctx.tenantId,
        fromPlan: subscription.plan,
        toPlan,
        interval,
        status: "PENDENTE",
        deactivateUserIds: JSON.stringify([...alvos]),
        effectiveAt: preview.effectiveAt,
        createdBy: ctx.userId,
      },
      select: { id: true },
    }),
  );

  // (2) Stripe.
  try {
    /*
     * A contagem que vai para a cobrança é DERIVADA DO ESTADO, não de
     * `alvos.size`. Subtrair o tamanho do conjunto enviado pelo cliente
     * permitia inflar a subtração e pagar por menos assentos do que a clínica
     * de fato mantém. Aqui contamos quem realmente permanece ativo.
     */
    const permanecem = preview.professionals.filter(
      (p) => p.seatState === "ACTIVE" && !alvos.has(p.userId),
    ).length;
    await buildPayment().changePlan({
      stripeSubId: subscription.stripeSubId,
      planId: toPlan,
      interval,
      doctorCount: Math.max(1, permanecem),
      timing: preview.timing,
    });
  } catch (error) {
    await withTenant(ctx.tenantId, async (tx) => {
      await tx.planChangeIntent.update({
        where: { id: intent.id },
        data: {
          status: "FALHOU",
          error: error instanceof Error ? error.message : String(error),
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "plan.change_failed",
          metadata: { intentId: intent.id, toPlan },
        },
      });
    });
    return {
      ok: false,
      error: "Não foi possível trocar o plano agora. Nada foi alterado na clínica.",
    };
  }

  await withTenant(ctx.tenantId, (tx) =>
    tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "plan.change_requested",
        metadata: {
          intentId: intent.id,
          fromPlan: subscription.plan,
          toPlan,
          timing: preview.timing,
          deactivate: [...alvos],
          acceptedPendingWork: !!acceptPendingWork,
        },
      },
    }),
  );

  /*
   * (3) UPGRADE aplica na hora, porque o Stripe já efetivou. DOWNGRADE fica
   * PENDENTE: quem aplica é o webhook quando o ciclo virar.
   *
   * Best-effort de propósito. O Stripe JÁ trocou o plano — devolver erro aqui
   * mandaria a clínica repetir uma troca que aconteceu. E falhar no meio não
   * perde a troca: a intenção continua PENDENTE e o webhook, que roda o MESMO
   * `applyPendingPlanChange`, termina o serviço na sequência.
   */
  if (preview.timing === "immediate") {
    /*
     * B69 — ESCRITA OTIMISTA LOCAL.
     *
     * A fonte da verdade continua sendo o webhook: ele reescreve `plan` com o
     * snapshot real do Stripe (ver `api/webhooks/stripe/route.ts`, o `update`
     * do upsert). Isto aqui só fecha a JANELA entre o clique e a entrega do
     * webhook — 3,1s no teste em dev, mais em produção e pior ainda em retry.
     * Sem isto, o `router.refresh()` da tela relia o plano ANTIGO e o upgrade
     * ficava invisível para quem acabou de pagar mais.
     *
     * ⚠️ O risco que isto assume: se o Stripe efetivou só em parte, o banco
     * local fica NA FRENTE da verdade por alguns segundos. É aceitável porque
     * o webhook corrige — e porque ele não pode corrigir para PIOR: o
     * `...(snapshot.plan ? … : {})` de lá só sobrescreve quando o snapshot
     * resolveu um plano de verdade, então um miss de cache não apaga isto.
     * Se aquela guarda cair, esta escrita vira um bug de cobrança.
     */
    try {
      await withTenant(ctx.tenantId, async (tx) => {
        // CAS pelo plano ANTIGO: se outra escrita chegou primeiro, esta não casa
        // linha e não grava um evento com um `de` que já não é verdade.
        const trocou = await tx.subscription.updateMany({
          where: { tenantId: ctx.tenantId, plan: subscription.plan },
          data: { plan: toPlan, billingInterval: interval },
        });
        if (trocou.count === 0) return;
        /*
         * O evento da linha do tempo (Sprint 10) nasce AQUI pelo mesmo motivo
         * que o de assentos nasce no `syncSeatQuantity`: esta escrita otimista
         * chega ANTES do webhook, e quando ele chega o diff dele já está vazio.
         * Ver o docblock de `lib/subscription-events.ts`.
         */
        await tx.subscriptionEvent.create({
          data: {
            tenantId: ctx.tenantId,
            ...eventoDePlano({ de: subscription.plan, para: toPlan, motivo: "zyma.plan_change" }),
          },
        });
      });
    } catch (error) {
      void captureIssue(log.planChange, "escrita otimista do plano falhou", error, {
        intentId: intent.id,
        toPlan,
      });
    }

    /*
     * B70 — quem fecha a intenção é `applyPendingPlanChange`, o dono único da
     * transição PENDENTE → APLICADA. Antes este bloco escrevia APLICADA na mão
     * e PULAVA as desativações: um upgrade com `requires_choice` (clínica acima
     * do teto do destino) exigia escolher quem sai e não tirava ninguém.
     */
    try {
      await applyPendingPlanChange(ctx.tenantId, toPlan, { intentId: intent.id });
    } catch (error) {
      void captureIssue(log.planChange, "falha ao aplicar a troca imediata", error, {
        intentId: intent.id,
        toPlan,
      });
    }
  }

  revalidatePath(COBRANCA);
  return { ok: true };
}

/** Desfaz o downgrade agendado enquanto o ciclo não virou (1.3.2). */
export async function cancelScheduledPlanChange(): Promise<ActionResult> {
  const ctx = await requireAppContext({ skipBillingGate: true });
  const denied = assertCanManageBilling(ctx.memberRole);
  if (denied) return { ok: false, error: denied };

  const subscription = await getSubscription(ctx.tenantId);
  if (!subscription?.stripeSubId) return { ok: false, error: "Sem assinatura." };

  const pendente = await withTenant(ctx.tenantId, (tx) =>
    tx.planChangeIntent.findFirst({
      where: { status: "PENDENTE" },
      orderBy: { createdAt: "desc" },
    }),
  );
  if (!pendente) return { ok: false, error: "Não há troca agendada." };

  try {
    await buildPayment().cancelScheduledPlanChange({
      stripeSubId: subscription.stripeSubId,
    });
  } catch {
    return { ok: false, error: "Não foi possível desfazer a troca agora." };
  }

  await withTenant(ctx.tenantId, async (tx) => {
    await tx.planChangeIntent.update({
      where: { id: pendente.id },
      data: { status: "CANCELADA" },
    });
    await tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "plan.change_cancelled",
        metadata: { intentId: pendente.id, toPlan: pendente.toPlan },
      },
    });
  });
  revalidatePath(COBRANCA);
  return { ok: true };
}

/* ── Cancelamento da assinatura (1.3.1b) ──────────────────────────────── */

const CancelSchema = z.object({
  /** Motivo em opções fechadas. Opcional de propósito: exigir seria atrito. */
  reason: z
    .enum(["preco", "pouco_uso", "faltou_recurso", "trocou_ferramenta", "outro"])
    .optional(),
  comment: z.string().trim().max(500).optional(),
});

/**
 * Cancela no FIM DO CICLO PAGO. Mesma regra do downgrade: a clínica pagou até
 * o dia X e usa até lá. Cancelamento imediato com devolução é conversa de
 * suporte, não autoatendimento.
 *
 * Sem padrão escuro: o CDC exige que cancelar seja tão fácil quanto assinar.
 * A alternativa de downgrade é oferecida UMA vez na tela, e o "não" é aceito.
 */
export async function cancelSubscription(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext({ skipBillingGate: true });
  const denied = assertCanManageBilling(ctx.memberRole);
  if (denied) return { ok: false, error: denied };
  if (!billingProviders.stripe) {
    return { ok: false, error: "A cobrança não está configurada neste ambiente." };
  }

  const parsed = CancelSchema.safeParse(input ?? {});
  if (!parsed.success) return { ok: false, error: "Dados inválidos." };

  const subscription = await getSubscription(ctx.tenantId);
  if (!subscription?.stripeSubId) return { ok: false, error: "Sem assinatura ativa." };

  try {
    await buildPayment().cancelAtPeriodEnd({ stripeSubId: subscription.stripeSubId });
  } catch {
    return { ok: false, error: "Não foi possível agendar o cancelamento agora." };
  }

  await withTenant(ctx.tenantId, (tx) =>
    tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "subscription.cancel_scheduled",
        metadata: {
          reason: parsed.data.reason ?? null,
          comment: parsed.data.comment ?? null,
          effectiveAt: subscription.currentPeriodEnd?.toISOString() ?? null,
        },
      },
    }),
  );
  revalidatePath(COBRANCA);
  return { ok: true };
}

/** Volta atrás no cancelamento agendado. */
export async function resumeSubscription(): Promise<ActionResult> {
  const ctx = await requireAppContext({ skipBillingGate: true });
  const denied = assertCanManageBilling(ctx.memberRole);
  if (denied) return { ok: false, error: denied };

  const subscription = await getSubscription(ctx.tenantId);
  if (!subscription?.stripeSubId) return { ok: false, error: "Sem assinatura." };

  try {
    await buildPayment().resumeSubscription({ stripeSubId: subscription.stripeSubId });
  } catch {
    return { ok: false, error: "Não foi possível retomar a assinatura agora." };
  }

  await withTenant(ctx.tenantId, (tx) =>
    tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "subscription.cancel_reverted",
        metadata: {},
      },
    }),
  );
  revalidatePath(COBRANCA);
  return { ok: true };
}

/* ── Reativação (1.3.7) ───────────────────────────────────────────────── */

/**
 * Devolve o assento a quem perdeu num downgrade. Upgrade posterior deve
 * OFERECER isto em vez de exigir convite novo — a pessoa nunca saiu da
 * clínica, só perdeu o acesso.
 */
export async function reactivateSeat(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext({ skipBillingGate: true });
  const denied = assertCanManageBilling(ctx.memberRole);
  if (denied) return { ok: false, error: denied };

  const parsed = z.object({ userId: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Dados inválidos." };

  const member = await prisma.member.findFirst({
    where: { organizationId: ctx.tenantId, userId: parsed.data.userId },
  });
  if (!member) return { ok: false, error: "Pessoa não encontrada nesta clínica." };
  if (member.seatState === "ACTIVE") return { ok: true };

  // Reativar consome assento: respeita o teto do plano como qualquer convite.
  if (member.role.includes("MEDICO")) {
    const { assertDoctorWithinPlan } = await import("./team");
    const overLimit = await assertDoctorWithinPlan(ctx.tenantId);
    if (overLimit) return { ok: false, error: overLimit };
  }

  await prisma.member.update({
    where: { id: member.id },
    data: { seatState: "ACTIVE", seatChangedAt: new Date(), seatReason: "reativado" },
  });
  await withTenant(ctx.tenantId, (tx) =>
    tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "seat.reactivated",
        metadata: { targetUserId: parsed.data.userId },
      },
    }),
  );

  const { syncSeatQuantity } = await import("@/lib/billing");
  await syncSeatQuantity(ctx.tenantId);
  revalidatePath(COBRANCA);
  return { ok: true };
}
