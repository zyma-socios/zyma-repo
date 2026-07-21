"use server";

import { headers } from "next/headers";
import { prisma, withTenant } from "@repo/db";
import { CompleteOnboardingProfileSchema, can } from "@repo/contracts";
import { auth } from "@/lib/auth";
import { getSession } from "@/lib/tenant";
import { assertDoctorWithinPlan } from "@/lib/actions/team";

/**
 * Passo de perfil do onboarding (§3.0 das regras de negócio):
 * CONSULTORIO (ou CLINICA em que o criador atende) → criador vira
 * "ADMIN,MEDICO" (conta como 1 seat) e o CRM é obrigatório; CLINICA
 * gestor → segue ADMIN puro. O perfil fica em organization.metadata.
 * Server-side de propósito: o client não decide papel.
 */

type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

export async function completeOnboardingProfile(
  input: unknown,
): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Sessão expirada. Entre de novo." };

  const parsed = CompleteOnboardingProfileSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const { organizationId, perfil, atende, crm } = parsed.data;

  // Só o criador ADMIN da clínica recém-criada conclui o próprio onboarding.
  const membership = await prisma.member.findFirst({
    where: { userId: session.user.id, organizationId },
  });
  // Via matriz (`organization:update`), não `role.includes("ADMIN")` ad-hoc —
  // que é exatamente o que lib/permissions.ts proíbe. Bônus: parseMemberRoles
  // faz trim, então "MEDICO, ADMIN" também é reconhecido (Épico 14, Bloco 6.7).
  if (!membership || !can(membership.role, "organization", "update")) {
    return { ok: false, error: "Você não administra esta clínica." };
  }

  const willBeMedico = perfil === "CONSULTORIO" || atende;

  if (willBeMedico) {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { crm: true },
    });
    const finalCrm = crm ?? user?.crm ?? null;
    if (!finalCrm) {
      return { ok: false, error: "Informe seu registro profissional (CRM) para atender." };
    }
    if (crm && crm !== user?.crm) {
      await prisma.user.update({ where: { id: session.user.id }, data: { crm } });
    }
    if (!membership.role.includes("MEDICO")) {
      // Virar MEDICO consome um assento cobrado — mesmo teto que team.ts aplica
      // ao promover/convidar. Sem isto, o ADMIN se auto-promovia aqui e furava
      // o limite do plano, virando médico extra não cobrado (Épico 14, 5.4).
      const overLimit = await assertDoctorWithinPlan(organizationId);
      if (overLimit) return { ok: false, error: overLimit };
      // Via plugin para disparar o syncSeatQuantity (fundador conta como seat).
      await auth.api.updateMemberRole({
        body: {
          memberId: membership.id,
          role: ["ADMIN", "MEDICO"],
          organizationId,
        },
        headers: await headers(),
      });
    }
  }

  // Perfil no metadata da organização (merge — preserva specialty etc.).
  const org = await prisma.organization.findUnique({ where: { id: organizationId } });
  let metadata: Record<string, unknown> = {};
  try {
    metadata = org?.metadata ? (JSON.parse(org.metadata) as Record<string, unknown>) : {};
  } catch {
    metadata = {};
  }
  metadata.perfil = perfil;
  await prisma.organization.update({
    where: { id: organizationId },
    data: { metadata: JSON.stringify(metadata) },
  });

  await withTenant(organizationId, (tx) =>
    tx.auditLog.create({
      data: {
        tenantId: organizationId,
        userId: session.user.id,
        action: "org.profile_set",
        metadata: { perfil, atende, medico: willBeMedico },
      },
    }),
  );

  return { ok: true };
}
