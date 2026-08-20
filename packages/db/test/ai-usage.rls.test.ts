import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma, withTenant } from "../src/index";

/**
 * Malha permanente de ISOLAMENTO do consumo medido de IA (SPEC-ASSISTENTE-IA
 * Sprint 2, feature 2.1 — D110/D111). Prova CONTRA O BANCO REAL, sob o papel
 * `zyma_app` (NOBYPASSRLS), o que a migration `20260820130000_ai_usage`
 * promete:
 *
 *  - `AiCallUsage`: leitura cross-tenant volta VAZIA (não erro), e o WITH CHECK
 *    barra gravar linha marcada como outra clínica;
 *  - sem contexto de tenant, zero linhas (fail-closed);
 *  - ⚠️ o OUTRO SENTIDO, que é o que esta tabela tem de diferente das outras:
 *    `tenantId` é NULÁVEL, e linha de tenant NULO é chamada que não é de
 *    clínica. Ela precisa ser invisível a TODA sessão de clínica — `NULL = 'x'`
 *    é NULL, nunca TRUE. Quem escreve e lê essas linhas é papel com BYPASSRLS
 *    (`zyma_admin` em produção, `neondb_owner` em dev), e é assim que o teste as
 *    semeia: por um cliente separado no `DIRECT_URL`. Sem esse cliente a linha
 *    não existiria e o caso seria vácuo — a policy proíbe até o INSERT.
 *  - `AiModelPrice`: SEM RLS de propósito (dado da EMPRESA, D111) — o app LÊ e
 *    NÃO escreve. O muro de escrita é GRANT, não policy, e quem o prova é
 *    `scripts/check-app-write-grants.mts`; aqui provamos o par visível pelo
 *    banco: SELECT funciona sem contexto de tenant, INSERT é recusado.
 *
 * SQL cru de propósito: o que está sob teste é a POLICY, e o predicado dela é
 * SQL. Ir pelo model do Prisma acrescentaria uma camada entre o teste e o que
 * ele afirma.
 *
 * Requer banco real com as migrations aplicadas. Roda só com RUN_DB_TESTS=1
 * (mesmo gate do rls.isolation.test.ts):
 *
 *   RUN_DB_TESTS=1 pnpm --filter @repo/db test
 *
 * ⚠️ SEM a variável ele é SKIPPED, e skip não prova nada — `packages/db` já tem
 * mais de cem testes pulados por esse mesmo gate.
 */
const A = randomUUID();
const B = randomUUID();

/** Período fixo destes dados, para os DELETE do afterAll não tocarem nada mais. */
const PERIODO = `9999-${String(new Date().getSeconds()).padStart(2, "0")}`;

let usoAId = "";
let usoBId = "";
let usoSemTenantId = "";

/**
 * Cliente com BYPASSRLS (`DIRECT_URL` = `neondb_owner` em dev, o mesmo papel que
 * roda as migrations). Existe por UM motivo: semear e conferir a linha de
 * `tenantId` NULO, que nenhuma sessão sob RLS consegue escrever nem ler. Em
 * produção o equivalente é o `zyma_admin`, que o `apps/admin` usa para somar o
 * custo global da empresa.
 */
const owner = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });

/** Insere uma chamada DENTRO do contexto do próprio tenant (satisfaz o WITH CHECK). */
async function registrarChamada(tenantId: string, kind: string): Promise<string> {
  const id = randomUUID();
  await withTenant(tenantId, (tx) => tx.$executeRaw`
    INSERT INTO "AiCallUsage"
      ("id","tenantId","kind","provider","model","inputTokens","outputTokens","costMicros","period")
    VALUES (${id}, ${tenantId}, ${kind}, 'stub', 'stub-1', 100, 20, 1234, ${PERIODO})
  `);
  return id;
}

