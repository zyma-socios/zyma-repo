"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { APIError } from "better-auth/api";
import { prisma, withTenant, type Prisma } from "@repo/db";
import {
  InviteMemberSchema,
  UpdateMemberRoleSchema,
  can,
  isOwnerProtectedFrom,
  parseMemberRoles,
  removesLastAdmin,
  type SeatCostPreview,
} from "@repo/contracts";
import { auth } from "@/lib/auth";
import { requireAppContext, type AppContext } from "@/lib/app-context";
import { countMedicoSeats, previewExtraSeatCost } from "@/lib/billing";
import { entitlementLimit } from "@/lib/entitlements";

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
  | { ok: false; error: string; costConsent?: SeatCostPreview };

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

/**
 * Ação PRECISA por operação (Épico 14, Bloco 6.4): antes tudo usava
 * `team:create`, então não dava para conceder "convidar" sem conceder também
 * "promover" e "remover" — e `update`/`delete` existiam na matriz sem uso.
 * Hoje só ADMIN tem as quatro, então isto não muda comportamento; muda a
 * expressividade, para o dia em que existir um papel intermediário.
 */
function assertCanManageTeam(
  ctx: AppContext,
  action: "create" | "update" | "delete" = "create",
): string | null {
  return can(ctx.memberRole, "team", action)
    ? null
    : "Somente a gestão da clínica gerencia a equipe.";
}

/**
 * Teto de profissionais de saúde do plano. `null` = dentro do limite.
 *
 * Épico 21: lê da PORTA ÚNICA de entitlements, não mais de `getPlanLimits`.
 * Duas correções vêm de graça com a troca — assinatura cancelada deixa de
 * devolver o limite do plano pago, e o teto passa a respeitar exceção
 * negociada por cliente.
 */
export async function assertDoctorWithinPlan(tenantId: string): Promise<string | null> {
  const limit = await entitlementLimit(tenantId, "max_doctors");
  if (limit === null) return null;
  // `countMedicoSeats` agora é a contagem REAL (sem o piso 1 que bloqueava o
  // primeiro médico de uma Solo com gestor não-médico — Bloco 1.5).
  const current = await countMedicoSeats(tenantId);
  if (current + 1 > limit) {
    return `O plano atual comporta até ${limit} profissional(is) de saúde. Faça upgrade em Ajustes, Cobrança, para adicionar mais.`;
  }
  return null;
}

/**
 * Teto de RECEPÇÃO (Épico 21, Bloco 3). `freeSecretaries` era número
 * decorativo: estava na definição dos planos, aparecia na tabela de preços e
 * **nunca era aplicado** — `inviteMember` só olhava MEDICO. Se o Solo vende
 * "1 pessoa na recepção", o código precisa contar.
 */
export async function assertSecretaryWithinPlan(
  tenantId: string,
): Promise<string | null> {
  const limit = await entitlementLimit(tenantId, "free_secretaries");
  if (limit === null) return null;
  const current = await countSecretariaSeats(tenantId);
  if (current + 1 > limit) {
    return `O plano atual inclui ${limit} pessoa(s) na recepção. Faça upgrade em Ajustes, Cobrança, para adicionar mais.`;
  }
  return null;
}

/**
 * Pessoas de recepção: quem tem SECRETARIA e NÃO é profissional de saúde.
 * Um "ADMIN,MEDICO" que também ajuda na recepção não consome assento de
 * recepção — ele já é contado como profissional, e cobrar duas vezes pela
 * mesma pessoa seria o oposto do que o plano promete.
 */
