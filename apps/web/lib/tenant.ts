import "server-only";
import { headers } from "next/headers";
import { createTenantRepositories, forTenant } from "@repo/db";
import { auth } from "./auth";

/** Sessão atual (Server Component / Server Action / Route Handler). */
export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

export interface TenantContext {
  userId: string;
  tenantId: string;
}

/**
 * Tenant atual a partir da sessão. `tenantId` = session.activeOrganizationId
 * (a clínica ativa). Pode ser null se o usuário ainda não escolheu/criou clínica.
 */
export async function getCurrentTenant(): Promise<
  { userId: string; tenantId: string | null } | null
> {
  const session = await getSession();
  if (!session) return null;
  return {
    userId: session.user.id,
    tenantId: session.session.activeOrganizationId ?? null,
  };
}

/** Exige autenticação + clínica ativa. Lança se faltar — use em ações de domínio. */
export async function requireTenant(): Promise<TenantContext> {
  const ctx = await getCurrentTenant();
  if (!ctx) throw new Error("Não autenticado.");
  if (!ctx.tenantId) throw new Error("Nenhuma clínica ativa na sessão.");
  return { userId: ctx.userId, tenantId: ctx.tenantId };
}

/** Cliente Prisma escopado ao tenant atual (RLS). */
export async function tenantDb() {
  const { tenantId } = await requireTenant();
  return forTenant(tenantId);
}

/** Repositórios de domínio escopados ao tenant atual. */
export async function tenantRepositories() {
  const { tenantId } = await requireTenant();
  return createTenantRepositories(tenantId);
}
