"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { prisma, withTenant } from "@repo/db";
import {
  ArchiveFinanceAccountSchema,
  CancelTransactionSchema,
  ClosePayoutSchema,
  CreateTransactionSchema,
  CreateTransferSchema,
  DeleteFinanceCategorySchema,
  DeletePayoutRuleSchema,
  ExportFinanceLedgerSchema,
  FINANCE_STATUS_LABEL,
  PAYMENT_METHOD_LABEL,
  RecordPaymentSchema,
  SetClinicPricingSchema,
  SettleTransactionSchema,
  UpdateTransactionSchema,
  UpsertFinanceAccountSchema,
  UpsertFinanceCategorySchema,
  UpsertPayoutRuleSchema,
  can,
} from "@repo/contracts";
import { buildInstallments, computePayout, expandMonthlyRecurrence } from "@repo/core";
import { requireAppContext, type AppContext } from "@/lib/app-context";
import { assertTenantMember } from "@/lib/authz";
import {
  cardFeeCents,
  ensureFinanceDefaults,
  parseDateInput,
  periodRange,
  systemCategoryId,
} from "@/lib/finance";
import {
  FINANCE_EXPORT_MAX,
  FINANCE_LEDGER_ORDER,
  financeLedgerWhere,
} from "@/lib/finance-query";
import { tenantDb } from "@/lib/tenant";
import { buildStorage } from "@/lib/scribe-services";
import { renderReceiptPdf } from "@/lib/pdf";

/**
 * Financeiro v2 (Épico 12) — ledger único FinanceTransaction (§5.2).
 * RBAC granular: ADMIN tudo · MEDICO read_own (próprias receitas + repasse) ·
 * SECRETARIA record_income (lança/edita recebimentos, sem despesas nem
 * agregados). Padrão universal: requireAppContext → Zod → withTenant +
 * AuditLog na MESMA transação → revalidatePath → ActionResult.
 */

type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

const FINANCE_PATHS = ["/financeiro", "/ajustes/financeiro", "/agenda"];
function revalidateFinance() {
  for (const path of FINANCE_PATHS) revalidatePath(path);
}

/** Permissão por natureza do lançamento (receita = recepção; despesa = gestão). */
function canOperate(ctx: AppContext, type: "RECEITA" | "DESPESA" | "TRANSFERENCIA") {
  if (type === "RECEITA") {
    return (
      can(ctx.memberRole, "financeiro", "record_income") ||
      can(ctx.memberRole, "financeiro", "manage_expenses")
    );
  }
  return can(ctx.memberRole, "financeiro", "manage_expenses");
}

/* ── Lançamentos (avulso, parcelado, recorrente) ──────────────────────── */

export async function createTransaction(
  input: unknown,
): Promise<ActionResult<{ ids: string[] }>> {
  const ctx = await requireAppContext();
  const parsed = CreateTransactionSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const data = parsed.data;
  if (!canOperate(ctx, data.type)) {
    return { ok: false, error: "Você não tem permissão para este lançamento." };
  }

  try {
    const ids = await withTenant(ctx.tenantId, async (tx) => {
      await ensureFinanceDefaults(tx, ctx.tenantId);
      if (data.categoryId) {
        const category = await tx.financeCategory.findUnique({
          where: { id: data.categoryId },
          select: { type: true },
        });
        if (!category || category.type !== data.type) {
          throw new Error("Categoria não pertence a este tipo de lançamento.");
        }
      }
      if (data.accountId) {
        const account = await tx.financeAccount.findUnique({
          where: { id: data.accountId },
          select: { archived: true },
        });
        if (!account || account.archived) throw new Error("Conta indisponível.");
      }
      // Guarda de tenant: patientId vem do cliente e a FK é simples — sem esta
      // checagem, um id de outra clínica seria gravado no ledger (mesma classe
      // do bug de Appointment cross-tenant).
      if (data.patientId) {
        const patient = await tx.patient.findUnique({
          where: { id: data.patientId },
          select: { id: true },
        });
        if (!patient) throw new Error("Paciente não encontrado.");
      }
      // professionalId é id de PESSOA vindo do cliente e entra no cálculo de
      // repasse — member/user são da camada de auth (sem RLS), então precisa da
      // guarda explícita (Épico 14, 5.2).
      if (data.professionalId) {
        await assertTenantMember(ctx.tenantId, data.professionalId);
      }

      const firstDue = parseDateInput(data.dueDateISO);
      const base = {
        tenantId: ctx.tenantId,
        type: data.type,
        status: "PREVISTO" as const,
        categoryId: data.categoryId ?? null,
        accountId: data.accountId ?? null,
        patientId: data.patientId ?? null,
        professionalId: data.professionalId ?? null,
        notes: data.notes ?? null,
        createdBy: ctx.userId,
      };

      const created: string[] = [];
      if (data.installments && data.installments > 1) {
        const groupId = randomUUID();
        const parts = buildInstallments({
          totalCents: data.amountCents,
          count: data.installments,
          firstDueDate: firstDue,
        });
        for (const part of parts) {
          const row = await tx.financeTransaction.create({
            data: {
              ...base,
              description: data.description,
              amountCents: part.amountCents,
              competenceAt: part.dueDate,
              dueDate: part.dueDate,
              groupId,
              installmentIndex: part.index,
              installmentCount: part.count,
            },
            select: { id: true },
          });
          created.push(row.id);
        }
      } else if (data.recurringMonths) {
        const groupId = randomUUID();
        const dates = expandMonthlyRecurrence({
          anchor: firstDue,
          months: data.recurringMonths,
        });
        for (const due of dates) {
          const row = await tx.financeTransaction.create({
            data: {
              ...base,
              description: data.description,
              amountCents: data.amountCents,
              competenceAt: due,
              dueDate: due,
              groupId,
              recurring: true,
            },
            select: { id: true },
          });
          created.push(row.id);
        }
      } else {
        const row = await tx.financeTransaction.create({
          data: {
            ...base,
            description: data.description,
            amountCents: data.amountCents,
            competenceAt: firstDue,
            dueDate: firstDue,
          },
          select: { id: true },
        });
        created.push(row.id);
      }

      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "finance.tx.created",
          metadata: {
            type: data.type,
            amountCents: data.amountCents,
            count: created.length,
            firstId: created[0],
          },
        },
      });
      return created;
    });
    revalidateFinance();
    return { ok: true, data: { ids } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao lançar." };
  }
}

