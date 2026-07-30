"use server";

import { revalidatePath } from "next/cache";
import { withTenant } from "@repo/db";
import {
  BulkCreatePatientsSchema,
  CreatePatientSchema,
  CreateStageSchema,
  DEFAULT_PATIENT_STAGES,
  DeletePatientSchema,
  DeleteStageSchema,
  MovePatientStageSchema,
  RenameStageSchema,
  ReorderStagesSchema,
  SetPatientArchivedSchema,
  UpdatePatientSchema,
  can,
  canHardDeletePatient,
} from "@repo/contracts";
import { requireAppContext } from "@/lib/app-context";

/**
 * Server actions do kanban de pacientes. Toda ação:
 *   1. resolve sessão/tenant/role (requireAppContext) — RBAC no SERVER;
 *   2. valida a entrada com Zod (@repo/contracts);
 *   3. roda em withTenant (RLS) gravando AuditLog na mesma transação.
 *
 * Retornam { ok } | { ok:false, error } — o client faz optimistic UI + rollback.
 */

type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

/** Gerenciar colunas é ação administrativa (handoff §11; matriz patientStage). */
function assertCanManageColumns(memberRole: string): string | null {
  return can(memberRole, "patientStage", "manage")
    ? null
    : "Apenas a gestão da clínica gerencia as colunas.";
}

/* ── Estágios (colunas) ───────────────────────────────────────────────── */

/** Garante as colunas default da clínica (seed lazy, 1º acesso ao kanban). */
export async function ensurePatientStages(): Promise<void> {
  const ctx = await requireAppContext();
  await withTenant(ctx.tenantId, async (tx) => {
    const count = await tx.patientStage.count();
    if (count > 0) return;
    await tx.patientStage.createMany({
      data: DEFAULT_PATIENT_STAGES.map((name, order) => ({
        tenantId: ctx.tenantId,
        name,
        order,
      })),
    });
    await tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "stages.seeded",
        metadata: { names: [...DEFAULT_PATIENT_STAGES] },
      },
    });
  });
}

export async function createStage(input: unknown): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireAppContext();
  const denied = assertCanManageColumns(ctx.memberRole);
  if (denied) return { ok: false, error: denied };

  const parsed = CreateStageSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Nome de coluna inválido." };

  const stage = await withTenant(ctx.tenantId, async (tx) => {
    const max = await tx.patientStage.aggregate({ _max: { order: true } });
    const created = await tx.patientStage.create({
      data: {
        tenantId: ctx.tenantId,
        name: parsed.data.name,
        order: (max._max.order ?? -1) + 1,
      },
    });
    await tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "stage.created",
        metadata: { stageId: created.id, name: created.name },
      },
    });
    return created;
  });

  revalidatePath("/pacientes");
  return { ok: true, data: { id: stage.id } };
}

export async function renameStage(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const denied = assertCanManageColumns(ctx.memberRole);
  if (denied) return { ok: false, error: denied };

  const parsed = RenameStageSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Nome de coluna inválido." };

  await withTenant(ctx.tenantId, async (tx) => {
    await tx.patientStage.update({
      where: { id: parsed.data.stageId },
      data: { name: parsed.data.name },
    });
    await tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "stage.renamed",
        metadata: { stageId: parsed.data.stageId, name: parsed.data.name },
      },
    });
  });

  revalidatePath("/pacientes");
  return { ok: true };
}

export async function deleteStage(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const denied = assertCanManageColumns(ctx.memberRole);
  if (denied) return { ok: false, error: denied };

  const parsed = DeleteStageSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Entrada inválida." };
  const { stageId, moveToStageId } = parsed.data;
  if (stageId === moveToStageId)
    return { ok: false, error: "Escolha outra coluna de destino." };

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const target = await tx.patientStage.findUnique({ where: { id: moveToStageId } });
      if (!target) throw new Error("Coluna de destino não existe.");
      const moved = await tx.patient.updateMany({
        where: { stageId },
        data: { stageId: moveToStageId },
      });
      await tx.patientStage.delete({ where: { id: stageId } });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "stage.deleted",
          metadata: { stageId, moveToStageId, patientsMoved: moved.count },
        },
      });
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao remover a coluna." };
  }

  revalidatePath("/pacientes");
  return { ok: true };
}

