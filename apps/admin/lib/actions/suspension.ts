"use server";

import { revalidatePath } from "next/cache";
import {
  ReactivateTenantSchema,
  SUSPENSION_REASON_EMAIL_LABEL,
  SUSPENSION_REASON_LABEL,
  SUSPENSION_REASON_NOTIFICA_CLINICA,
  SuspendTenantSchema,
  suspensionIdempotencyKey,
} from "@repo/contracts";
import { requireAdminContext } from "@/lib/admin-context";
import { recordAdminAudit } from "@/lib/admin-audit";
import { sendEmail } from "@/lib/email";
import { capturarFalha } from "@/lib/observability";
import { ADMIN_COUPON_WRITE_LIMIT, ADMIN_RATE_LIMIT_MSG, rateLimit } from "@/lib/rate-limit";
import {
  SuspensionTenantNotFoundError,
  TenantAlreadySuspendedError,
  TenantNotSuspendedError,
  readAdminUsersParaAviso,
  readSubscriptionForSuspension,
  reactivateTenant,
  resolverAvisoDaClinica,
  suspendTenant,
} from "@/lib/business-data-access";
import {
  StripeAdminError,
  pausarCobrancaDaAssinatura,
  retomarCobrancaDaAssinatura,
} from "@/lib/stripe-admin";
import type { AdminActionResult } from "./clients";

/**
 * Suspender e reativar uma clínica (Sprint 8, features 8.3 — D61 a D66).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * A ORDEM É O SPRINT INTEIRO
 *
 * Suspender acontece em DOIS sistemas — o Stripe (pausa a cobrança) e o nosso
 * banco (corta o acesso) — e transação distribuída não existe. O que existe é
 * ORDEM e IDEMPOTÊNCIA.
 *
 * A regra que decide as duas ordens é uma só: **a clínica nunca pode ficar sem
 * acesso E sendo cobrada.**
 *
 *   suspender → STRIPE primeiro, banco depois
 *               falha do banco ⇒ pausada, acesso intacto
 *   reativar  → BANCO primeiro, Stripe depois
 *               falha do Stripe ⇒ acesso de volta, ainda pausada
 *
 * Nos dois sentidos o estado meio-aplicado deixa a clínica COM acesso e SEM ser
 * cobrada: ruim para nós, nunca para ela. Inverter qualquer um dos dois produz
 * exatamente o desfecho que a D61 existe para impedir — e o próximo passo de um
 * cliente sem acesso que recebe fatura é chargeback, não chamado.
 *
 * O instinto empurra para o outro lado (escreve local, depois integra). Se
 * alguém "arrumar" a ordem aqui, este comentário é o que precisa ser lido antes.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ESTADO MEIO-APLICADO NÃO É SILENCIOSO
 *
 * Quando o Stripe pausa e o banco falha, `tenant.suspension_partial` vai para a
 * trilha COM os dois identificadores, o Sentry recebe a exceção, e a tela diz o
 * estado REAL — nunca um sucesso otimista. É a mesma família do B70, que nasceu
 * exatamente de marcar "aplicada" sem aplicar.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ `requireAdminContext()` fica FORA de todo `try/catch`: ele sinaliza a
 * ausência de sessão com `redirect()` (exceção de controle do Next), e engoli-la
 * num catch transformaria "sem sessão" em "erro interno".
 */

/** Namespace próprio: o teto de suspender não divide balde com o de cupom. */
const chave = (acao: string, adminUserId: string) => `suspensao:${acao}:${adminUserId}`;

/** O 429 do contrato, numa forma só. */
function limiteEstourado<T>(): AdminActionResult<T> {
  return { ok: false, code: "rate_limit", error: ADMIN_RATE_LIMIT_MSG };
}

/** O que a tela mostra depois de suspender. */
export interface SuspendTenantData {
  suspensionId: string;
  suspendedAtISO: string;
  /** `false` quando não havia assinatura para pausar — e a tela DIZ isso. */
  cobrancaPausada: boolean;
}

