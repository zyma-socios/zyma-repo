import { Prisma } from "@prisma/client";
import { prisma } from "./client";

/**
 * Define o tenant da transação corrente via `set_config(..., true)`
 * (transaction-LOCAL == SET LOCAL). O 3º argumento `true` é o que torna isto
 * seguro sob o pooler do Neon (PgBouncer em modo transação): a variável vive
 * só dentro da transação e não vaza para a próxima request que reusar a conexão.
 *
 * O `tenantId` é interpolado por tagged template do Prisma → vai como parâmetro
 * vinculado ($1), NÃO concatenado: sem brecha de SQL injection.
 */
function setTenantSql(tx: { $executeRaw: typeof prisma.$executeRaw }, tenantId: string) {
  return tx.$executeRaw`SELECT set_config('app.current_tenant', ${tenantId}, true)`;
}

/**
 * Cliente Prisma escopado a um tenant. Toda operação é envolvida numa transação
 * que primeiro seta `app.current_tenant` na MESMA conexão, imediatamente antes
 * da query. É o que faz o RLS + pooler do Neon funcionarem com segurança.
 *
 *   const tdb = forTenant(ctx.tenantId);
 *   const pacientes = await tdb.patient.findMany(); // só as linhas deste tenant
 *
 * Para várias operações sob o mesmo contexto (transação interativa), use
 * `withTenant()` em vez de chamar `tdb.$transaction(...)`.
 */
export function forTenant(tenantId: string) {
  return prisma.$extends({
    query: {
      $allModels: {
        async $allOperations({ args, query }) {
          const [, result] = await prisma.$transaction([
            setTenantSql(prisma, tenantId),
            query(args),
          ]);
          return result;
        },
      },
    },
  });
}

export type TenantPrismaClient = ReturnType<typeof forTenant>;

/**
 * Executa várias operações sob o mesmo contexto de tenant, numa única transação
 * interativa. Seta `app.current_tenant` uma vez e roda o callback; todas as
 * queries em `tx` enxergam apenas as linhas do tenant.
 *
 *   await withTenant(ctx.tenantId, async (tx) => {
 *     const d = await tx.prontuarioDraft.create({ data: {...} });
 *     await tx.auditLog.create({ data: {...} });
 *     return d;
 *   });
 */
export async function withTenant<T>(
  tenantId: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await setTenantSql(tx, tenantId);
    return fn(tx);
  });
}