export async function reorderStages(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const denied = assertCanManageColumns(ctx.memberRole);
  if (denied) return { ok: false, error: denied };

  const parsed = ReorderStagesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Entrada inválida." };

  await withTenant(ctx.tenantId, async (tx) => {
    for (const [order, id] of parsed.data.orderedIds.entries()) {
      await tx.patientStage.update({ where: { id }, data: { order } });
    }
    await tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "stages.reordered",
        metadata: { orderedIds: parsed.data.orderedIds },
      },
    });
  });

  revalidatePath("/pacientes");
  return { ok: true };
}

/* ── Pacientes ────────────────────────────────────────────────────────── */

export async function movePatientStage(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  // requireAppContext RESOLVE o papel; quem APLICA é o can() (Épico 14, 5.1).
  if (!can(ctx.memberRole, "patient", "update")) {
    return { ok: false, error: "Você não tem permissão para mover pacientes." };
  }
  const parsed = MovePatientStageSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Entrada inválida." };

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const stage = await tx.patientStage.findUnique({
        where: { id: parsed.data.stageId },
      });
      if (!stage) throw new Error("Coluna não existe.");
      // update falha (P2025/RLS) se o paciente não for do tenant.
      await tx.patient.update({
        where: { id: parsed.data.patientId },
        data: { stageId: parsed.data.stageId },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "patient.stage_moved",
          metadata: {
            patientId: parsed.data.patientId,
            stageId: parsed.data.stageId,
            stageName: stage.name,
          },
        },
      });
    });
  } catch {
    return { ok: false, error: "Não foi possível mover o paciente." };
  }

  revalidatePath("/pacientes");
  return { ok: true };
}

export async function createPatient(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "patient", "create")) {
    return { ok: false, error: "Você não tem permissão para cadastrar pacientes." };
  }
  const parsed = CreatePatientSchema.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { ok: false, error: first?.message ?? "Dados inválidos." };
  }

  const patient = await withTenant(ctx.tenantId, async (tx) => {
    // stageId vem do cliente: sob RLS o findUnique só enxerga colunas desta
    // clínica, então id de outra clínica vira erro em vez de gravar (5.3).
    if (parsed.data.stageId) {
      const stage = await tx.patientStage.findUnique({
        where: { id: parsed.data.stageId },
        select: { id: true },
      });
      if (!stage) throw new Error("Coluna não existe.");
    }
    const created = await tx.patient.create({
      data: {
        tenantId: ctx.tenantId,
        name: parsed.data.name,
        birthDate: parsed.data.birthDate ?? null,
        phone: parsed.data.phone ?? null,
        cpf: parsed.data.cpf ?? null,
        sex: parsed.data.sex ?? null,
        stageId: parsed.data.stageId ?? null,
      },
    });
    await tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "patient.created",
        metadata: { patientId: created.id },
      },
    });
    return created;
  });

  revalidatePath("/pacientes");
  return { ok: true, data: { id: patient.id } };
}

export async function updatePatient(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "patient", "update")) {
    return { ok: false, error: "Você não tem permissão para editar pacientes." };
  }
  const parsed = UpdatePatientSchema.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { ok: false, error: first?.message ?? "Dados inválidos." };
  }
  const { patientId, ...data } = parsed.data;

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      await tx.patient.update({
        where: { id: patientId },
        data: {
          name: data.name,
          birthDate: data.birthDate ?? null,
          phone: data.phone ?? null,
          cpf: data.cpf ?? null,
          sex: data.sex ?? null,
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "patient.updated",
          metadata: { patientId },
        },
      });
    });
  } catch {
    return { ok: false, error: "Não foi possível salvar as alterações." };
  }

  revalidatePath(`/pacientes/${patientId}`);
  revalidatePath("/pacientes");
  return { ok: true };
}

/* ── Arquivar / excluir paciente (B24) ────────────────────────────────── */

