import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma, withTenant } from "../src/index";

/**
 * Malha permanente de ISOLAMENTO da conversa do assistente (SPEC-ASSISTENTE-IA
 * Sprint 4, feature 4.1 — D115). Prova CONTRA O BANCO REAL, sob o papel
 * `zyma_app` (NOBYPASSRLS), o que a migration `20260821120000_assistant_threads`
 * promete.
 *
 * ☠️ O QUE ESTA TABELA TEM DE DIFERENTE, e que é a razão de metade dos casos
 * abaixo: `AssistantMessage` tem `tenantId` PRÓPRIO e também uma FK para a
 * thread. São dois caminhos para a mesma pergunta ("de quem é esta mensagem?"),
 * e a policy só olha UM deles — a coluna. Isso abre uma classe de defeito que
 * não existe nas outras tabelas do repo: uma mensagem pode, em tese, ser gravada
 * apontando para a thread de A e carimbada como tenant B, ou o contrário. Os
 * dois sentidos estão testados, porque um deles vaza LEITURA e o outro
 * envenena a conversa alheia com texto de fora.
 *
 * ⚠️ E o motivo de a coluna existir mesmo assim está na migration: RLS não
 * atravessa junção sozinha. Uma policy que dependesse da thread precisaria de
 * subconsulta em toda leitura, e o isolamento passaria a depender de a thread
 * estar visível — isto é, de outra policy. Coluna própria faz a mensagem se
 * defender sozinha.
 *
 * SQL cru de propósito: o que está sob teste é a POLICY, e o predicado dela é
 * SQL. Ir pelo model do Prisma acrescentaria uma camada entre o teste e o que
 * ele afirma.
 *
 * Requer banco real com as migrations aplicadas. Roda só com RUN_DB_TESTS=1:
 *
 *   RUN_DB_TESTS=1 pnpm --filter @repo/db test
 *
 * ⚠️ SEM a variável ele é SKIPPED, e skip não prova nada.
 */
const A = randomUUID();
const B = randomUUID();

const USER_A = randomUUID();
const USER_B = randomUUID();

/** Marca destes dados, para o teardown não tocar em nada mais. */
const MARCA = `rls-teste-${randomUUID().slice(0, 8)}`;

let threadAId = "";
let threadBId = "";
let msgAId = "";
let msgBId = "";

/**
 * Cliente com BYPASSRLS (`DIRECT_URL` = `neondb_owner` em dev, o mesmo papel que
 * roda as migrations). Aqui ele serve para o teardown e para as asserções
 * anti-vácuo — conferir que a linha que o teste diz estar escondida EXISTE
 * mesmo, em vez de nunca ter sido gravada.
 */
const owner = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });

async function criarThread(tenantId: string, userId: string): Promise<string> {
  const id = randomUUID();
  await withTenant(tenantId, (tx) => tx.$executeRaw`
    INSERT INTO "AssistantThread" ("id","tenantId","userId","title","updatedAt")
    VALUES (${id}, ${tenantId}, ${userId}, ${MARCA}, now())
  `);
  return id;
}

async function criarMensagem(
  tenantId: string,
  threadId: string,
  content: string,
): Promise<string> {
  const id = randomUUID();
  await withTenant(tenantId, (tx) => tx.$executeRaw`
    INSERT INTO "AssistantMessage" ("id","tenantId","threadId","role","content")
    VALUES (${id}, ${tenantId}, ${threadId}, 'user', ${content})
  `);
  return id;
}