export async function suspendTenantAction(
  input: unknown,
): Promise<AdminActionResult<SuspendTenantData>> {
  const ctx = await requireAdminContext();
  if (!rateLimit(chave("suspender", ctx.adminUserId), ADMIN_COUPON_WRITE_LIMIT)) {
    return limiteEstourado();
  }

  const parsed = SuspendTenantSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: "validation", error: "Dados inválidos para suspender a clínica." };
  }
  const { tenantId, reason, caseRef, criadoEm } = parsed.data;

  // ── 0) O que existe do outro lado, antes de tocar em qualquer sistema ──
  let stripeSubId: string | null;
  try {
    const alvo = await readSubscriptionForSuspension(tenantId);
    if (!alvo.existe) {
      return { ok: false, code: "not_found", error: "Esta clínica não existe mais." };
    }
    stripeSubId = alvo.stripeSubId;
  } catch (error) {
    await capturarFalha("[admin] suspendTenant: falha ao ler a assinatura", error, { tenantId });
    return { ok: false, code: "internal", error: "Não foi possível preparar a suspensão." };
  }

  // ── 1) STRIPE PRIMEIRO ──
  //
  // `stripeSubId` nulo NÃO é erro: clínica em onboarding ou INCOMPLETE não tem
  // cobrança para pausar. Tratar como falha deixaria sem suspender justamente a
  // clínica que nunca pagou — que é um dos casos que mais motiva suspender.
  let cobrancaPausada = false;
  if (stripeSubId) {
    try {
      const resultado = await pausarCobrancaDaAssinatura({
        stripeSubId,
        idempotencyKey: suspensionIdempotencyKey("pausar", tenantId, criadoEm),
      });
      cobrancaPausada = resultado.pausada;
      if (!resultado.pausada) {
        // Assinatura sumiu do Stripe (cancelada, id defasado). Não há cobrança
        // para pausar, então a suspensão segue — e o metadata registra que ela
        // seguiu sem pausa, para ninguém ler "suspensa" como "não está sendo
        // cobrada".
        stripeSubId = null;
      }
    } catch (error) {
      // Banco INTOCADO. A clínica continua ativa e cobrada — o estado de hoje,
      // ruim mas conhecido — em vez de sem acesso e cobrada.
      await capturarFalha("[admin] suspendTenant: Stripe recusou a pausa", error, {
        tenantId,
        stripeSubId,
        kind: error instanceof StripeAdminError ? error.kind : "desconhecido",
      });
      return {
        ok: false,
        code: "bad_gateway",
        error:
          "Não foi possível pausar a cobrança no Stripe. A clínica NÃO foi suspensa e continua com acesso — nada foi alterado.",
      };
    }
  }

  // ── 2) BANCO DEPOIS ──
  let gravado: { suspensionId: string; suspendedAt: Date };
  try {
    gravado = await suspendTenant({
      adminUserId: ctx.adminUserId,
      tenantId,
      reason,
      caseRef,
      stripeSubId,
    });
  } catch (error) {
    if (error instanceof TenantAlreadySuspendedError) {
      // Duplo-submit. O índice parcial recusou a segunda linha, e a pausa do
      // Stripe é idempotente pela chave — nada foi feito duas vezes.
      return { ok: false, code: "conflict", error: "Esta clínica já está suspensa." };
    }
    if (error instanceof SuspensionTenantNotFoundError) {
      return { ok: false, code: "not_found", error: "Esta clínica não existe mais." };
    }

    // ⚠️ O ESTADO MEIO-APLICADO. Stripe pausou, nós não gravamos.
    await capturarFalha(
      "[admin] INCONSISTÊNCIA: cobrança pausada no Stripe e suspensão NÃO gravada",
      error,
      { tenantId, stripeSubId, cobrancaPausada },
    );
    try {
      await recordAdminAudit({
        adminUserId: ctx.adminUserId,
        action: "tenant.suspension_partial",
        targetTenantId: tenantId,
        metadata: { reason, caseRef: caseRef ?? null, stripeSubId, cobrancaPausada },
      });
    } catch (erroDaTrilha) {
      console.error(
        "[admin] INCONSISTÊNCIA CRÍTICA (suspendTenant): cobrança pausada e a linha " +
          "`tenant.suspension_partial` NÃO foi gravada. Só o Sentry sabe.",
        { tenantId, stripeSubId, erroDaTrilha },
      );
    }
    return {
      ok: false,
      code: "internal",
      error:
        "A cobrança FOI pausada no Stripe, mas a suspensão não foi registrada — a clínica continua com acesso. Isso precisa ser resolvido à mão: verifique a assinatura no Stripe antes de tentar de novo.",
    };
  }

  // ── 3) Avisos. Depois do commit, e nunca derrubando a operação ──
  await avisar({
    tenantId,
    reason,
    caseRef,
    adminUserId: ctx.adminUserId,
    adminNome: ctx.adminUser.name ?? ctx.adminUser.email,
    cobrancaPausada,
  });

  revalidatePath("/clientes");
  revalidatePath(`/clientes/${tenantId}`);

  return {
    ok: true,
    data: {
      suspensionId: gravado.suspensionId,
      suspendedAtISO: gravado.suspendedAt.toISOString(),
      cobrancaPausada,
    },
  };
}