/* ── Baixa (total ou parcial) ─────────────────────────────────────────── */

export async function settleTransaction(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const parsed = SettleTransactionSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const data = parsed.data;

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const target = await tx.financeTransaction.findUnique({ where: { id: data.id } });
      if (!target) throw new Error("Lançamento não encontrado.");
      if (target.type === "TRANSFERENCIA") {
        throw new Error("Transferência não recebe baixa.");
      }
      if (!canOperate(ctx, target.type)) {
        throw new Error("Você não tem permissão para dar baixa neste lançamento.");
      }
      if (target.status !== "PREVISTO") {
        throw new Error("Este lançamento já foi baixado. Estorne antes de alterar.");
      }
      const account = await tx.financeAccount.findUnique({
        where: { id: data.accountId },
      });
      if (!account || account.archived) throw new Error("Conta indisponível.");

      const paidAt = data.paidAtISO ? parseDateInput(data.paidAtISO) : new Date();
      const paidAmount = data.paidAmountCents ?? target.amountCents;
      if (paidAmount > target.amountCents) {
        throw new Error("Valor da baixa maior que o previsto. Edite o lançamento antes.");
      }
      const fee =
        target.type === "RECEITA"
          ? cardFeeCents(paidAmount, data.method, account.cardFeeBps)
          : 0;

      await tx.financeTransaction.update({
        where: { id: target.id },
        data: {
          status: "REALIZADO",
          amountCents: paidAmount,
          feeCents: fee,
          method: data.method,
          accountId: account.id,
          paidAt,
        },
      });

      // Baixa parcial: o restante segue em aberto como novo PREVISTO no grupo.
      const remainder = target.amountCents - paidAmount;
      if (remainder > 0) {
        await tx.financeTransaction.create({
          data: {
            tenantId: ctx.tenantId,
            type: target.type,
            status: "PREVISTO",
            description: `${target.description} (restante)`,
            amountCents: remainder,
            categoryId: target.categoryId,
            accountId: target.accountId,
            competenceAt: target.competenceAt,
            dueDate: target.dueDate,
            groupId: target.groupId ?? target.id,
            appointmentId: target.appointmentId,
            professionalId: target.professionalId,
            patientId: target.patientId,
            createdBy: ctx.userId,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "finance.tx.settled",
          metadata: {
            id: target.id,
            paidAmountCents: paidAmount,
            feeCents: fee,
            method: data.method,
            partial: remainder > 0,
          },
        },
      });
    });
    revalidateFinance();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha na baixa." };
  }
}

/* ── Edição e cancelamento/estorno ────────────────────────────────────── */

export async function updateTransaction(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const parsed = UpdateTransactionSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const data = parsed.data;

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const target = await tx.financeTransaction.findUnique({ where: { id: data.id } });
      if (!target) throw new Error("Lançamento não encontrado.");
      if (target.type === "TRANSFERENCIA") {
        throw new Error("Transferência não é editável. Cancele e lance de novo.");
      }
      if (!canOperate(ctx, target.type)) {
        throw new Error("Você não tem permissão para editar este lançamento.");
      }
      if (target.status !== "PREVISTO") {
        throw new Error("Lançamento realizado não é editável. Estorne antes.");
      }
      if (data.categoryId) {
        const category = await tx.financeCategory.findUnique({
          where: { id: data.categoryId },
          select: { type: true },
        });
        if (!category || category.type !== target.type) {
          throw new Error("Categoria não pertence a este tipo de lançamento.");
        }
      }

      const shared = {
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.amountCents !== undefined ? { amountCents: data.amountCents } : {}),
        ...(data.categoryId !== undefined ? { categoryId: data.categoryId } : {}),
        ...(data.accountId !== undefined ? { accountId: data.accountId } : {}),
        ...(data.notes !== undefined ? { notes: data.notes } : {}),
      };

      // Vencimento muda SÓ a ocorrência atual (série mantém as datas).
      const due = data.dueDateISO ? parseDateInput(data.dueDateISO) : undefined;
      await tx.financeTransaction.update({
        where: { id: target.id },
        data: { ...shared, ...(due ? { dueDate: due, competenceAt: due } : {}) },
      });

      let affected = 1;
      if (data.scope === "futuras" && target.groupId) {
        const future = await tx.financeTransaction.updateMany({
          where: {
            groupId: target.groupId,
            status: "PREVISTO",
            dueDate: { gt: target.dueDate },
          },
          data: shared,
        });
        affected += future.count;
      }

      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "finance.tx.updated",
          metadata: { id: target.id, scope: data.scope, affected },
        },
      });
    });
    revalidateFinance();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao editar." };
  }
}

