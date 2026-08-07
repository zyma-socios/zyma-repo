import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/index";

/**
 * A view `support_reply_recipient` contra o banco de verdade.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ELA EXISTE PARA IMPEDIR
 *
 * `resolverDestinatario` precisa do e-mail de quem abriu o chamado, e desde o
 * sprint 3 do painel essa leitura roda TAMBÉM sob a conexão do admin — que é
 * cross-tenant e tem BYPASSRLS. O caminho barato seria `GRANT SELECT ON "user"`,
 * e ele foi RECUSADO pelo dono em 07/08/2026: a tabela tem `name`, `crm` e
 * `acceptedTermsVersion`, e o painel já vê `member`, que liga pessoa a clínica.
 *
 * A view é o contrato dessa recusa. Este arquivo é o que impede a recusa de
 * virar folclore: se alguém acrescentar uma coluna à view "porque é útil", ou
 * apagar o REVOKE numa migration futura, o teste fica vermelho.
 *
 * ⚠️ O teste de que ela NÃO expõe `name` é feito pedindo `name` e esperando o
 * erro. Afirmar sobre o `information_schema` prova a forma; pedir a coluna prova
 * o COMPORTAMENTO — e é o comportamento que protege.
 *
 * RUN_DB_TESTS=1 pnpm --filter @repo/db test
 */

const criados: string[] = [];

describe.skipIf(!process.env.RUN_DB_TESTS)("support_reply_recipient", () => {
  afterAll(async () => {
    if (criados.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: criados } } });
    }
    await prisma.$disconnect();
  });

  it("expõe DUAS colunas, `id` e `email`, e mais nenhuma", async () => {
    const colunas = await prisma.$queryRaw<{ column_name: string }[]>`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'support_reply_recipient'
      ORDER BY ordinal_position
    `;
    expect(colunas.map((c) => c.column_name)).toEqual(["id", "email"]);
  });

  it("pedir `name` FALHA — é a coluna que o painel não pode ver", async () => {
    // `crm` e `acceptedTermsVersion` seguem a mesma sorte pelo mesmo motivo;
    // `name` basta como sentinela da classe.
    await expect(
      prisma.$queryRaw`SELECT r."name" FROM support_reply_recipient r LIMIT 1`,
    ).rejects.toThrow(/does not exist/i);
  });

  it("conta SEM vínculo com clínica nenhuma não aparece", async () => {
    /*
     * O recorte por `member` é o que separa "destinatário de um aviso de
     * suporte" de "a base de pessoas". Uma conta órfã — signup abandonado, ou
     * quem saiu da última clínica — não é destinatário de nada.
     */
    const id = randomUUID();
    criados.push(id);
    await prisma.user.create({
      data: {
        id,
        name: "Zt Sem Vinculo",
        email: `zt-sem-vinculo-${id.slice(0, 8)}@zyma.test`,
        updatedAt: new Date(),
      },
    });

    const achado = await prisma.$queryRaw<{ id: string }[]>`
      SELECT r."id" FROM support_reply_recipient r WHERE r."id" = ${id}
    `;
    expect(achado).toEqual([]);

    // Sanidade do teste: a linha EXISTE na tabela — o que a view faz é filtrar.
    const naTabela = await prisma.user.findUnique({ where: { id }, select: { id: true } });
    expect(naTabela?.id).toBe(id);
  });

  it("quem TEM vínculo aparece, com o e-mail que a tabela guarda", async () => {
    const membro = await prisma.member.findFirst({ select: { userId: true } });
    if (!membro) return; // banco descartável de CI sem membro: nada a provar
    const esperado = await prisma.user.findUnique({
      where: { id: membro.userId },
      select: { email: true },
    });
    const naView = await prisma.$queryRaw<{ id: string; email: string }[]>`
      SELECT r."id", r."email" FROM support_reply_recipient r WHERE r."id" = ${membro.userId}
    `;
    expect(naView).toHaveLength(1);
    expect(naView[0]?.email).toBe(esperado?.email);
  });

  it("o `zyma_app` LÊ e NÃO ESCREVE — a view é auto-atualizável, e o REVOKE é o que segura", async () => {
    /*
     * Sem o REVOKE da migration, o `ALTER DEFAULT PRIVILEGES` de
     * `20260721000001` teria dado DML ao app nesta view — e, como ela é
     * auto-atualizável (um único FROM, sem agregação), um UPDATE aqui
     * reescreveria `user.email`: a coluna de LOGIN, por uma porta que não passa
     * por auth, validação nem auditoria.
     */
    const privs = await prisma.$queryRaw<{ priv: string; tem: boolean }[]>`
      SELECT p AS priv, has_table_privilege('zyma_app', 'support_reply_recipient', p) AS tem
      FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']) AS p
    `;
    const mapa = Object.fromEntries(privs.map((p) => [p.priv, p.tem]));
    expect(mapa).toEqual({ SELECT: true, INSERT: false, UPDATE: false, DELETE: false });
  });
});