export async function reactivateTenantAction(
  input: unknown,
): Promise<AdminActionResult<{ reactivatedAtISO: string; cobrancaRetomada: boolean }>> {
  const ctx = await requireAdminContext();
  if (!rateLimit(chave("reativar", ctx.adminUserId), ADMIN_COUPON_WRITE_LIMIT)) {
    return limiteEstourado();
  }

  const parsed = ReactivateTenantSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: "validation", error: "Dados inválidos para reativar a clínica." };
  }
  const { tenantId, criadoEm } = parsed.data;

  // ── 1) BANCO PRIMEIRO (ordem inversa — ver o docblock do arquivo) ──
  let reactivatedAt: Date;
  let stripeSubId: string | null = null;
  try {
    const alvo = await readSubscriptionForSuspension(tenantId);
    stripeSubId = alvo.stripeSubId;
    const r = await reactivateTenant({ adminUserId: ctx.adminUserId, tenantId });
    reactivatedAt = r.reactivatedAt;
  } catch (error) {
    if (error instanceof TenantNotSuspendedError) {
      return { ok: false, code: "conflict", error: "Esta clínica não está suspensa." };
    }
    await capturarFalha("[admin] reactivateTenant falhou", error, { tenantId });
    return { ok: false, code: "internal", error: "Não foi possível reativar a clínica." };
  }

  // ── 2) STRIPE DEPOIS ──
  //
  // Falhar aqui deixa a clínica COM acesso e SEM cobrança — recuperável, e do
  // lado certo. O erro é honesto na tela: acesso voltou, cobrança não.
  let cobrancaRetomada = false;
  if (stripeSubId) {
    try {
      const r = await retomarCobrancaDaAssinatura({
        stripeSubId,
        idempotencyKey: suspensionIdempotencyKey("retomar", tenantId, criadoEm),
      });
      cobrancaRetomada = r.pausada;
    } catch (error) {
      await capturarFalha(
        "[admin] reactivateTenant: acesso devolvido e cobrança NÃO retomada",
        error,
        { tenantId, stripeSubId },
      );
      revalidatePath("/clientes");
      revalidatePath(`/clientes/${tenantId}`);
      return {
        ok: false,
        code: "bad_gateway",
        error:
          "O acesso da clínica foi devolvido, mas a cobrança continua pausada no Stripe. Retome a assinatura no painel do Stripe.",
      };
    }
  }

  revalidatePath("/clientes");
  revalidatePath(`/clientes/${tenantId}`);
  return {
    ok: true,
    data: { reactivatedAtISO: reactivatedAt.toISOString(), cobrancaRetomada },
  };
}