export async function cancelTransaction(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const parsed = CancelTransactionSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const data = parsed.data;

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const target = await tx.financeTransaction.findUnique({ where: { id: data.id } });
      if (!target) throw new Error("Lançamento não encontrado.");
      if (!canOperate(ctx, target.type)) {
        throw new Error("Você não tem permissão para cancelar este lançamento.");
      }

      if (target.type === "TRANSFERENCIA") {
        // Cancela o PAR atômico (as duas pernas do groupId).
        await tx.financeTransaction.deleteMany({
          where: { groupId: target.groupId ?? target.id, type: "TRANSFERENCIA" },
        });
        await tx.auditLog.create({
          data: {
            tenantId: ctx.tenantId,
            userId: ctx.userId,
            action: "finance.transfer.cancelled",
            metadata: { groupId: target.groupId },
          },
        });
        return;
      }

      if (target.status === "REALIZADO") {
        // Estorno: volta a PREVISTO limpando o pagamento (valor não se edita).
        await tx.financeTransaction.update({
          where: { id: target.id },
          data: {
            status: "PREVISTO",
            paidAt: null,
            method: null,
            feeCents: 0,
            receiptPdfKey: null,
          },
        });
        await tx.auditLog.create({
          data: {
            tenantId: ctx.tenantId,
            userId: ctx.userId,
            action: "finance.tx.reversed",
            metadata: { id: target.id },
          },
        });
        return;
      }

      let removed = 1;
      await tx.financeTransaction.delete({ where: { id: target.id } });
      if (data.scope === "futuras" && target.groupId) {
        const future = await tx.financeTransaction.deleteMany({
          where: {
            groupId: target.groupId,
            status: "PREVISTO",
            dueDate: { gt: target.dueDate },
          },
        });
        removed += future.count;
      }
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "finance.tx.cancelled",
          metadata: { id: target.id, scope: data.scope, removed },
        },
      });
    });
    revalidateFinance();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao cancelar." };
  }
}

/* ── Transferência entre contas (par atômico) ─────────────────────────── */

export async function createTransfer(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "financeiro", "manage_expenses")) {
    return { ok: false, error: "Somente a gestão movimenta entre contas." };
  }
  const parsed = CreateTransferSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const data = parsed.data;

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const [from, to] = await Promise.all([
        tx.financeAccount.findUnique({ where: { id: data.fromAccountId } }),
        tx.financeAccount.findUnique({ where: { id: data.toAccountId } }),
      ]);
      if (!from || from.archived || !to || to.archived) {
        throw new Error("Conta de origem ou destino indisponível.");
      }
      const when = parseDateInput(data.dateISO);
      const groupId = randomUUID();
      // Par de transações: perna de saída NEGATIVA + entrada POSITIVA, mesmo
      // groupId — a soma é zero e o cancelamento remove as duas juntas.
      await tx.financeTransaction.createMany({
        data: [
          {
            tenantId: ctx.tenantId,
            type: "TRANSFERENCIA",
            status: "REALIZADO",
            description: `Transferência para ${to.name}`,
            amountCents: -data.amountCents,
            accountId: from.id,
            competenceAt: when,
            dueDate: when,
            paidAt: when,
            groupId,
            notes: data.notes ?? null,
            createdBy: ctx.userId,
          },
          {
            tenantId: ctx.tenantId,
            type: "TRANSFERENCIA",
            status: "REALIZADO",
            description: `Transferência de ${from.name}`,
            amountCents: data.amountCents,
            accountId: to.id,
            competenceAt: when,
            dueDate: when,
            paidAt: when,
            groupId,
            notes: data.notes ?? null,
            createdBy: ctx.userId,
          },
        ],
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "finance.transfer.created",
          metadata: {
            groupId,
            fromAccountId: from.id,
            toAccountId: to.id,
            amountCents: data.amountCents,
          },
        },
      });
    });
    revalidateFinance();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha na transferência." };
  }
}

/* ── Contas, categorias e regras (Ajustes, ADMIN) ─────────────────────── */

export async function upsertFinanceAccount(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "financeiro", "manage_settings")) {
    return { ok: false, error: "Somente a gestão configura contas." };
  }
  const parsed = UpsertFinanceAccountSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const data = parsed.data;

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      if (data.id) {
        await tx.financeAccount.update({
          where: { id: data.id },
          data: {
            name: data.name,
            kind: data.kind,
            initialCents: data.initialCents,
            cardFeeBps: data.cardFeeBps ?? null,
          },
        });
      } else {
        await tx.financeAccount.create({
          data: {
            tenantId: ctx.tenantId,
            name: data.name,
            kind: data.kind,
            initialCents: data.initialCents,
            cardFeeBps: data.cardFeeBps ?? null,
          },
        });
      }
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "finance.account.saved",
          metadata: { id: data.id ?? "nova", name: data.name, kind: data.kind },
        },
      });
    });
    revalidateFinance();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao salvar a conta." };
  }
}

export async function archiveFinanceAccount(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "financeiro", "manage_settings")) {
    return { ok: false, error: "Somente a gestão configura contas." };
  }
  const parsed = ArchiveFinanceAccountSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Dados inválidos." };

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      if (parsed.data.archived) {
        const active = await tx.financeAccount.count({ where: { archived: false } });
        if (active <= 1) {
          throw new Error("Mantenha ao menos uma conta ativa.");
        }
      }
      await tx.financeAccount.update({
        where: { id: parsed.data.id },
        data: { archived: parsed.data.archived },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "finance.account.archived",
          metadata: { id: parsed.data.id, archived: parsed.data.archived },
        },
      });
    });
    revalidateFinance();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao arquivar." };
  }
}

