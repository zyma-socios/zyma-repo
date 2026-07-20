"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { APIError } from "better-auth/api";
import { prisma, withTenant, type Prisma } from "@repo/db";
import {
  InviteMemberSchema,
  UpdateMemberRoleSchema,
  can,
} from "@repo/contracts";
import { auth } from "@/lib/auth";
import { requireAppContext, type AppContext } from "@/lib/app-context";
import { countMedicoSeats, getPlanLimits } from "@/lib/billing";

/**
 * Gestão de equipe (Épico 1): convites, papéis e remoção — por cima do
 * organization plugin do Better Auth (`auth.api.*`), que já dispara
 * sendInvitationEmail e os hooks de seats (syncSeatQuantity). Aqui entram o
 * RBAC central (can), os guard-rails de produto e o AuditLog.
 *
 * Guard-rails nativos do plugin (não reimplementar): rebaixar/remover o
 * ÚLTIMO ADMIN é bloqueado (creatorRole); convidar/promover a ADMIN exige ser
 * ADMIN. Nosso extra: ninguém remove a si mesmo.
 */

type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

const USUARIOS = "/ajustes/usuarios";

/** Mensagens pt-BR para os erros mais prováveis do organization plugin. */
const PLUGIN_ERROR_PTBR: [needle: string, message: string][] = [
  ["already a member", "Essa pessoa já faz parte da clínica."],
  ["already invited", "Já existe um convite pendente para esse e-mail. Use Reenviar."],
  ["not allowed to invite", "Você não tem permissão para convidar com esse papel."],
  ["only owner", "A clínica precisa de ao menos uma pessoa na gestão."],
  ["without an owner", "A clínica precisa de ao menos uma pessoa na gestão."],
  ["not allowed to delete this member", "Você não tem permissão para remover este membro."],
  ["not allowed to update this member", "Você não tem permissão para alterar este membro."],
  ["Member not found", "Membro não encontrado."],
  ["Invitation not found", "Convite não encontrado."],
  ["not the recipient", "Este convite foi enviado para outro e-mail."],
];

function pluginErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof APIError) {
    const raw = error.body?.message ?? "";
    const hit = PLUGIN_ERROR_PTBR.find(([needle]) =>
      raw.toLowerCase().includes(needle.toLowerCase()),
    );
    if (hit) return hit[1];
  }
  console.error("[team] erro do organization plugin:", error);
  return fallback;
}

function assertCanManageTeam(ctx: AppContext): string | null {
  return can(ctx.memberRole, "team", "create")
    ? null
    : "Somente a gestão da clínica gerencia a equipe.";
}

/**
 * Teto de médicos do plano (Épico 2): adicionar um MEDICO além do máximo é
 * bloqueado com orientação de upgrade. `null` = dentro do limite.
 */
async function assertDoctorWithinPlan(tenantId: string): Promise<string | null> {
  const limits = await getPlanLimits(tenantId);
  if (limits.maxDoctors === null) return null;
  const current = await countMedicoSeats(tenantId);
  if (current + 1 > limits.maxDoctors) {
    return `O plano atual comporta até ${limits.maxDoctors} profissional(is) de saúde. Faça upgrade em Ajustes, Cobrança, para adicionar mais.`;
  }
  return null;
}

async function auditTeam(
  tenantId: string,
  userId: string,
  action: string,
  metadata: Prisma.InputJsonValue,
): Promise<void> {
  await withTenant(tenantId, (tx) =>
    tx.auditLog.create({ data: { tenantId, userId, action, metadata } }),
  );
}

/* ── Convites ─────────────────────────────────────────────────────────── */

export async function inviteMember(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const denied = assertCanManageTeam(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = InviteMemberSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const { email, role } = parsed.data;

  if (role.includes("MEDICO")) {
    const overLimit = await assertDoctorWithinPlan(ctx.tenantId);
    if (overLimit) return { ok: false, error: overLimit };
  }

  try {
    // Papel composto vai como array (["ADMIN","MEDICO"]) — o plugin junta em CSV.
    const { id } = await auth.api.createInvitation({
      body: {
        email,
        role: role.split(",") as ("ADMIN" | "MEDICO" | "SECRETARIA")[],
        organizationId: ctx.tenantId,
      },
      headers: await headers(),
    });
    await auditTeam(ctx.tenantId, ctx.userId, "team.invited", {
      invitationId: id,
      email,
      role,
    });
  } catch (e) {
    return { ok: false, error: pluginErrorMessage(e, "Não foi possível enviar o convite.") };
  }
  revalidatePath(USUARIOS);
  return { ok: true };
}

export async function resendInvitation(invitationId: string): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const denied = assertCanManageTeam(ctx);
  if (denied) return { ok: false, error: denied };

  const invitation = await prisma.invitation.findUnique({ where: { id: invitationId } });
  if (!invitation || invitation.organizationId !== ctx.tenantId) {
    return { ok: false, error: "Convite não encontrado." };
  }
  if (invitation.status !== "pending") {
    return { ok: false, error: "Este convite não está mais pendente." };
  }

  try {
    // `resend: true` reaproveita o convite pendente (renova expiração + e-mail).
    // O papel vai como o CSV cru já validado no convite original.
    await auth.api.createInvitation({
      body: {
        email: invitation.email,
        role: (invitation.role ?? "SECRETARIA") as "ADMIN" | "MEDICO" | "SECRETARIA",
        organizationId: ctx.tenantId,
        resend: true,
      },
      headers: await headers(),
    });
    await auditTeam(ctx.tenantId, ctx.userId, "team.invite_resent", {
      invitationId,
      email: invitation.email,
    });
  } catch (e) {
    return { ok: false, error: pluginErrorMessage(e, "Não foi possível reenviar o convite.") };
  }
  revalidatePath(USUARIOS);
  return { ok: true };
}

