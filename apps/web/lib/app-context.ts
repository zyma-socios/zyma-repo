import "server-only";
import { redirect } from "next/navigation";
import { prisma } from "@repo/db";
import { RoleSchema, type Role } from "@repo/contracts";
import { getSession } from "./tenant";
import { enforceSubscriptionGate } from "./billing";

export interface AppContext {
  userId: string;
  userName: string;
  userEmail: string;
  tenantId: string;
  clinicName: string;
  /** Papel de EXIBIÇÃO (primeiro segmento válido). Para permissão, use memberRole. */
  role: Role;
  /** `member.role` cru (CSV, ex. "ADMIN,MEDICO") — entrada do `can()`. */
  memberRole: string;
}

export interface RequireAppContextOptions {
  /**
   * Pula o gating de assinatura (arquitetura §10). Só para as superfícies que
   * precisam funcionar com a clínica bloqueada: Ajustes → Cobrança (senão
   * ninguém consegue assinar/regularizar) e o LAYOUT do grupo (app) — o gate
   * roda nas páginas, que re-renderizam a cada navegação; o layout não.
   */
  skipBillingGate?: boolean;
}

/** Contexto mínimo para rotas de API (sem clinicName/role de exibição). */
export interface ApiContext {
  userId: string;
  tenantId: string;
  /** `member.role` cru (CSV) — entrada do `can()`. */
  memberRole: string;
}

/**
 * Equivalente do requireAppContext para ROTAS de API (Épico 14): resolve sessão,
 * clínica e papel, mas devolve uma `Response` em vez de redirecionar — redirect()
 * é para páginas. Combine com `can()` para o gate de papel:
 *
 *   const auth = await getApiContext();
 *   if (!auth.ok) return auth.response;
 *   if (!can(auth.ctx.memberRole, "prontuario", "read")) return forbidden();
 */
export async function getApiContext(): Promise<
  { ok: true; ctx: ApiContext } | { ok: false; response: Response }
> {
  const session = await getSession();
  const tenantId = session?.session.activeOrganizationId;
  if (!session || !tenantId) {
    return {
      ok: false,
      response: Response.json({ error: "unauthorized" }, { status: 401 }),
    };
  }
  const membership = await prisma.member.findFirst({
    where: { userId: session.user.id, organizationId: tenantId },
  });
  if (!membership) {
    return {
      ok: false,
      response: Response.json({ error: "forbidden" }, { status: 403 }),
    };
  }
  return {
    ok: true,
    ctx: { userId: session.user.id, tenantId, memberRole: membership.role },
  };
}

/** 403 padrão das rotas de API quando o papel não tem a permissão. */
export function apiForbidden(): Response {
  return Response.json({ error: "forbidden" }, { status: 403 });
}

/**
 * Guard das telas do app: exige sessão + clínica ativa, resolve o papel RBAC
 * da membership e aplica o gating de assinatura (status ∉ {TRIALING, ACTIVE}
 * → /ajustes/cobranca). Redireciona para /login ou /onboarding quando faltar
 * sessão/clínica.
 *
 * As leituras usam o prisma base (camada auth, sem RLS) — member/organization
 * não são tabelas de domínio.
 */
export async function requireAppContext(
  options?: RequireAppContextOptions,
): Promise<AppContext> {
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

  // Better Auth permite papéis múltiplos ("ADMIN,MEDICO"); para EXIBIÇÃO
  // usamos o primeiro válido (desconhecido cai em SECRETARIA — menor
  // privilégio). Permissões consideram todos os segmentos via can().
  const parsed = membership.role
    .split(",")
    .map((r) => RoleSchema.safeParse(r.trim()))
    .find((r) => r.success);
  const role: Role = parsed?.success ? parsed.data : "SECRETARIA";

  if (!options?.skipBillingGate) await enforceSubscriptionGate(tenantId);

  return {
    userId: session.user.id,
    userName: session.user.name,
    userEmail: session.user.email,
    tenantId,
    clinicName: org.name,
    role,
    memberRole: membership.role,
  };
}