export async function upsertFinanceCategory(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "financeiro", "manage_settings")) {
    return { ok: false, error: "Somente a gestão configura categorias." };
  }
  const parsed = UpsertFinanceCategorySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const data = parsed.data;

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      if (data.id) {
        const category = await tx.financeCategory.findUnique({ where: { id: data.id } });
        if (!category) throw new Error("Categoria não encontrada.");
        if (category.system) throw new Error("Categoria padrão não pode ser renomeada.");
        await tx.financeCategory.update({
          where: { id: data.id },
          data: { name: data.name },
        });
      } else {
        await tx.financeCategory.create({
          data: { tenantId: ctx.tenantId, name: data.name, type: data.type },
        });
      }
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "finance.category.saved",
          metadata: { id: data.id ?? "nova", name: data.name, type: data.type },
        },
      });
    });
    revalidateFinance();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao salvar." };
  }
}

/**
 * Excluir categoria — ou ARQUIVAR, quando ela já tem lançamentos (o histórico
 * financeiro não pode perder a classificação).
 *
 * Épico 20, Bloco 5.1: a action decidia entre excluir e arquivar e devolvia
 * um `{ ok: true }` mudo; a UI então dizia "Categoria removida." sempre. Quem
 * arquivava lia "removida", ia conferir e a categoria continuava na lista.
 * Agora o resultado carrega `archived`, e quem avisa a pessoa é o que de fato
 * aconteceu.
 */
export async function deleteFinanceCategory(
  input: unknown,
): Promise<ActionResult<{ archived: boolean; transactions: number }>> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "financeiro", "manage_settings")) {
    return { ok: false, error: "Somente a gestão configura categorias." };
  }
  const parsed = DeleteFinanceCategorySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Dados inválidos." };

  try {
    const outcome = await withTenant(ctx.tenantId, async (tx) => {
      const category = await tx.financeCategory.findUnique({
        where: { id: parsed.data.id },
        include: { _count: { select: { transactions: true } } },
      });
      if (!category) throw new Error("Categoria não encontrada.");
      if (category.system) throw new Error("Categoria padrão não pode ser excluída.");
      const transactions = category._count.transactions;
      const archived = transactions > 0;
      if (archived) {
        // Em uso: arquiva em vez de excluir (histórico preservado).
        await tx.financeCategory.update({
          where: { id: category.id },
          data: { archived: true },
        });
      } else {
        await tx.financeCategory.delete({ where: { id: category.id } });
      }
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "finance.category.deleted",
          metadata: { id: category.id, archivedInstead: archived },
        },
      });
      return { archived, transactions };
    });
    revalidateFinance();
    return { ok: true, data: outcome };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao excluir." };
  }
}

export async function upsertPayoutRule(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "financeiro", "manage_settings")) {
    return { ok: false, error: "Somente a gestão configura repasses." };
  }
  const parsed = UpsertPayoutRuleSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const data = parsed.data;

  try {
    // Regra de repasse é a base do cálculo do que se paga a alguém: o
    // professionalId precisa ser membro desta clínica (Épico 14, 5.2).
    await assertTenantMember(ctx.tenantId, data.professionalId);
    await withTenant(ctx.tenantId, async (tx) => {
      await tx.payoutRule.upsert({
        where: {
          tenantId_professionalId: {
            tenantId: ctx.tenantId,
            professionalId: data.professionalId,
          },
        },
        create: {
          tenantId: ctx.tenantId,
          professionalId: data.professionalId,
          mode: data.mode,
          percentBps: data.mode === "PERCENTUAL" ? data.percentBps : null,
          fixedCents: data.mode === "FIXO" ? data.fixedCents : null,
          base: data.base,
          active: data.active,
        },
        update: {
          mode: data.mode,
          percentBps: data.mode === "PERCENTUAL" ? data.percentBps : null,
          fixedCents: data.mode === "FIXO" ? data.fixedCents : null,
          base: data.base,
          active: data.active,
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "finance.payout_rule.saved",
          metadata: { professionalId: data.professionalId, mode: data.mode, base: data.base },
        },
      });
    });
    revalidateFinance();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao salvar a regra." };
  }
}

export async function deletePayoutRule(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "financeiro", "manage_settings")) {
    return { ok: false, error: "Somente a gestão configura repasses." };
  }
  const parsed = DeletePayoutRuleSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Dados inválidos." };

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      await tx.payoutRule.deleteMany({
        where: { professionalId: parsed.data.professionalId },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "finance.payout_rule.deleted",
          metadata: { professionalId: parsed.data.professionalId },
        },
      });
    });
    revalidateFinance();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao remover." };
  }
}

/* ── Repasses: prévia e fechamento de período ─────────────────────────── */

export interface PayoutPreviewRow {
  professionalId: string;
  name: string;
  mode: "PERCENTUAL" | "FIXO";
  base: "BRUTO" | "LIQUIDO";
  percentBps: number | null;
  fixedCents: number | null;
  count: number;
  grossCents: number;
  netCents: number;
  payoutCents: number;
  alreadyClosed: boolean;
}