/**
 * Arquiva/desarquiva o paciente: some do board, mas o prontuário permanece
 * (retenção CFM 20 anos). Gate `patient:delete` (ADMIN) — remover da lista ativa
 * é decisão de gestão, como o hard delete.
 */
export async function setPatientArchived(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "patient", "delete")) {
    return { ok: false, error: "Apenas a gestão da clínica pode arquivar pacientes." };
  }
  const parsed = SetPatientArchivedSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Paciente inválido." };
  const { patientId, archived } = parsed.data;

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      await tx.patient.update({ where: { id: patientId }, data: { archived } });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: archived ? "patient.archived" : "patient.unarchived",
          metadata: { patientId },
        },
      });
    });
  } catch {
    return { ok: false, error: "Não foi possível atualizar o paciente." };
  }

  revalidatePath("/pacientes");
  revalidatePath(`/pacientes/${patientId}`);
  return { ok: true };
}

/**
 * Hard delete — só quando NADA está vinculado ao paciente (canHardDeletePatient).
 * A elegibilidade é RECONFERIDA no servidor: a UI apenas esconde o botão, nunca
 * decide. Um paciente com qualquer registro clínico/financeiro deve ser ARQUIVADO.
 */
export async function deletePatient(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "patient", "delete")) {
    return { ok: false, error: "Apenas a gestão da clínica pode excluir pacientes." };
  }
  const parsed = DeletePatientSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Paciente inválido." };
  const { patientId } = parsed.data;

  try {
    const outcome = await withTenant(ctx.tenantId, async (tx) => {
      const exists = await tx.patient.findUnique({
        where: { id: patientId },
        select: { id: true },
      });
      if (!exists) return "notfound" as const;

      const [
        appointments,
        consultationSessions,
        documents,
        shareLinks,
        consents,
        financeTransactions,
        whatsAppThreads,
        exportJobs,
        importedRecords,
      ] = await Promise.all([
        tx.appointment.count({ where: { patientId } }),
        tx.consultationSession.count({ where: { patientId } }),
        tx.document.count({ where: { patientId } }),
        tx.patientShareLink.count({ where: { patientId } }),
        tx.consent.count({ where: { patientId } }),
        tx.financeTransaction.count({ where: { patientId } }),
        tx.whatsAppThread.count({ where: { patientId } }),
        tx.clinicalExportJob.count({ where: { patientId } }),
        tx.importedRecord.count({ where: { patientId } }),
      ]);

      const links = {
        appointments,
        consultationSessions,
        documents,
        shareLinks,
        consents,
        financeTransactions,
        whatsAppThreads,
        exportJobs,
        importedRecords,
      };
      if (!canHardDeletePatient(links)) return "linked" as const;

      await tx.patient.delete({ where: { id: patientId } });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "patient.deleted",
          metadata: { patientId },
        },
      });
      return "deleted" as const;
    });

    if (outcome === "notfound") return { ok: false, error: "Paciente não encontrado." };
    if (outcome === "linked") {
      return {
        ok: false,
        error:
          "Este paciente tem registros vinculados e não pode ser excluído. Arquive-o em vez de excluir.",
      };
    }
  } catch {
    return { ok: false, error: "Não foi possível excluir o paciente." };
  }

  revalidatePath("/pacientes");
  return { ok: true };
}

export async function bulkCreatePatients(
  input: unknown,
): Promise<ActionResult<{ created: number }>> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "patient", "create")) {
    return { ok: false, error: "Você não tem permissão para importar pacientes." };
  }
  const parsed = BulkCreatePatientsSchema.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { ok: false, error: first?.message ?? "Planilha inválida." };
  }

  const created = await withTenant(ctx.tenantId, async (tx) => {
    const result = await tx.patient.createMany({
      data: parsed.data.patients.map((p) => ({
        tenantId: ctx.tenantId,
        name: p.name,
        birthDate: p.birthDate,
        phone: p.phone,
        cpf: p.cpf,
      })),
    });
    await tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "patients.imported",
        metadata: { count: result.count },
      },
    });
    return result.count;
  });

  revalidatePath("/pacientes");
  return { ok: true, data: { created } };
}
