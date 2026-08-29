import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma, withTenant } from "../src/index";

/**
 * `SignatureAttempt` CONTRA O POSTGRES — a policy, o unique e as colunas.
 * Sprint 4 da `SPEC-ICP-CERTILLION`, feature 4.1.
 *
 * Carrega as tags AC-4.1.1, AC-4.1.4 e AC-4.1.5.
 *
 * 🔴 **B424 — CONFIRA POR ARQUIVO**: a tag `@spec` (com o número do criterion) não tem namespace e
 * colide com outras SPECs. As deste arquivo são todas da `SPEC-ICP-CERTILLION`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ISTO PRECISA DO POSTGRES, E UM DUBLÊ NÃO SERVE
 *
 * As duas coisas sob teste — uma POLICY e um índice ÚNICO — rodam DENTRO do
 * banco. Um dublê delas é a minha crença sobre o que elas fazem, escrita duas
 * vezes: se eu entendi errado, escrevo o dublê errado do mesmo jeito e o teste
 * concorda com o defeito. O predicado do saneamento do sprint 2 errou duas
 * vezes em direções opostas antes de alguém medir contra o Postgres.
 *
 * E há detalhe que só o banco sabe: `current_setting(..., true)` devolve NULL
 * quando o guc não foi setado, e comparação com NULL avalia NULL — a linha não
 * entra no WHERE. É lógica de três valores, não booleana. É por isso que papel
 * errado numa tabela com RLS **não dá 403: dá ZERO, sem erro** — e um caso de
 * "não deve aparecer" passaria por lista vazia, afirmando que o dado não vazou
 * quando na verdade não se olhou dado nenhum. Por isso toda asserção de
 * ausência aqui tem, ao lado, uma **âncora que EXIGE conteúdo**.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ B425 ABERTA: os testes de `packages/db` NÃO rodam no CI —
 * `pnpm --filter @repo/db test` sai VERDE com 170 skipped. Rode com:
 *
 *   RUN_DB_TESTS=1 pnpm --filter @repo/db test
 *
 * ⛔ E rode sob o papel `zyma_app` (a `DATABASE_URL` do `packages/db/.env`),
 * NUNCA sob o `neondb_owner` da `DIRECT_URL`: papel com `BYPASSRLS` aprova
 * TUDO e transformaria este arquivo inteiro em cobertura imaginária — além de
 * ser o caminho pelo qual o banco já foi apagado uma vez (B443, e o incidente
 * de 06/08/2026).
 */

const A = randomUUID();
const B = randomUUID();

/** O domínio de `targetKind` × alvo. Um par não é o domínio (B442). */
const ALVOS = [
  { kind: "PRONTUARIO", id: "entry-1" },
  { kind: "DOCUMENT", id: "doc-receita" },
  { kind: "DOCUMENT", id: "doc-atestado" },
  { kind: "DOCUMENT", id: "doc-pedido-exame" },
] as const;

const SHA = "a".repeat(64);

function abrir(tenantId: string, alvo: { kind: string; id: string }, sourceSha256 = SHA) {
  return withTenant(tenantId, (tx) =>
    tx.signatureAttempt.upsert({
      where: {
        tenantId_targetKind_targetId_sourceSha256: {
          tenantId,
          targetKind: alvo.kind,
          targetId: alvo.id,
          sourceSha256,
        },
      },
      update: { userId: `medico-${tenantId.slice(0, 8)}` },
      create: {
        tenantId,
        userId: `medico-${tenantId.slice(0, 8)}`,
        targetKind: alvo.kind,
        targetId: alvo.id,
        sourceSha256,
        profile: "AD_RB",
        adapter: "mock",
      },
      select: { id: true, transactionId: true, documentHash: true },
    }),
  );
}

