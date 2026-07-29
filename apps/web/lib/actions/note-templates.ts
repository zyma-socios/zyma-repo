"use server";

import { revalidatePath } from "next/cache";
import { withTenant } from "@repo/db";
import {
  DeleteNoteTemplateSchema,
  SaveNoteTemplateSchema,
  SetDefaultNoteTemplateSchema,
  can,
} from "@repo/contracts";
import { requireAppContext, type AppContext } from "@/lib/app-context";

/**
 * Modelos de NOTA do prontuário (B26): CRUD do `ProntuarioTemplate`, que
 * reagrupa os 13 campos canônicos em seções de apresentação. Separado das
 * actions de anamnese (roteiro de entrada) — aqui é só a forma da nota aprovada.
 *
 * RBAC: `prontuario:create` — quem atende configura como sua nota se organiza.
 * O gestor puro fica fora (não é conteúdo dele).
 */

type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

const MODELOS = "/ajustes/modelos-nota";

function assertClinical(ctx: AppContext): string | null {
  return can(ctx.memberRole, "prontuario", "create")
    ? null
    : "Somente profissionais de saúde configuram os modelos de nota.";
}

export async function saveNoteTemplate(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireAppContext();
  const denied = assertClinical(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = SaveNoteTemplateSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const { id, name, sections } = parsed.data;

  try {
    const saved = await withTenant(ctx.tenantId, async (tx) => {
      if (id) {
        const existing = await tx.prontuarioTemplate.findUnique({
          where: { id },
          select: { id: true },
        });
        if (!existing) throw new Error("Modelo não encontrado.");
        return tx.prontuarioTemplate.update({ where: { id }, data: { name, sections } });
      }
      // 1º modelo da clínica nasce padrão — a revisão sempre precisa de um default.
      const count = await tx.prontuarioTemplate.count();
      const created = await tx.prontuarioTemplate.create({
        data: { tenantId: ctx.tenantId, name, sections, isDefault: count === 0 },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "note_template.saved",
          metadata: { id: created.id, name, sections: sections.length },
        },
      });
      return created;
    });
    revalidatePath(MODELOS);
    return { ok: true, data: { id: saved.id } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao salvar o modelo." };
  }
}

export async function setDefaultNoteTemplate(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const denied = assertClinical(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = SetDefaultNoteTemplateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Entrada inválida." };

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const t = await tx.prontuarioTemplate.findUnique({
        where: { id: parsed.data.id },
        select: { id: true },
      });
      if (!t) throw new Error("Modelo não encontrado.");
      // Um padrão por clínica: zera os outros na MESMA transação.
      await tx.prontuarioTemplate.updateMany({
        where: { tenantId: ctx.tenantId, isDefault: true },
        data: { isDefault: false },
      });
      await tx.prontuarioTemplate.update({ where: { id: t.id }, data: { isDefault: true } });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "note_template.set_default",
          metadata: { id: t.id },
        },
      });
    });
    revalidatePath(MODELOS);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao definir o padrão." };
  }
}

export async function deleteNoteTemplate(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const denied = assertClinical(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = DeleteNoteTemplateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Entrada inválida." };

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const t = await tx.prontuarioTemplate.findUnique({
        where: { id: parsed.data.id },
        select: { id: true, name: true, isDefault: true },
      });
      if (!t) throw new Error("Modelo não encontrado.");
      // A revisão sempre precisa de ao menos um modelo, e de um padrão.
      const total = await tx.prontuarioTemplate.count();
      if (total <= 1) throw new Error("A clínica precisa de ao menos um modelo de nota.");
      if (t.isDefault) {
        throw new Error("O modelo padrão não pode ser removido. Defina outro como padrão primeiro.");
      }
      await tx.prontuarioTemplate.delete({ where: { id: t.id } });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "note_template.deleted",
          metadata: { id: t.id, name: t.name },
        },
      });
    });
    revalidatePath(MODELOS);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao remover o modelo." };
  }
}