describe.skipIf(!process.env.RUN_DB_TESTS)("RLS — AiCallUsage / AiModelPrice (Sprint 2, feature 2.1)", () => {
  beforeAll(async () => {
    await prisma.organization.createMany({
      data: [
        { id: A, name: "Clínica A", slug: `ai-a-${A.slice(0, 8)}` },
        { id: B, name: "Clínica B", slug: `ai-b-${B.slice(0, 8)}` },
      ],
    });
    usoAId = await registrarChamada(A, "scribe");
    usoBId = await registrarChamada(B, "assistant");

    // A linha SEM tenant: só o papel com BYPASSRLS consegue gravá-la.
    usoSemTenantId = randomUUID();
    await owner.$executeRaw`
      INSERT INTO "AiCallUsage"
        ("id","tenantId","kind","provider","model","inputTokens","outputTokens","costMicros","period")
      VALUES (${usoSemTenantId}, NULL, 'assistant', 'stub', 'stub-1', 7, 3, 99, ${PERIODO})
    `;
  });

  afterAll(async () => {
    // Pelo owner: a linha de tenant NULO não cai por DELETE sob RLS, e as outras
    // duas caem juntas no mesmo recorte de período.
    await owner.$executeRaw`DELETE FROM "AiCallUsage" WHERE "period" = ${PERIODO}`;
    await owner.$executeRaw`DELETE FROM "AiModelPrice" WHERE "provider" = 'teste-rls'`;
    await prisma.organization.deleteMany({ where: { id: { in: [A, B] } } });
    await owner.$disconnect();
    await prisma.$disconnect();
  });

  it("A só enxerga o consumo de A; o de B nunca aparece @spec:AC-2.1.2", async () => {
    const linhas = await withTenant(
      A,
      (tx) => tx.$queryRaw<{ id: string; tenantId: string }[]>`
        SELECT "id","tenantId" FROM "AiCallUsage" WHERE "period" = ${PERIODO}
      `,
    );
    expect(linhas.length).toBeGreaterThan(0);
    expect(linhas.every((l) => l.tenantId === A)).toBe(true);
    expect(linhas.some((l) => l.id === usoAId)).toBe(true);
    expect(linhas.some((l) => l.id === usoBId)).toBe(false);
  });

  it("buscar o consumo de B por ID direto, a partir de A, volta VAZIO (não erro) @spec:AC-2.1.2", async () => {
    const achado = await withTenant(
      A,
      (tx) => tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "AiCallUsage" WHERE "id" = ${usoBId}`,
    );
    expect(achado).toEqual([]);
  });

  it("a SOMA do mês em A não inclui um micro sequer do consumo de B @spec:AC-2.1.2", async () => {
    // É a leitura que a feature existe para servir — e a que mais dói errada:
    // um total contaminado não parece erro, parece número.
    const [linha] = await withTenant(
      A,
      (tx) => tx.$queryRaw<{ total: bigint | null; n: bigint }[]>`
        SELECT sum("costMicros")::bigint AS total, count(*) AS n
          FROM "AiCallUsage" WHERE "period" = ${PERIODO}
      `,
    );
    expect(Number(linha!.n)).toBe(1);
    expect(Number(linha!.total)).toBe(1234);
  });

  it("sem contexto de tenant é fail-closed: zero linhas @spec:AC-2.1.2", async () => {
    const linhas = await prisma.$queryRaw<unknown[]>`
      SELECT "id" FROM "AiCallUsage" WHERE "period" = ${PERIODO}
    `;
    expect(linhas.length).toBe(0);
  });

  it("A não grava consumo marcado como tenant B (WITH CHECK) @spec:AC-2.1.2", async () => {
    await expect(
      withTenant(A, (tx) => tx.$executeRaw`
        INSERT INTO "AiCallUsage"
          ("id","tenantId","kind","provider","model","costMicros","period")
        VALUES (${randomUUID()}, ${B}, 'assistant', 'stub', 'stub-1', 500, ${PERIODO})
      `),
    ).rejects.toThrow();
  });

  /* ── O outro sentido: a linha que não é de clínica nenhuma ──────────────── */

  it("linha de tenantId NULO existe no banco (semeada pelo papel com BYPASSRLS) @spec:AC-2.1.2", async () => {
    // Guarda contra o caso vácuo: sem esta asserção, os dois testes abaixo
    // passariam mesmo que a linha nunca tivesse sido gravada.
    const [linha] = await owner.$queryRaw<{ id: string; tenantId: string | null }[]>`
      SELECT "id","tenantId" FROM "AiCallUsage" WHERE "id" = ${usoSemTenantId}
    `;
    expect(linha?.id).toBe(usoSemTenantId);
    expect(linha?.tenantId).toBeNull();
  });

  it("linha de tenantId NULO é invisível a A e a B — a nenhuma sessão de clínica @spec:AC-2.1.2", async () => {
    for (const tenant of [A, B]) {
      const achado = await withTenant(
        tenant,
        (tx) => tx.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "AiCallUsage" WHERE "id" = ${usoSemTenantId}
        `,
      );
      expect(achado).toEqual([]);
    }
  });

  it("a clínica não consegue gravar consumo SEM tenant (não há como se esconder da própria conta) @spec:AC-2.1.2", async () => {
    await expect(
      withTenant(A, (tx) => tx.$executeRaw`
        INSERT INTO "AiCallUsage"
          ("id","tenantId","kind","provider","model","costMicros","period")
        VALUES (${randomUUID()}, NULL, 'assistant', 'stub', 'stub-1', 500, ${PERIODO})
      `),
    ).rejects.toThrow();
  });

  /* ── AiModelPrice: sem RLS, e o app não escreve ─────────────────────────── */

  it("AiModelPrice é legível SEM contexto de tenant (não tem RLS, é dado da empresa) @spec:AC-2.1.2", async () => {
    await owner.$executeRaw`
      INSERT INTO "AiModelPrice"
        ("id","provider","model","inputMicrosPerMTok","outputMicrosPerMTok","effectiveFrom","createdByAdminId")
      VALUES (${randomUUID()}, 'teste-rls', 'stub-1', 3000000, 15000000, now(), 'admin-teste')
    `;
    const linhas = await prisma.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "AiModelPrice" WHERE "provider" = 'teste-rls'
    `;
    expect(linhas.length).toBe(1);
  });

  it("o app NÃO grava preço de modelo — o muro é o GRANT, não a policy @spec:AC-2.1.3", async () => {
    await expect(
      prisma.$executeRaw`
        INSERT INTO "AiModelPrice"
          ("id","provider","model","inputMicrosPerMTok","outputMicrosPerMTok","effectiveFrom","createdByAdminId")
        VALUES (${randomUUID()}, 'teste-rls', 'intruso', 1, 1, now(), 'intruso')
      `,
    ).rejects.toThrow();
  });
});
