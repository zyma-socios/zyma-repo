import { PrismaClient } from "@prisma/client";

/**
 * Cliente Prisma singleton (base, NÃO escopado por tenant).
 *
 * Use-o diretamente apenas para:
 *  - a camada de auth (Better Auth) — tabelas sem RLS;
 *  - operações administrativas/sistema.
 *
 * Para QUALQUER dado de domínio, use `forTenant(tenantId)` / `withTenant()`
 * (ver tenant.ts) — só assim o `app.current_tenant` do RLS é setado. Uma query
 * de domínio feita por este cliente base, sem contexto de tenant, é fail-closed
 * (RLS retorna zero linhas).
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