async function buildPayoutPreview(
  ctx: AppContext,
  period: string,
  professionalId?: string,
): Promise<PayoutPreviewRow[]> {
  const { start, end } = periodRange(period);
  return withTenant(ctx.tenantId, async (tx) => {
    const rules = await tx.payoutRule.findMany({
      where: { active: true, ...(professionalId ? { professionalId } : {}) },
    });
    if (rules.length === 0) return [];

    const rows: PayoutPreviewRow[] = [];
    for (const rule of rules) {
      const items = await tx.financeTransaction.findMany({
        where: {
          type: "RECEITA",
          status: "REALIZADO",
          appointmentId: { not: null },
          professionalId: rule.professionalId,
          paidAt: { gte: start, lte: end },
        },
        select: { amountCents: true, feeCents: true },
      });
      const result = computePayout(
        {
          mode: rule.mode,
          percentBps: rule.percentBps,
          fixedCents: rule.fixedCents,
          base: rule.base,
        },
        items,
      );
      const closed = await tx.financeTransaction.findFirst({
        where: { groupId: `payout:${rule.professionalId}:${period}` },
        select: { id: true },
      });
      rows.push({
        professionalId: rule.professionalId,
        name: "",
        mode: rule.mode,
        base: rule.base,
        percentBps: rule.percentBps,
        fixedCents: rule.fixedCents,
        count: result.count,
        grossCents: result.grossCents,
        netCents: result.netCents,
        payoutCents: result.payoutCents,
        alreadyClosed: !!closed,
      });
    }
    return rows;
  }).then(async (rows) => {
    const users = await prisma.user.findMany({
      where: { id: { in: rows.map((r) => r.professionalId) } },
      select: { id: true, name: true },
    });
    const nameOf = new Map(users.map((u) => [u.id, u.name]));
    return rows.map((r) => ({ ...r, name: nameOf.get(r.professionalId) ?? r.professionalId }));
  });
}

export async function getPayoutPreview(
  input: unknown,
): Promise<ActionResult<{ rows: PayoutPreviewRow[] }>> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "financeiro", "manage_expenses")) {
    return { ok: false, error: "Somente a gestão fecha repasses." };
  }
  const parsed = ClosePayoutSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  try {
    const rows = await buildPayoutPreview(ctx, parsed.data.period, parsed.data.professionalId);
    return { ok: true, data: { rows } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha na prévia." };
  }
}

export async function closePayout(
  input: unknown,
): Promise<ActionResult<{ closed: number }>> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "financeiro", "manage_expenses")) {
    return { ok: false, error: "Somente a gestão fecha repasses." };
  }
  const parsed = ClosePayoutSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const { period, professionalId } = parsed.data;

  try {
    const preview = await buildPayoutPreview(ctx, period, professionalId);
    const toClose = preview.filter((r) => !r.alreadyClosed && r.payoutCents > 0);
    if (toClose.length === 0) {
      return { ok: false, error: "Nada a fechar neste período." };
    }

    const [year = 0, month = 1] = period.split("-").map(Number);
    const dueDate = new Date(year, month, 5, 12); // dia 5 do mês seguinte
    const competenceAt = new Date(year, month, 0, 12); // último dia do período
    const periodLabel = `${String(month).padStart(2, "0")}/${year}`;

    await withTenant(ctx.tenantId, async (tx) => {
      await ensureFinanceDefaults(tx, ctx.tenantId);
      const repasseCategory = await systemCategoryId(tx, ctx.tenantId, "DESPESA", "Repasse");
      for (const row of toClose) {
        // groupId determinístico = idempotência do fechamento por período.
        const groupId = `payout:${row.professionalId}:${period}`;
        const existing = await tx.financeTransaction.findFirst({
          where: { groupId },
          select: { id: true },
        });
        if (existing) continue;
        await tx.financeTransaction.create({
          data: {
            tenantId: ctx.tenantId,
            type: "DESPESA",
            status: "PREVISTO",
            description: `Repasse ${periodLabel}: ${row.name}`,
            amountCents: row.payoutCents,
            categoryId: repasseCategory,
            competenceAt,
            dueDate,
            groupId,
            professionalId: row.professionalId,
            notes: `${row.count} consulta(s) recebida(s) no período. Base ${row.base === "LIQUIDO" ? "líquida" : "bruta"}: ${(row.base === "LIQUIDO" ? row.netCents : row.grossCents) / 100} BRL.`,
            createdBy: ctx.userId,
          },
        });
      }
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "finance.payout.closed",
          metadata: {
            period,
            professionals: toClose.map((r) => r.professionalId),
            totalCents: toClose.reduce((s, r) => s + r.payoutCents, 0),
          },
        },
      });
    });
    revalidateFinance();
    return { ok: true, data: { closed: toClose.length } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha no fechamento." };
  }
}

/* ── Comprovante (anexo no storage, prefixo finance/) ─────────────────── */

const ATTACHMENT_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
]);
const ATTACHMENT_MAX_BYTES = 8 * 1024 * 1024;