/* ── Os DOIS e-mails, e eles não dizem a mesma coisa ──────────────────── */

/**
 * Avisa a clínica e os demais admins.
 *
 * ⚠️ NENHUMA falha aqui derruba a suspensão: ela já aconteceu nos dois sistemas,
 * e desfazê-la porque o e-mail não saiu seria trocar um problema de comunicação
 * por um de acesso. Cada envio tem o próprio try/catch, e o que falhar vira
 * linha no Sentry.
 *
 * As duas mensagens são DIFERENTES de propósito (D62 + D64):
 *
 *   • A CLÍNICA lê o RÓTULO NEUTRO do código. "Uso ilícito ou fraude" é a
 *     classificação interna de uma suspeita — mandá-la nesse tom para quem
 *     depois se prove inocente é o parágrafo que reaparece numa ação judicial.
 *     E o e-mail diz que ela continua podendo exportar o acervo (D65) e abrir
 *     chamado, que são as duas saídas dela.
 *   • OS OUTROS ADMINS leem quem suspendeu quem e por quê, com o rótulo
 *     interno. Enquanto a DIV1 (RBAC) não fecha, este aviso é a mitigação que
 *     sobra: não impede ninguém de agir sozinho, mas impede de agir no escuro.
 */
async function avisar(input: {
  tenantId: string;
  reason: keyof typeof SUSPENSION_REASON_LABEL;
  caseRef?: string;
  adminUserId: string;
  adminNome: string;
  cobrancaPausada: boolean;
}): Promise<void> {
  const { tenantId, reason, caseRef, adminUserId, adminNome, cobrancaPausada } = input;

  // 1) A clínica — só nos motivos que a notificam (CONTA_DE_TESTE não).
  if (SUSPENSION_REASON_NOTIFICA_CLINICA[reason]) {
    try {
      const destino = await resolverAvisoDaClinica(tenantId);
      const nome = destino.clinicName ?? "sua clínica";
      for (const email of destino.emails) {
        await sendEmail({
          to: email,
          subject: "Acesso da clínica suspenso — Zyma",
          text: [
            `O acesso de ${nome} à Zyma foi suspenso por ${SUSPENSION_REASON_EMAIL_LABEL[reason]}.`,
            "",
            cobrancaPausada
              ? "A cobrança da assinatura foi PAUSADA: você não será cobrado enquanto a suspensão durar."
              : "Não havia assinatura ativa para pausar.",
            "",
            "O que continua disponível:",
            "- a exportação do acervo clínico da sua clínica;",
            "- a abertura de chamado no suporte, se você discordar desta decisão.",
            "",
            "Responda a este e-mail ou abra um chamado para falar com a gente.",
          ].join("\n"),
        });
      }
    } catch (error) {
      await capturarFalha("[admin] aviso de suspensão à clínica não saiu", error, { tenantId });
    }
  }

  // 2) Os demais admins — nos SEIS motivos, sem exceção (D64).
  try {
    const admins = await readAdminUsersParaAviso(adminUserId);
    for (const a of admins) {
      await sendEmail({
        to: a.email,
        subject: `[Zyma Admin] ${adminNome} suspendeu uma clínica`,
        text: [
          `${adminNome} suspendeu a clínica ${tenantId}.`,
          `Motivo: ${SUSPENSION_REASON_LABEL[reason]}.`,
          caseRef ? `Referência: ${caseRef}` : "Sem referência de caso.",
          cobrancaPausada ? "A cobrança foi pausada." : "Não havia assinatura para pausar.",
          "",
          "Você está recebendo isto porque o painel ainda não tem papéis (DIV1):",
          "qualquer admin pode suspender, e o aviso é o que impede alguém de agir no escuro.",
        ].join("\n"),
      });
    }
  } catch (error) {
    await capturarFalha("[admin] aviso de suspensão aos admins não saiu", error, { tenantId });
  }
}
