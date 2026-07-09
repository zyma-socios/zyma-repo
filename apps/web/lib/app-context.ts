import "server-only";
import { redirect } from "next/navigation";
import { prisma } from "@repo/db";
import { RoleSchema, type Role } from "@repo/contracts";
import { getSession } from "./tenant";

export interface AppContext {
  userId: string;
  userName: string;
  userEmail: string;
  tenantId: string;
  clinicName: string;
  role: Role;
}

/**
 * Guard das telas do app: exige sessão + clínica ativa e resolve o papel RBAC
 * da membership. Redireciona para /login ou /onboarding quando faltar algo.
 *
 * As leituras usam o prisma base (camada auth, sem RLS) — member/organization
 * não são tabelas de domínio.
 */
export async function requireAppContext(): Promise<AppContext> {
  const session = await getSession();
  if (!session) redirect("/login");

  const tenantId = session.session.activeOrganizationId;
  if (!tenantId) redirect("/onboarding");

  const [membership, org] = await Promise.all([
    prisma.member.findFirst({
      where: { userId: session.user.id, organizationId: tenantId },
    }),
    prisma.organization.findUnique({ where: { id: tenantId } }),
  ]);
  // Sessão aponta para uma clínica da qual o usuário não é mais membro.
  if (!membership || !org) redirect("/onboarding");

  // Better Auth permite papéis múltiplos ("ADMIN,MEDICO"); usamos o primeiro
  // válido. Papel desconhecido cai em SECRETARIA (menor privilégio).
  const parsed = membership.role
    .split(",")
    .map((r) => RoleSchema.safeParse(r.trim()))
    .find((r) => r.success);
  const role: Role = parsed?.success ? parsed.data : "SECRETARIA";

  return {
    userId: session.user.id,
    userName: session.user.name,
    userEmail: session.user.email,
    tenantId,
    clinicName: org.name,
    role,
  };
}