export async function uploadFinanceAttachment(
  formData: FormData,
): Promise<ActionResult> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "financeiro", "manage_expenses")) {
    return { ok: false, error: "Somente a gestão anexa comprovantes." };
  }
  const transactionId = formData.get("transactionId");
  const file = formData.get("file");
  if (typeof transactionId !== "string" || !transactionId || !(file instanceof File)) {
    return { ok: false, error: "Envie o arquivo do comprovante." };
  }
  if (!ATTACHMENT_TYPES.has(file.type)) {
    return { ok: false, error: "Formato não aceito. Use PDF, PNG, JPG ou WEBP." };
  }
  if (file.size > ATTACHMENT_MAX_BYTES) {
    return { ok: false, error: "Arquivo acima de 8 MB. Reduza e tente de novo." };
  }

  try {
    const target = await withTenant(ctx.tenantId, (tx) =>
      tx.financeTransaction.findUnique({
        where: { id: transactionId },
        select: { id: true, attachmentKey: true },
      }),
    );
    if (!target) return { ok: false, error: "Lançamento não encontrado." };

    const safeName = (file.name || "comprovante")
      .replace(/[^\p{L}\p{N}.\-_]+/gu, "-")
      .slice(-80);
    const key = `finance/${ctx.tenantId}/${target.id}/${Date.now()}-${safeName}`;
    const storage = buildStorage();
    await storage.putObject(
      { key, contentType: file.type },
      new Uint8Array(await file.arrayBuffer()),
    );
    if (target.attachmentKey) {
      await storage.deleteObject(target.attachmentKey).catch(() => undefined);
    }

    await withTenant(ctx.tenantId, async (tx) => {
      await tx.financeTransaction.update({
        where: { id: target.id },
        data: { attachmentKey: key },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "finance.attachment.uploaded",
          metadata: { id: target.id, key },
        },
      });
    });
    revalidateFinance();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha no envio." };
  }
}

export async function getFinanceAttachmentUrl(
  transactionId: string,
): Promise<ActionResult<{ url: string }>> {
  const ctx = await requireAppContext();
  const allowed =
    can(ctx.memberRole, "financeiro", "read_all") ||
    can(ctx.memberRole, "financeiro", "manage_expenses");
  if (!allowed) {
    return { ok: false, error: "Você não tem acesso a este comprovante." };
  }

  try {
    const target = await withTenant(ctx.tenantId, (tx) =>
      tx.financeTransaction.findUnique({
        where: { id: transactionId },
        select: { attachmentKey: true },
      }),
    );
    if (!target?.attachmentKey) {
      return { ok: false, error: "Este lançamento não tem comprovante." };
    }
    const { url } = await buildStorage().getDownloadUrl(target.attachmentKey, 900);
    return { ok: true, data: { url } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao abrir." };
  }
}

/* ── Recibo (por transação de receita paga) ───────────────────────────── */

export async function issueReceipt(
  transactionId: string,
): Promise<ActionResult<{ url: string }>> {
  const ctx = await requireAppContext();
  // Recibo é operação FINANCEIRA, não de documento clínico (Épico 14, 5.4):
  // gatear por `document:read` deixava qualquer MEDICO emitir recibo da receita
  // de outro profissional. Gestão e recepção emitem qualquer um; o profissional
  // só do próprio (read_own) — a checagem de dono vem depois de carregar.
  const canAllFinance = can(ctx.memberRole, "financeiro", "read_all");
  const canRecordIncome = can(ctx.memberRole, "financeiro", "record_income");
  const canOwnFinance = can(ctx.memberRole, "financeiro", "read_own");
  if (!canAllFinance && !canRecordIncome && !canOwnFinance) {
    return { ok: false, error: "Você não tem permissão para emitir recibos." };
  }

  try {
    const target = await withTenant(ctx.tenantId, (tx) =>
      tx.financeTransaction.findUnique({ where: { id: transactionId } }),
    );
    if (!target || target.type !== "RECEITA") {
      return { ok: false, error: "Lançamento não encontrado." };
    }
    // Quem só tem read_own emite recibo apenas da própria receita.
    if (
      !canAllFinance &&
      !canRecordIncome &&
      target.professionalId !== ctx.userId
    ) {
      return { ok: false, error: "Este lançamento é de outro profissional." };
    }
    if (target.status !== "REALIZADO" || target.amountCents <= 0) {
      return { ok: false, error: "Recibo só para receita recebida." };
    }

    const storage = buildStorage();
    let key = target.receiptPdfKey;
    if (!key) {
      const [issuer, patient] = await Promise.all([
        prisma.user.findUnique({
          where: { id: ctx.userId },
          select: { name: true, crm: true },
        }),
        target.patientId
          ? withTenant(ctx.tenantId, (tx) =>
              tx.patient.findUnique({
                where: { id: target.patientId! },
                select: { name: true },
              }),
            )
          : null,
      ]);
      const paidAt = target.paidAt ?? new Date();
      const pdf = await renderReceiptPdf({
        clinicName: ctx.clinicName,
        receiptNumber: target.id.slice(-8).toUpperCase(),
        patientName: patient?.name ?? "Paciente da clínica",
        description: `${target.description} em ${paidAt.toLocaleDateString("pt-BR")}`,
        amountCents: target.amountCents,
        methodLabel: target.method ? PAYMENT_METHOD_LABEL[target.method] : null,
        paidAt,
        issuerName: issuer?.name ?? ctx.userName,
        issuerCrm: issuer?.crm,
      });
      key = `receipts/${ctx.tenantId}/${target.id}.pdf`;
      await storage.putObject({ key, contentType: "application/pdf" }, pdf);
      await withTenant(ctx.tenantId, async (tx) => {
        await tx.financeTransaction.update({
          where: { id: target.id },
          data: { receiptPdfKey: key },
        });
        await tx.auditLog.create({
          data: {
            tenantId: ctx.tenantId,
            userId: ctx.userId,
            action: "receipt.issued",
            metadata: { transactionId: target.id, appointmentId: target.appointmentId },
          },
        });
      });
    }

    const { url } = await storage.getDownloadUrl(key, 900);
    revalidatePath("/financeiro");
    return { ok: true, data: { url } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao emitir o recibo." };
  }
}

/* ── Compat v1 adaptada ao ledger ─────────────────────────────────────── */

/**
 * Lançamento v1 por consulta, agora sobre o ledger: PAGO baixa a receita da
 * consulta na conta default; PENDENTE reabre; ISENTO zera com nota. Mantido
 * para chamadas antigas; a UI nova usa createTransaction/settleTransaction.
 */
export async function recordPayment(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  if (
    !can(ctx.memberRole, "financeiro", "record_income") &&
    !can(ctx.memberRole, "financeiro", "manage_expenses")
  ) {
    return { ok: false, error: "Você não tem permissão para lançar pagamentos." };
  }

  const parsed = RecordPaymentSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const { appointmentId, status, method, priceCents, paidAtISO, notes } = parsed.data;

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const appointment = await tx.appointment.findUnique({
        where: { id: appointmentId },
        select: {
          id: true,
          status: true,
          type: true,
          startsAt: true,
          doctorId: true,
          patientId: true,
        },
      });
      if (!appointment) throw new Error("Consulta não encontrada.");
      if (appointment.status === "CANCELADO") {
        throw new Error("Consulta cancelada não recebe lançamento.");
      }
      // Paciente por fora do include: se for um dado cross-tenant legado a
      // relação obrigatória estouraria o Prisma; aqui vira erro claro e a
      // action falha sem derrubar nada.
      const patient = await tx.patient.findUnique({
        where: { id: appointment.patientId },
        select: { id: true, name: true },
      });
      if (!patient) throw new Error("Paciente do agendamento indisponível.");

      await ensureFinanceDefaults(tx, ctx.tenantId);
      let target = await tx.financeTransaction.findFirst({
        where: { appointmentId, type: "RECEITA" },
        orderBy: { createdAt: "asc" },
      });
      if (!target) {
        const pricing = await tx.clinicPricing.findUnique({
          where: {
            tenantId_apptType: { tenantId: ctx.tenantId, apptType: appointment.type },
          },
        });
        const consultas = await systemCategoryId(tx, ctx.tenantId, "RECEITA", "Consultas");
        target = await tx.financeTransaction.create({
          data: {
            tenantId: ctx.tenantId,
            type: "RECEITA",
            status: "PREVISTO",
            description: `Consulta: ${patient.name}`,
            amountCents: priceCents ?? pricing?.priceCents ?? 0,
            categoryId: consultas,
            competenceAt: appointment.startsAt,
            dueDate: appointment.startsAt,
            appointmentId,
            professionalId: appointment.doctorId,
            patientId: patient.id,
            createdBy: ctx.userId,
          },
        });
      }

      if (status === "PAGO") {
        const account = await tx.financeAccount.findFirst({
          where: { archived: false },
          orderBy: { createdAt: "asc" },
        });
        if (!account) throw new Error("Cadastre uma conta em Ajustes antes de baixar.");
        const amount = priceCents ?? target.amountCents;
        await tx.financeTransaction.update({
          where: { id: target.id },
          data: {
            status: "REALIZADO",
            amountCents: amount,
            feeCents:
              method === "CARTAO" ? cardFeeCents(amount, method, account.cardFeeBps) : 0,
            method,
            accountId: account.id,
            paidAt: paidAtISO ? new Date(paidAtISO) : new Date(),
            ...(notes !== undefined ? { notes } : {}),
          },
        });
      } else if (status === "ISENTO") {
        await tx.financeTransaction.update({
          where: { id: target.id },
          data: {
            status: "REALIZADO",
            amountCents: 0,
            feeCents: 0,
            method: null,
            paidAt: new Date(),
            notes: [notes ?? target.notes, "Isento"].filter(Boolean).join(" | "),
          },
        });
      } else {
        await tx.financeTransaction.update({
          where: { id: target.id },
          data: {
            status: "PREVISTO",
            ...(priceCents !== undefined ? { amountCents: priceCents } : {}),
            feeCents: 0,
            method: null,
            paidAt: null,
            ...(notes !== undefined ? { notes } : {}),
          },
        });
      }

      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "payment.recorded",
          metadata: { appointmentId, transactionId: target.id, status },
        },
      });
    });
    revalidateFinance();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao lançar." };
  }
}

