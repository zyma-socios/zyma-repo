import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma, withTenant } from "../src/index";

/**
 * Malha permanente de ISOLAMENTO do canal de suporte (SPEC-WEB-SITE Sprint 4,
 * feature 4.1). Prova CONTRA O BANCO REAL, sob o papel `zyma_app`
 * (NOBYPASSRLS), o que a migration 20260803000000_suporte promete:
 *
 *  - SupportTicket: leitura cross-tenant volta VAZIA (não erro) e o WITH CHECK
 *    barra gravar linha marcada como outra clínica;
 *  - SupportMessage: o escopo é HERDADO do ticket. A tabela não tem `tenantId`
 *    — a policy é um EXISTS sobre o SupportTicket visível. Esta é a parte que
 *    mais merece teste: é o primeiro caso do schema em que a proteção de uma
 *    tabela depende do estado de OUTRA;
 *  - sem contexto de tenant, zero linhas (fail-closed) nas duas;
 *  - FK de `ticketId` violada → erro de banco (base do "chamado não encontrado"
 *    como erro de negócio, nunca uma mensagem órfã);
 *  - mensagem nova + `lastMessageAt` na MESMA transação, com o valor decidido
 *    por COMPARAÇÃO: mensagem gravada fora de ordem não faz a thread andar para
 *    trás na fila do admin. ⚠️ A regra mudou de lugar em 17/08/2026 (B65): ela
 *    era `nextLastMessageAt`, um `Math.max` em JS de `@repo/contracts`, e hoje é
 *    `avancarLastMessageAt` (`src/support-reply.ts`), que compara no `where` do
 *    `updateMany`. A função antiga foi APAGADA — não a procure.
 *
 * SQL cru de propósito: o que está sob teste é a POLICY, e o predicado dela é
 * SQL. Ir pelo model do Prisma acrescentaria uma camada entre o teste e o que
 * ele afirma.
 *
 * Requer banco real com as migrations aplicadas. Roda só com RUN_DB_TESTS=1
 * (mesmo gate do rls.isolation.test.ts):
 *
 *   RUN_DB_TESTS=1 pnpm --filter @repo/db test
 */
const A = randomUUID();
const B = randomUUID();

let ticketAId = "";
let ticketBId = "";
let msgAId = "";
let msgBId = "";

/** Insere um ticket DENTRO do contexto do próprio tenant (satisfaz o WITH CHECK). */
async function criarTicket(tenantId: string, subject: string): Promise<string> {
  const id = randomUUID();
  await withTenant(tenantId, (tx) => tx.$executeRaw`
    INSERT INTO "SupportTicket" ("id","tenantId","openedByUserId","category","subject","updatedAt")
    VALUES (${id}, ${tenantId}, ${`user-${tenantId.slice(0, 8)}`}, 'PROBLEMA'::"SupportCategory", ${subject}, now())
  `);
  return id;
}

async function criarMensagem(tenantId: string, ticketId: string, body: string): Promise<string> {
  const id = randomUUID();
  await withTenant(tenantId, (tx) => tx.$executeRaw`
    INSERT INTO "SupportMessage" ("id","ticketId","authorType","authorId","body")
    VALUES (${id}, ${ticketId}, 'USUARIO'::"SupportAuthorType", 'user-fake', ${body})
  `);
  return id;
}

async function listarTickets(tenantId: string): Promise<{ id: string; tenantId: string }[]> {
  return withTenant(tenantId, (tx) => tx.$queryRaw`SELECT "id","tenantId" FROM "SupportTicket"`);
}

