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

/**
 * Contexto para o lookup ANÔNIMO do feed ICS (`GET /api/calendar/{token}`).
 *
 * CalendarFeed tem RLS com duas políticas: `tenant_isolation` (as operações da
 * clínica, via withTenant) e `public_token_lookup`, que só libera SELECT da
 * linha cujo `token` casa com `app.feed_token`. Como a rota do feed não tem
 * sessão (logo não tem tenant), ela seta ESTE guc — e continua enxergando
 * exatamente uma linha, nunca a tabela toda.
 *
 * Mesmo cuidado do withTenant: `set_config(..., true)` é transaction-local
 * (seguro sob o pooler) e o token vai como parâmetro vinculado.
 */
export async function withFeedToken<T>(
  token: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.feed_token', ${token}, true)`;
    return fn(tx);
  });
}

/**
 * Contexto para o lookup ANÔNIMO do portal do paciente (`/p/{token}`).
 *
 * PatientShareLink tem RLS com duas políticas: `tenant_isolation` (as operações
 * da clínica — create/revoke — via withTenant) e `public_token_lookup`, que só
 * libera SELECT da linha cujo `tokenHash` casa com `app.share_token`. Como o
 * portal resolve o link sem sessão (logo sem tenant), ele seta ESTE guc — e
 * continua enxergando no máximo uma linha, nunca a tabela toda.
 *
 * `tokenHash` (não o token cru) é o que a policy compara: passe o MESMO valor
 * que está gravado na coluna, i.e. `sha256(token)`. Assim o backstop do B41
 * fecha o furo sem quebrar o portal.
 *
 * Mesmo cuidado do withFeedToken: `set_config(..., true)` é transaction-local
 * (seguro sob o pooler do Neon) e o hash vai como parâmetro vinculado.
 */
export async function withShareToken<T>(
  tokenHash: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.share_token', ${tokenHash}, true)`;
    return fn(tx);
  });
}

/**
 * Contexto para o lookup ANÔNIMO da verificação de documento
 * (`/verificar/{protocolo}` — sprint 3 da SPEC-ICP-CERTILLION).
 *
 * `Document` tem RLS com duas políticas: `tenant_isolation` (emitir, listar e
 * assinar, via withTenant) e `public_verification_lookup`, que só libera SELECT
 * da linha cujo `verificationProtocol` casa com `app.verification_protocol`.
 * Como o farmacêutico abre a rota sem conta (logo sem tenant), ela seta ESTE
 * guc — e continua enxergando no máximo uma linha, nunca a tabela.
 *
 * 🔴 O protocolo é o SEGREDO: ele vai impresso no rodapé e dentro do QR, e a
 * defesa contra enumeração é a ENTROPIA (≥128 bits, ver
 * `generateVerificationProtocol` em apps/web/lib/pdf-medical.ts), não rate
 * limit — a app roda em serverless e limite em memória não vale entre
 * instâncias.
 *
 * ⚠️ A linha destrancada carrega `title`, que é `"Receita de <nome COMPLETO do
 * paciente>"`. Quem chama daqui seleciona campo a campo; devolver a linha
 * inteira vaza o nome que a D55 mandou não mostrar.
 *
 * Mesmo cuidado do withShareToken: `set_config(..., true)` é transaction-local
 * (seguro sob o pooler do Neon) e o protocolo vai como parâmetro vinculado.
 */
export async function withVerificationProtocol<T>(
  protocolo: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.verification_protocol', ${protocolo}, true)`;
    return fn(tx);
  });
}