/* ── Preços default por tipo (v1, mantido em Ajustes → Financeiro) ────── */

export async function setClinicPricing(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "financeiro", "manage_settings")) {
    return { ok: false, error: "Somente a gestão configura preços." };
  }

  const parsed = SetClinicPricingSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  await withTenant(ctx.tenantId, async (tx) => {
    for (const { apptType, priceCents } of parsed.data.prices) {
      if (priceCents === null) {
        await tx.clinicPricing.deleteMany({ where: { apptType } });
      } else {
        await tx.clinicPricing.upsert({
          where: { tenantId_apptType: { tenantId: ctx.tenantId, apptType } },
          create: { tenantId: ctx.tenantId, apptType, priceCents },
          update: { priceCents },
        });
      }
    }
    await tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "pricing.updated",
        metadata: { prices: parsed.data.prices },
      },
    });
  });

  revalidatePath("/ajustes");
  revalidateFinance();
  return { ok: true };
}

/* ── Exportação do extrato ────────────────────────────────────────────── */

/** Uma linha do CSV/XLSX, já em pt-BR e pronta para virar planilha. */
export interface FinanceExportRow {
  tipo: string;
  situacao: string;
  descricao: string;
  valor: string;
  taxa: string;
  vencimento: string;
  pago_em: string;
  metodo: string;
  conta: string;
  categoria: string;
  profissional: string;
  paciente: string;
  parcela: string;
}