describe.skipIf(!process.env.RUN_DB_TESTS)("RLS — suporte (Sprint 4, feature 4.1)", () => {
  beforeAll(async () => {
    await prisma.organization.createMany({
      data: [
        { id: A, name: "Clínica A", slug: `sup-a-${A.slice(0, 8)}` },
        { id: B, name: "Clínica B", slug: `sup-b-${B.slice(0, 8)}` },
      ],
    });
    ticketAId = await criarTicket(A, "Chamado da clínica A");
    ticketBId = await criarTicket(B, "Chamado da clínica B");
    msgAId = await criarMensagem(A, ticketAId, "Mensagem de A");
    msgBId = await criarMensagem(B, ticketBId, "Mensagem de B");
  });

  afterAll(async () => {
    // A mensagem cai por cascade junto com o ticket, mas apagamos explicitamente
    // para o teste não depender do cascade que ele mesmo poderia ter quebrado.
    await withTenant(A, (tx) => tx.$executeRaw`DELETE FROM "SupportMessage"`);
    await withTenant(B, (tx) => tx.$executeRaw`DELETE FROM "SupportMessage"`);
    await withTenant(A, (tx) => tx.$executeRaw`DELETE FROM "SupportTicket"`);
    await withTenant(B, (tx) => tx.$executeRaw`DELETE FROM "SupportTicket"`);
    await prisma.organization.deleteMany({ where: { id: { in: [A, B] } } });
    await prisma.$disconnect();
  });

  it("A só enxerga o chamado de A; o de B nunca aparece", async () => {
    const rows = await listarTickets(A);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.tenantId === A)).toBe(true);
    expect(rows.some((r) => r.id === ticketAId)).toBe(true);
    expect(rows.some((r) => r.id === ticketBId)).toBe(false);
  });

  it("buscar o chamado de B por ID direto, a partir de A, retorna VAZIO (não erro)", async () => {
    // É o que sustenta o 404 sem revelar existência na server action da 4.2.
    const found = await withTenant(
      A,
      (tx) => tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "SupportTicket" WHERE "id" = ${ticketBId}`,
    );
    expect(found).toEqual([]);
  });

  it("sem contexto de tenant é fail-closed nas duas tabelas (zero linhas)", async () => {
    const tickets = await prisma.$queryRaw<unknown[]>`SELECT "id" FROM "SupportTicket"`;
    const mensagens = await prisma.$queryRaw<unknown[]>`SELECT "id" FROM "SupportMessage"`;
    expect(tickets.length).toBe(0);
    expect(mensagens.length).toBe(0);
  });

  it("A não grava chamado marcado como tenant B (WITH CHECK)", async () => {
    await expect(
      withTenant(A, (tx) => tx.$executeRaw`
        INSERT INTO "SupportTicket" ("id","tenantId","openedByUserId","category","subject","updatedAt")
        VALUES (${randomUUID()}, ${B}, 'intruso', 'DUVIDA'::"SupportCategory", 'chamado intruso', now())
      `),
    ).rejects.toThrow();
  });

  /* ── SupportMessage: escopo herdado do ticket ──────────────────────────── */

  it("A lê a mensagem do próprio chamado e NUNCA a de B", async () => {
    const rows = await withTenant(
      A,
      (tx) => tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "SupportMessage"`,
    );
    expect(rows.some((r) => r.id === msgAId)).toBe(true);
    expect(rows.some((r) => r.id === msgBId)).toBe(false);
  });

  it("A não grava mensagem no chamado de B (WITH CHECK do EXISTS)", async () => {
    await expect(criarMensagem(A, ticketBId, "mensagem intrusa")).rejects.toThrow();
  });

  it("ticketId inexistente → erro do banco (nunca mensagem órfã)", async () => {
    await expect(criarMensagem(A, `nao-existe-${randomUUID()}`, "sem chamado")).rejects.toThrow();
  });

  /* ── lastMessageAt na mesma transação ──────────────────────────────────── */

  it("mensagem nova e lastMessageAt são gravados na MESMA transação", async () => {
    const antes = await withTenant(
      A,
      (tx) => tx.$queryRaw<{ lastMessageAt: Date }[]>`
        SELECT "lastMessageAt" FROM "SupportTicket" WHERE "id" = ${ticketAId}
      `,
    );
    const nova = new Date(Date.now() + 60_000);
    const msgId = randomUUID();

    await withTenant(A, async (tx) => {
      await tx.$executeRaw`
        INSERT INTO "SupportMessage" ("id","ticketId","authorType","authorId","body","createdAt")
        VALUES (${msgId}, ${ticketAId}, 'ADMIN'::"SupportAuthorType", 'admin-fake', 'resposta', ${nova})
      `;
      // GREATEST = a mesma regra de `avancarLastMessageAt` escrita no SQL:
      // comparação, não sobrescrita cega. (Até 17/08/2026 esta linha citava
      // `nextLastMessageAt`, que era a versão em memória — apagada no B65.)
      await tx.$executeRaw`
        UPDATE "SupportTicket"
           SET "lastMessageAt" = GREATEST("lastMessageAt", ${nova}), "updatedAt" = now()
         WHERE "id" = ${ticketAId}
      `;
    });

    const depois = await withTenant(
      A,
      (tx) => tx.$queryRaw<{ lastMessageAt: Date; n: bigint }[]>`
        SELECT t."lastMessageAt", (SELECT count(*) FROM "SupportMessage" m WHERE m."ticketId" = t."id") AS n
          FROM "SupportTicket" t WHERE t."id" = ${ticketAId}
      `,
    );
    expect(depois[0]!.lastMessageAt.getTime()).toBe(nova.getTime());
    expect(depois[0]!.lastMessageAt.getTime()).toBeGreaterThan(antes[0]!.lastMessageAt.getTime());
    expect(Number(depois[0]!.n)).toBe(2);
  });

  it("mensagem gravada FORA DE ORDEM não faz lastMessageAt retroceder", async () => {
    const atual = await withTenant(
      A,
      (tx) => tx.$queryRaw<{ lastMessageAt: Date }[]>`
        SELECT "lastMessageAt" FROM "SupportTicket" WHERE "id" = ${ticketAId}
      `,
    );
    const antiga = new Date(atual[0]!.lastMessageAt.getTime() - 30_000);

    await withTenant(A, async (tx) => {
      await tx.$executeRaw`
        INSERT INTO "SupportMessage" ("id","ticketId","authorType","authorId","body","createdAt")
        VALUES (${randomUUID()}, ${ticketAId}, 'USUARIO'::"SupportAuthorType", 'user-fake', 'atrasada', ${antiga})
      `;
      await tx.$executeRaw`
        UPDATE "SupportTicket" SET "lastMessageAt" = GREATEST("lastMessageAt", ${antiga})
         WHERE "id" = ${ticketAId}
      `;
    });

    const depois = await withTenant(
      A,
      (tx) => tx.$queryRaw<{ lastMessageAt: Date }[]>`
        SELECT "lastMessageAt" FROM "SupportTicket" WHERE "id" = ${ticketAId}
      `,
    );
    expect(depois[0]!.lastMessageAt.getTime()).toBe(atual[0]!.lastMessageAt.getTime());
  });
});
