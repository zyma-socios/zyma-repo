import { redirect } from "next/navigation";
import { can } from "@repo/contracts";
import { prisma } from "@repo/db";
import { requireAppContext } from "@/lib/app-context";
import { TeamClient } from "@/components/ajustes/team-client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Usuários" };

/**
 * Ajustes → Usuários (Épico 1): membros da clínica + convites pendentes.
 * ADMIN only — checagem no server; mutações nas actions de lib/actions/team.
 * member/invitation são tabelas da camada auth (sem RLS) — prisma base.
 */
export default async function UsuariosPage() {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "team", "read")) redirect("/");

  const [members, invitations, org] = await Promise.all([
    prisma.member.findMany({
      where: { organizationId: ctx.tenantId },
      include: { user: { select: { name: true, email: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.invitation.findMany({
      where: { organizationId: ctx.tenantId, status: "pending" },
      orderBy: { createdAt: "desc" },
    }),
    prisma.organization.findUnique({
      where: { id: ctx.tenantId },
      select: { metadata: true, ownerUserId: true },
    }),
  ]);

  let perfil: string | null = null;
  try {
    perfil = org?.metadata
      ? ((JSON.parse(org.metadata) as { perfil?: string }).perfil ?? null)
      : null;
  } catch {
    perfil = null;
  }

  return (
    <TeamClient
      perfil={perfil === "CONSULTORIO" ? "CONSULTORIO" : "CLINICA"}
      currentUserId={ctx.userId}
      ownerUserId={org?.ownerUserId ?? null}
      members={members.map((m) => ({
        id: m.id,
        userId: m.userId,
        name: m.user.name,
        email: m.user.email,
        role: m.role,
        sinceISO: m.createdAt.toISOString(),
      }))}
      invitations={invitations.map((i) => ({
        id: i.id,
        email: i.email,
        role: i.role ?? "SECRETARIA",
        expiresAtISO: i.expiresAt.toISOString(),
        expired: i.expiresAt < new Date(),
      }))}
    />
  );
}