describe.skipIf(!process.env.RUN_DB_TESTS)(
  "RLS — AssistantThread / AssistantMessage (Sprint 4, feature 4.1)",
  () => {
    beforeAll(async () => {
      await prisma.organization.createMany({
        data: [
          { id: A, name: "Clínica A", slug: `as-a-${A.slice(0, 8)}` },
          { id: B, name: "Clínica B", slug: `as-b-${B.slice(0, 8)}` },
        ],
      });
      threadAId = await criarThread(A, USER_A);
      threadBId = await criarThread(B, USER_B);
      msgAId = await criarMensagem(A, threadAId, `${MARCA} pergunta de A`);
      msgBId = await criarMensagem(B, threadBId, `${MARCA} pergunta de B`);
    });

    afterAll(async () => {
      // Pelo owner, e as mensagens caem por cascade junto com as threads.
      await owner.$executeRaw`DELETE FROM "AssistantThread" WHERE "title" = ${MARCA}`;
      await prisma.organization.deleteMany({ where: { id: { in: [A, B] } } });
      await owner.$disconnect();
      await prisma.$disconnect();
    });

    /* ── Guarda anti-vácuo ───────────────────────────────────────────────── */

    it("as quatro linhas do cenário existem mesmo no banco @spec:AC-4.1.1", async () => {
      /*
       * ☠️ ESTE CASO É O QUE IMPEDE OS DEMAIS DE PASSAREM POR VÁCUO. Sem ele,
       * um erro no `beforeAll` que não gravasse nada faria todos os "não
       * enxerga" abaixo passarem — provando o oposto do que anunciam. É a
       * lição das três perguntas de "lista vazia" do sprint 3, que passavam
       * sem exercitar o filtro que o docblock alegava testar.
       */
      const threads = await owner.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "AssistantThread" WHERE "title" = ${MARCA}
      `;
      const msgs = await owner.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "AssistantMessage" WHERE "content" LIKE ${`${MARCA}%`}
      `;
      expect(threads.map((t) => t.id).sort()).toEqual([threadAId, threadBId].sort());
      expect(msgs.map((m) => m.id).sort()).toEqual([msgAId, msgBId].sort());
    });

    /* ── Thread ──────────────────────────────────────────────────────────── */

    it("A só enxerga a conversa de A; a de B nunca aparece @spec:AC-4.1.1", async () => {
      const linhas = await withTenant(
        A,
        (tx) => tx.$queryRaw<{ id: string; tenantId: string }[]>`
          SELECT "id","tenantId" FROM "AssistantThread" WHERE "title" = ${MARCA}
        `,
      );
      expect(linhas.length).toBe(1);
      expect(linhas[0]!.id).toBe(threadAId);
      expect(linhas.some((l) => l.id === threadBId)).toBe(false);
    });

    it("buscar a conversa de B por ID direto, a partir de A, volta VAZIO (não erro) @spec:AC-4.1.1", async () => {
      /*
       * VAZIO e não erro, de propósito: "sem permissão" CONFIRMA que o registro
       * existe, e é justamente isso que não se pode revelar. Mesmo desenho do
       * `null` da `ficha_do_paciente` (AC-3.2.7).
       */
      const achado = await withTenant(
        A,
        (tx) => tx.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "AssistantThread" WHERE "id" = ${threadBId}
        `,
      );
      expect(achado).toEqual([]);
    });

    it("sem contexto de tenant é fail-closed: zero conversas @spec:AC-4.1.1", async () => {
      const linhas = await prisma.$queryRaw<unknown[]>`
        SELECT "id" FROM "AssistantThread" WHERE "title" = ${MARCA}
      `;
      expect(linhas.length).toBe(0);
    });

    it("A não grava conversa marcada como tenant B (WITH CHECK) @spec:AC-4.1.1", async () => {
      await expect(
        withTenant(A, (tx) => tx.$executeRaw`
          INSERT INTO "AssistantThread" ("id","tenantId","userId","title","updatedAt")
          VALUES (${randomUUID()}, ${B}, ${USER_A}, ${MARCA}, now())
        `),
      ).rejects.toThrow();
    });

    /* ── Mensagem ────────────────────────────────────────────────────────── */

    it("A só enxerga as mensagens de A @spec:AC-4.1.1", async () => {
      const linhas = await withTenant(
        A,
        (tx) => tx.$queryRaw<{ id: string; content: string }[]>`
          SELECT "id","content" FROM "AssistantMessage" WHERE "content" LIKE ${`${MARCA}%`}
        `,
      );
      expect(linhas.length).toBe(1);
      expect(linhas[0]!.id).toBe(msgAId);
      /*
       * O corpo da mensagem é o que esta policy existe para conter: é texto que
       * o usuário digitou e pode conter qualquer coisa. Asserir sobre o
       * conteúdo, e não só sobre o id, é o que torna o vazamento visível caso
       * ele volte.
       */
      expect(linhas[0]!.content).toContain("pergunta de A");
      expect(linhas.some((l) => l.content.includes("pergunta de B"))).toBe(false);
    });

    it("sem contexto de tenant é fail-closed: zero mensagens @spec:AC-4.1.1", async () => {
      const linhas = await prisma.$queryRaw<unknown[]>`
        SELECT "id" FROM "AssistantMessage" WHERE "content" LIKE ${`${MARCA}%`}
      `;
      expect(linhas.length).toBe(0);
    });

    /* ── Os dois caminhos da mensagem, que é o que esta tabela tem a mais ── */

    it("A não grava mensagem NA PRÓPRIA thread carimbada como tenant B @spec:AC-4.1.1", async () => {
      // Envenenaria a conta de B: linha de B que só A consegue ler.
      await expect(
        withTenant(A, (tx) => tx.$executeRaw`
          INSERT INTO "AssistantMessage" ("id","tenantId","threadId","role","content")
          VALUES (${randomUUID()}, ${B}, ${threadAId}, 'user', ${`${MARCA} veneno`})
        `),
      ).rejects.toThrow();
    });

    it("A não grava mensagem própria DENTRO da thread de B @spec:AC-4.1.1", async () => {
      /*
       * ☠️ O SENTIDO QUE A FK NÃO PROTEGE. `threadBId` existe de verdade, então
       * a FK está satisfeita — para o Postgres é uma linha perfeitamente
       * válida. Quem recusa é a policy, pelo `tenantId` da MENSAGEM... e é aqui
       * que a asserção precisa ser lida com cuidado: o INSERT falha, mas o
       * motivo pode ser a FK não enxergar a thread de B sob RLS. Os dois
       * motivos recusam, e os dois são o comportamento certo — o que não pode
       * é passar.
       */
      await expect(
        withTenant(A, (tx) => tx.$executeRaw`
          INSERT INTO "AssistantMessage" ("id","tenantId","threadId","role","content")
          VALUES (${randomUUID()}, ${A}, ${threadBId}, 'user', ${`${MARCA} intruso`})
        `),
      ).rejects.toThrow();

      // E o efeito colateral que importa: nada entrou na conversa de B.
      const naThreadDeB = await owner.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "AssistantMessage" WHERE "threadId" = ${threadBId}
      `;
      expect(naThreadDeB.length).toBe(1);
      expect(naThreadDeB[0]!.id).toBe(msgBId);
    });

    it("apagar a conversa leva as mensagens junto (cascade), e só as dela @spec:AC-4.1.9", async () => {
      /*
       * A purga de 30 dias se apoia neste cascade. Provado aqui, contra o banco,
       * porque `onDelete: Cascade` no schema é declaração — o que vale é a
       * constraint que a migration criou.
       */
      const t = await criarThread(A, USER_A);
      await criarMensagem(A, t, `${MARCA} some junto`);

      await withTenant(A, (tx) => tx.$executeRaw`
        DELETE FROM "AssistantThread" WHERE "id" = ${t}
      `);

      const sobrou = await owner.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "AssistantMessage" WHERE "threadId" = ${t}
      `;
      expect(sobrou).toEqual([]);
      // E a conversa original de A continua de pé — o cascade não é vassoura.
      const original = await owner.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "AssistantMessage" WHERE "id" = ${msgAId}
      `;
      expect(original.length).toBe(1);
    });
  },
);