function brDate(date: Date | null): string {
  if (!date) return "";
  const d = String(date.getDate()).padStart(2, "0");
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${d}/${m}/${date.getFullYear()}`;
}

/**
 * Neutraliza fórmula em célula de planilha (CSV injection / CWE-1236).
 *
 * Excel e LibreOffice avaliam como FÓRMULA qualquer célula que comece com
 * `=`, `+`, `-`, `@`, TAB ou CR. A descrição de um lançamento é texto livre
 * que a recepção digita: alguém escreve `=HYPERLINK("https://…"&A2,"abrir")`
 * na descrição, a gestão exporta o mês e abre o arquivo, e a fórmula roda no
 * computador de quem abriu, com acesso às outras células do extrato.
 *
 * O apóstrofo à frente faz a planilha tratar como texto e não aparece na
 * célula. Aplicado no SERVIDOR, onde as linhas são montadas, para valer para
 * o CSV, o XLSX e qualquer consumidor futuro.
 */
function safeCell(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/**
 * Extrato completo do FILTRO — não da página (Épico 20, Bloco 3).
 *
 * ⚠️ Este é o bug clássico de quem pagina depois: a exportação vivia no
 * cliente, mapeando a prop `rows`, que passou a ser só a página visível. O
 * cliente exportaria achando que levou o mês e levaria 25 linhas. Por isso a
 * exportação virou SERVER ACTION: ela refaz a consulta com o mesmo `where` da
 * tela (lib/finance-query.ts) e devolve o conjunto inteiro.
 *
 * De quebra conserta dois defeitos antigos: o arquivo ignorava a aba ativa
 * (exportava receita, despesa e transferência juntas, sempre) e era limitado
 * ao `take: 1000` da lista sem avisar ninguém.
 *
 * O RBAC não é reaplicado à mão: vem do mesmo `financeLedgerWhere`, com as
 * permissões recalculadas AQUI a partir da sessão. Nada de confiar em papel
 * mandado pelo cliente.
 */
export async function exportFinanceLedger(
  input: unknown,
): Promise<
  ActionResult<{ rows: FinanceExportRow[]; total: number; truncated: boolean }>
> {
  const ctx = await requireAppContext();
  const permissions = {
    readAll: can(ctx.memberRole, "financeiro", "read_all"),
    readOwn: can(ctx.memberRole, "financeiro", "read_own"),
    recordIncome: can(ctx.memberRole, "financeiro", "record_income"),
  };
  if (!permissions.readAll && !permissions.readOwn && !permissions.recordIncome) {
    return { ok: false, error: "Você não tem acesso ao financeiro." };
  }

  const parsed = ExportFinanceLedgerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Filtro inválido." };
  const { tipo, ...filter } = parsed.data;

  const where = financeLedgerWhere({ filter, permissions, userId: ctx.userId });
  // A aba ativa entra aqui: o arquivo passa a corresponder ao que está na
  // tela, em vez de despejar os três tipos sempre.
  const scoped =
    tipo && tipo !== "TODOS" ? { AND: [where, { type: tipo }] } : where;

  const db = await tenantDb();
  const [total, records] = await Promise.all([
    db.financeTransaction.count({ where: scoped }),
    db.financeTransaction.findMany({
      where: scoped,
      include: {
        account: { select: { name: true } },
        category: { select: { name: true } },
      },
      orderBy: FINANCE_LEDGER_ORDER,
      take: FINANCE_EXPORT_MAX,
    }),
  ]);

  const professionalIds = [
    ...new Set(records.map((r) => r.professionalId).filter((v): v is string => !!v)),
  ];
  const patientIds = [
    ...new Set(records.map((r) => r.patientId).filter((v): v is string => !!v)),
  ];
  const [users, patients] = await Promise.all([
    professionalIds.length > 0
      ? prisma.user.findMany({
          where: { id: { in: professionalIds } },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
    patientIds.length > 0
      ? db.patient.findMany({
          where: { id: { in: patientIds } },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
  ]);
  const userName = new Map(users.map((u) => [u.id, u.name]));
  const patientName = new Map(patients.map((p) => [p.id, p.name]));

  // Todo campo de TEXTO LIVRE passa por safeCell. Os numéricos e as datas são
  // gerados aqui e não vêm do usuário.
  const rows: FinanceExportRow[] = records.map((r) => ({
    tipo: r.type,
    situacao: FINANCE_STATUS_LABEL[r.status],
    descricao: safeCell(r.description),
    valor: (r.amountCents / 100).toFixed(2),
    taxa: r.feeCents ? (r.feeCents / 100).toFixed(2) : "",
    vencimento: brDate(r.dueDate),
    pago_em: brDate(r.paidAt),
    metodo: r.method ? PAYMENT_METHOD_LABEL[r.method] : "",
    conta: safeCell(r.account?.name ?? ""),
    categoria: safeCell(r.category?.name ?? ""),
    profissional: safeCell(
      r.professionalId ? (userName.get(r.professionalId) ?? "") : "",
    ),
    paciente: safeCell(r.patientId ? (patientName.get(r.patientId) ?? "") : ""),
    parcela:
      r.installmentIndex && r.installmentCount
        ? `${r.installmentIndex}/${r.installmentCount}`
        : "",
  }));

  await withTenant(ctx.tenantId, (tx) =>
    tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "finance.exported",
        metadata: { total, exported: rows.length, tipo: tipo ?? "TODOS" },
      },
    }),
  );

  // Truncou? A UI AVISA. Cortar em silêncio é exatamente o que este bloco
  // veio consertar.
  return {
    ok: true,
    data: { rows, total, truncated: total > rows.length },
  };
}