async function countSecretariaSeats(tenantId: string): Promise<number> {
  const members = await prisma.member.findMany({
    where: { organizationId: tenantId },
    select: { role: true },
  });
  return members.filter(
    (m) => m.role.includes("SECRETARIA") && !m.role.includes("MEDICO"),
  ).length;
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

    /*
     * CONSENTIMENTO DE CUSTO (Épico 21, Bloco 1.6.1).
     *
     * Convidar além dos inclusos cria o item "Profissional adicional" no
     * Stripe, com proration. Até aqui isso acontecia em silêncio: a pessoa
     * convidava um colega e descobria o aumento na fatura.
     *
     * A verificação é AQUI, dentro da action. Um diálogo de confirmação na
     * UI não é consentimento — é decoração que qualquer chamada direta à
     * server action pula. O que vale é o servidor recusar enquanto
     * `acceptExtraCost` não vier.
     */
    const cost = await previewExtraSeatCost(ctx.tenantId);
    if (cost && !parsed.data.acceptExtraCost) {
      return {
        ok: false,
        error: "Este convite aumenta a sua mensalidade. Confirme para continuar.",
        costConsent: cost,
      };
    }
    if (cost) {
      // O consentimento entra na trilha: se o cliente contestar a cobrança,
      // existe registro de que ele viu o valor antes de confirmar.
      await auditTeam(ctx.tenantId, ctx.userId, "team.extra_seat_accepted", {
        email,
        monthlyCents: cost.monthlyCents,
        proratedNowCents: cost.proratedNowCents,
        newMonthlyTotalCents: cost.newMonthlyTotalCents,
      });
    }
  } else if (role.includes("SECRETARIA")) {
    // Épico 21, Bloco 3: `freeSecretaries` deixou de ser decorativo.
    const overLimit = await assertSecretaryWithinPlan(ctx.tenantId);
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
  const denied = assertCanManageTeam(ctx, "delete");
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
  const denied = assertCanManageTeam(ctx, "update");
  if (denied) return { ok: false, error: denied };

  const parsed = UpdateMemberRoleSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Dados inválidos." };
  const { memberId, role } = parsed.data;

  const member = await prisma.member.findUnique({ where: { id: memberId } });
  if (!member || member.organizationId !== ctx.tenantId) {
    return { ok: false, error: "Membro não encontrado." };
  }
  if (member.role === role) return { ok: true };

  // Defesa em profundidade (Épico 14, Bloco 3). Delegar isto ao Better Auth não
  // basta: o plugin só barra quando existe UM ÚNICO ADMIN, então com dois ADMINs
  // o fundador se rebaixa sozinho, perde gestão e financeiro e não reverte. Pior,
  // o plugin conta ADMIN com `role.split(",").includes("ADMIN")` SEM trim,
  // enquanto o nosso can() usa parseMemberRoles (COM trim): um papel gravado
  // como "MEDICO, ADMIN" concede ADMIN aqui e não conta lá — aí o lockout total
  // vira real. Por isso checamos aqui, com o MESMO parser do can().
  const currentRoles = parseMemberRoles(member.role);
  const nextRoles = parseMemberRoles(role);

  // B23: o dono da clínica é protegido. Só ele mexe no próprio papel, e nem ele
  // pode deixar de ser gestão (ADMIN) — senão a clínica ficaria sem dono ADMIN.
  const ownerOrg = await prisma.organization.findUnique({
    where: { id: ctx.tenantId },
    select: { ownerUserId: true },
  });
  if (isOwnerProtectedFrom(member.userId, ownerOrg?.ownerUserId, ctx.userId)) {
    return { ok: false, error: "Só o dono da clínica pode alterar o próprio papel." };
  }
  if (member.userId === ownerOrg?.ownerUserId && !nextRoles.includes("ADMIN")) {
    return { ok: false, error: "O dono da clínica não pode deixar de ser gestão." };
  }

  if (member.userId === ctx.userId && !nextRoles.includes("ADMIN")) {
    return {
      ok: false,
      error:
        "Você não pode remover o próprio acesso de gestão. Peça a outra pessoa da gestão.",
    };
  }
  if (currentRoles.includes("ADMIN") && !nextRoles.includes("ADMIN")) {
    const admins = await prisma.member.count({
      where: { organizationId: ctx.tenantId, role: { contains: "ADMIN" } },
    });
    if (removesLastAdmin(member.role, role, admins)) {
      return { ok: false, error: "A clínica precisa de ao menos uma pessoa na gestão." };
    }
  }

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
  const denied = assertCanManageTeam(ctx, "delete");
  if (denied) return { ok: false, error: denied };

  const member = await prisma.member.findUnique({ where: { id: memberId } });
  if (!member || member.organizationId !== ctx.tenantId) {
    return { ok: false, error: "Membro não encontrado." };
  }
  // Guard-rail de produto: remover a si mesmo, não (evita clínica órfã por acidente).
  if (member.userId === ctx.userId) {
    return { ok: false, error: "Você não pode remover a si mesmo da clínica." };
  }
  // B23: o dono da clínica não pode ser removido por outro ADMIN.
  const ownerOrg = await prisma.organization.findUnique({
    where: { id: ctx.tenantId },
    select: { ownerUserId: true },
  });
  if (isOwnerProtectedFrom(member.userId, ownerOrg?.ownerUserId, ctx.userId)) {
    return { ok: false, error: "O dono da clínica não pode ser removido." };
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