describe.skipIf(!process.env.RUN_DB_TESTS)("SignatureAttempt no banco", () => {
  beforeAll(async () => {
    await prisma.organization.createMany({
      data: [
        { id: A, name: "Clínica A", slug: `sa-a-${A.slice(0, 8)}` },
        { id: B, name: "Clínica B", slug: `sa-b-${B.slice(0, 8)}` },
      ],
    });
    for (const alvo of ALVOS) await abrir(A, alvo);
    await abrir(B, { kind: "PRONTUARIO", id: "entry-de-B" });
  });

  afterAll(async () => {
    /*
     * ☠️ O `where` NÃO é redundante com o `withTenant`. O `withTenant` confia na
     * RLS para limitar o alcance — e a RLS **não se aplica** a papel com
     * `BYPASSRLS`. Sob o `neondb_owner`, `deleteMany({})` sem `where` não apaga
     * o tenant A: apaga a tabela INTEIRA. É a B443, e não é hipótese neste
     * repositório: o banco JÁ foi apagado assim em 06/08/2026.
     */
    await withTenant(A, (tx) => tx.signatureAttempt.deleteMany({ where: { tenantId: A } }));
    await withTenant(B, (tx) => tx.signatureAttempt.deleteMany({ where: { tenantId: B } }));
    await prisma.organization.deleteMany({ where: { id: { in: [A, B] } } });
    await prisma.$disconnect();
  });

  /* ══════════════════ AC-4.1.1 — o schema está de pé ══════════════════ */

  it("a tabela tem RLS ENABLE e FORCE @spec:AC-4.1.1", async () => {
    const linhas = await prisma.$queryRaw<
      { relrowsecurity: boolean; relforcerowsecurity: boolean }[]
    >`SELECT relrowsecurity, relforcerowsecurity
        FROM pg_class WHERE relname = 'SignatureAttempt' AND relkind = 'r'`;

    /* ÂNCORA: tabela ausente devolveria lista vazia, e um `every` sobre lista
       vazia é VERDADEIRO — a asserção passaria por vácuo. */
    expect(linhas, "a tabela não existe? a migration não foi aplicada").toHaveLength(1);
    expect(linhas[0]!.relrowsecurity).toBe(true);
    /* FORCE é o que faz a policy valer também para o OWNER — as migrations
       rodam como owner, e sem ele a proteção some para quem mais alcança. */
    expect(linhas[0]!.relforcerowsecurity).toBe(true);
  });

  it("a policy tenant_isolation existe e cobre leitura E escrita @spec:AC-4.1.1", async () => {
    const policies = await prisma.$queryRaw<{ polname: string; polcmd: string }[]>`
      SELECT polname, polcmd::text FROM pg_policy
       WHERE polrelid = 'public."SignatureAttempt"'::regclass`;

    expect(policies.map((p) => p.polname)).toContain("tenant_isolation");
    /* `*` = ALL. Uma policy só de SELECT deixaria a ESCRITA cross-tenant
       aberta, que é o furo que o `WITH CHECK` fecha. */
    expect(policies.find((p) => p.polname === "tenant_isolation")?.polcmd).toBe("*");
  });

  it("`ProntuarioEntry.signingStartedAt` existe e é nulável @spec:AC-4.1.1", async () => {
    const colunas = await prisma.$queryRaw<{ is_nullable: string; data_type: string }[]>`
      SELECT is_nullable, data_type FROM information_schema.columns
       WHERE table_name = 'ProntuarioEntry' AND column_name = 'signingStartedAt'`;

    expect(colunas, "a coluna da trava da corrida não existe").toHaveLength(1);
    /* NOT NULL travaria todo prontuário existente como "assinando". */
    expect(colunas[0]!.is_nullable).toBe("YES");
  });

  /* ═══════════ AC-4.1.4 — o unique é do BANCO, não da disciplina ═══════ */

  it("reabrir o MESMO conteúdo N vezes deixa a contagem em 1, em TODO targetKind @spec:AC-4.1.4", async () => {
    for (const alvo of ALVOS) {
      await abrir(A, alvo);
      await abrir(A, alvo);
      await abrir(A, alvo);
      const n = await withTenant(A, (tx) =>
        tx.signatureAttempt.count({
          where: { tenantId: A, targetKind: alvo.kind, targetId: alvo.id, sourceSha256: SHA },
        }),
      );
      expect(n, `${alvo.kind}/${alvo.id} duplicou`).toBe(1);
    }
  });

  it("o BANCO recusa a segunda linha do mesmo (alvo × conteúdo) @spec:AC-4.1.4", async () => {
    /*
     * ☠️ A prova de que a garantia mora no BANCO e não no nosso `upsert`. Sem
     * este caso, trocar o índice único por um índice comum deixaria o teste
     * acima verde — o `upsert` continuaria encontrando a linha pelo `where`, e
     * a corrida entre duas requisições concorrentes voltaria em silêncio.
     */
    const criar = () =>
      withTenant(A, (tx) =>
        tx.signatureAttempt.create({
          data: {
            tenantId: A,
            userId: "medico",
            targetKind: "PRONTUARIO",
            targetId: "entry-1",
            sourceSha256: SHA,
            profile: "AD_RB",
            adapter: "mock",
          },
        }),
      );
    await expect(criar()).rejects.toMatchObject({ code: "P2002" });
  });

  it("conteúdo DIFERENTE é outra tentativa — e deve ser @spec:AC-4.1.4", async () => {
    const outro = "b".repeat(64);
    await abrir(A, ALVOS[0], outro);
    const n = await withTenant(A, (tx) =>
      tx.signatureAttempt.count({
        where: { tenantId: A, targetKind: "PRONTUARIO", targetId: "entry-1" },
      }),
    );
    /* Dois conteúdos, duas linhas. É outro documento sendo assinado. */
    expect(n).toBe(2);
    await withTenant(A, (tx) =>
      tx.signatureAttempt.deleteMany({ where: { tenantId: A, sourceSha256: outro } }),
    );
  });

  /* ═════════════════ AC-4.1.5 — a RLS isola, nas DUAS portas ═════════════ */

  it("ÂNCORA: sob o PRÓPRIO tenant, as tentativas APARECEM @spec:AC-4.1.5", async () => {
    /*
     * ☠️ Sem esta âncora, todo caso de ausência abaixo passaria por VÁCUO. Papel
     * errado numa tabela com RLS não dá 403 — dá zero, sem erro —, então "não
     * vazou" e "não olhei nada" são indistinguíveis. Este caso separa os dois.
     */
    const daClinicaA = await withTenant(A, (tx) =>
      tx.signatureAttempt.findMany({ where: { tenantId: A } }),
    );
    expect(daClinicaA.length).toBe(ALVOS.length);
  });

  it("porta 1 — client base SEM guc lê ZERO tentativas @spec:AC-4.1.5", async () => {
    const linhas = await prisma.signatureAttempt.findMany();
    expect(linhas).toHaveLength(0);
  });

  it("porta 2 — sob withTenant do tenant ERRADO, a tentativa alheia some @spec:AC-4.1.5", async () => {
    const deB = await withTenant(A, (tx) =>
      tx.signatureAttempt.findMany({ where: { targetId: "entry-de-B" } }),
    );
    expect(deB).toHaveLength(0);

    /* E o simétrico, para o caso não passar por o filtro estar errado. */
    const deA = await withTenant(B, (tx) =>
      tx.signatureAttempt.findMany({ where: { targetId: "entry-1" } }),
    );
    expect(deA).toHaveLength(0);
  });

  it("a ESCRITA cross-tenant também é barrada — o WITH CHECK @spec:AC-4.1.5", async () => {
    /*
     * ☠️ A metade que a policy só-de-SELECT deixaria aberta: gravar linha
     * carimbada com o tenant do OUTRO, de dentro do contexto do meu. Sem o
     * `WITH CHECK`, a inserção passa — e a auditoria de consumo do sprint 5
     * passaria a somar assinatura que não é da clínica.
     */
    const erro = await withTenant(A, (tx) =>
      tx.signatureAttempt.create({
        data: {
          tenantId: B,
          userId: "invasor",
          targetKind: "DOCUMENT",
          targetId: "doc-de-B",
          sourceSha256: "c".repeat(64),
          profile: "AD_RB",
          adapter: "mock",
        },
      }),
    ).then(
      () => null,
      (e: unknown) => e,
    );

    /*
     * ☠️ O SQLSTATE, e não a classe do erro do Prisma nem a frase.
     *
     * A primeira versão deste caso afirmava `PrismaClientKnownRequestError` e
     * REPROVOU sobre código correto: o Prisma embrulha a violação de RLS num
     * `PrismaClientUnknownRequestError`, porque ela não é um dos erros que ele
     * cataloga. Era a classe de erro dominante deste repositório — *asserção
     * sobre o objeto errado* — e o veredito falso teria sido "o WITH CHECK não
     * pega".
     *
     * `42501` é o SQLSTATE do Postgres para violação de policy: identificador
     * estável, não copy. Sem ele, uma rejeição por QUALQUER outro motivo (uma
     * coluna que sumiu, um unique) contaria como prova da policy.
     */
    expect(erro, "a escrita cross-tenant PASSOU").not.toBeNull();
    expect(String((erro as Error).message)).toContain("42501");

    /* E a linha não ficou lá — a recusa é do banco, não um erro cosmético. */
    const naB = await withTenant(B, (tx) =>
      tx.signatureAttempt.findMany({ where: { targetId: "doc-de-B" } }),
    );
    expect(naB).toHaveLength(0);
  });
});