export async function cancelInvitation(invitationId: string): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const denied = assertCanManageTeam(ctx);
  if (denied) return { ok: false, error: denied };

  try {
    await auth.api.cancelInvitation({
      body: { invitationId },
      headers: await headers(),
    });
    await auditTeam(ctx.tenantId, ctx.userId, "team.invite_canceled", { invitationId });
  } catch (e) {
    return { ok: false, error: pluginErrorMessage(e, "Não foi possível cancelar o convite.") };
  }
  revalidatePath(USUARIOS);
  return { ok: true };
}

/* ── Membros ──────────────────────────────────────────────────────────── */

export async function updateMemberRole(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const denied = assertCanManageTeam(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = UpdateMemberRoleSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Dados inválidos." };
  const { memberId, role } = parsed.data;

  const member = await prisma.member.findUnique({ where: { id: memberId } });
  if (!member || member.organizationId !== ctx.tenantId) {
    return { ok: false, error: "Membro não encontrado." };
  }
  if (member.role === role) return { ok: true };

  // Promover a MEDICO conta um seat novo — respeita o teto do plano.
  if (role.includes("MEDICO") && !member.role.includes("MEDICO")) {
    const overLimit = await assertDoctorWithinPlan(ctx.tenantId);
    if (overLimit) return { ok: false, error: overLimit };
  }

  try {
    // O plugin bloqueia rebaixar o último ADMIN e dispara syncSeatQuantity.
    await auth.api.updateMemberRole({
      body: {
        memberId,
        role: role.split(",") as ("ADMIN" | "MEDICO" | "SECRETARIA")[],
        organizationId: ctx.tenantId,
      },
      headers: await headers(),
    });
    await auditTeam(ctx.tenantId, ctx.userId, "team.role_changed", {
      memberId,
      userId: member.userId,
      from: member.role,
      to: role,
    });
  } catch (e) {
    return { ok: false, error: pluginErrorMessage(e, "Não foi possível alterar o papel.") };
  }
  revalidatePath(USUARIOS);
  return { ok: true };
}

export async function removeMember(memberId: string): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const denied = assertCanManageTeam(ctx);
  if (denied) return { ok: false, error: denied };

  const member = await prisma.member.findUnique({ where: { id: memberId } });
  if (!member || member.organizationId !== ctx.tenantId) {
    return { ok: false, error: "Membro não encontrado." };
  }
  // Guard-rail de produto: remover a si mesmo, não (evita clínica órfã por acidente).
  if (member.userId === ctx.userId) {
    return { ok: false, error: "Você não pode remover a si mesmo da clínica." };
  }

  try {
    await auth.api.removeMember({
      body: { memberIdOrEmail: memberId, organizationId: ctx.tenantId },
      headers: await headers(),
    });
    await auditTeam(ctx.tenantId, ctx.userId, "team.removed", {
      memberId,
      userId: member.userId,
    });
  } catch (e) {
    return { ok: false, error: pluginErrorMessage(e, "Não foi possível remover o membro.") };
  }
  revalidatePath(USUARIOS);
  return { ok: true };
}

/* ── Aceite de convite (página pública /accept-invitation/[id]) ───────── */

export async function acceptInvitation(
  invitationId: string,
): Promise<ActionResult<{ organizationId: string }>> {
  try {
    const res = await auth.api.acceptInvitation({
      body: { invitationId },
      headers: await headers(),
    });
    const organizationId = res?.invitation.organizationId;
    if (!organizationId) {
      return { ok: false, error: "Convite inválido." };
    }
    // O plugin já ativa a clínica na sessão (setActiveOrganization interno).
    const session = await auth.api.getSession({ headers: await headers() });
    if (session) {
      await withTenant(organizationId, (tx) =>
        tx.auditLog.create({
          data: {
            tenantId: organizationId,
            userId: session.user.id,
            action: "team.invite_accepted",
            metadata: { invitationId },
          },
        }),
      );
    }
    return { ok: true, data: { organizationId } };
  } catch (e) {
    return {
      ok: false,
      error: pluginErrorMessage(
        e,
        "Não foi possível aceitar o convite. Ele pode ter expirado ou sido cancelado.",
      ),
    };
  }
}
