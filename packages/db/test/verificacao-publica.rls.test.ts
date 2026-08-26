import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma, withTenant, withVerificationProtocol } from "../src/index";

/**
 * A POLICY QUE FAZ A ROTA PÚBLICA DE VERIFICAÇÃO EXISTIR — e que a impede de
 * virar um vazamento. Sprint 3 da `SPEC-ICP-CERTILLION`, feature 3.1.
 *
 * Carrega as tags AC-3.1.2 e AC-3.1.3.
 *
 * 🔴 B424 — CONFIRA POR ARQUIVO: a tag `AC-3.x.y` colide com a
 * `SPEC-ASSISTENTE-IA`, que também tem sprint 3.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ISTO PRECISA DO POSTGRES, e um dublê não serve
 *
 * O que está sob teste é uma POLICY — SQL que roda dentro do banco. Um dublê
 * dela é a minha crença sobre o que ela faz, escrita duas vezes: se eu entendi
 * errado, escrevo o dublê errado do mesmo jeito e o teste concorda com o
 * defeito. Foi exatamente assim que o predicado do saneamento do sprint 2 errou
 * duas vezes em direções opostas antes de alguém medir contra o Postgres.
 *
 * E há um detalhe que só o banco sabe: `current_setting(..., true)` devolve NULL
 * quando o guc não foi setado, e comparação com NULL avalia NULL — a linha
 * simplesmente não entra no WHERE. É lógica de três valores, não booleana.
 *
 * ⚠️ B425 ABERTA: os testes de `packages/db` NÃO rodam no CI. Esta trava existe
 * mas está fora da rede automática — quem a executa é o gate, à mão. Dono da
 * B425: `infra-developer`.
 *
 *   RUN_DB_TESTS=1 pnpm --filter @repo/db test
 */

const A = randomUUID();
const B = randomUUID();
const PROTO_A = "AAAA1111BBBB2222CCCC3333DD";
const PROTO_B = "ZZZZ9999YYYY8888XXXX7777WW";

let docAId = "";
let docBId = "";

async function criarDocumento(
  tenantId: string,
  protocolo: string | null,
): Promise<string> {
  const doc = await withTenant(tenantId, (tx) =>
    tx.document.create({
      data: {
        tenantId,
        patientId: `pac-${tenantId.slice(0, 8)}`,
        kind: "RECEITA",
        // ⚠️ O `title` guarda o nome COMPLETO do paciente — é ele que a rota
        // pública não pode devolver, e ele vive na MESMA linha que o protocolo
        // destranca. Ver D66.
        title: "Receita de Maria Aparecida da Silva",
        pdfKey: `documents/${tenantId}/x.pdf`,
        createdBy: `user-${tenantId.slice(0, 8)}`,
        verificationProtocol: protocolo,
        patientInitials: "M. S.",
      },
    }),
  );
  return doc.id;
}

describe.skipIf(!process.env.RUN_DB_TESTS)("RLS — verificação pública de documento", () => {
  beforeAll(async () => {
    await prisma.organization.createMany({
      data: [
        { id: A, name: "Clínica A", slug: `vp-a-${A.slice(0, 8)}` },
        { id: B, name: "Clínica B", slug: `vp-b-${B.slice(0, 8)}` },
      ],
    });
    docAId = await criarDocumento(A, PROTO_A);
    docBId = await criarDocumento(B, PROTO_B);
  });

  afterAll(async () => {
    await withTenant(A, (tx) => tx.document.deleteMany({}));
    await withTenant(B, (tx) => tx.document.deleteMany({}));
    await prisma.organization.deleteMany({ where: { id: { in: [A, B] } } });
    await prisma.$disconnect();
  });

  /* ── AC-3.1.3 — a RLS está de pé (backstop fail-closed) ───────────────── */

  it("client base SEM guc e SEM withTenant lê ZERO documentos @spec:AC-3.1.3", async () => {
    /*
     * ☠️ O caso que prova que não estamos passando por cima da RLS. Se esta
     * asserção começar a falhar, TODA a análise dos outros casos vira ruído: a
     * rota "funcionaria" porque a tabela está aberta, não porque a policy casou.
     */
    const rows = await prisma.document.findMany();
    expect(rows.length).toBe(0);
  });

  it("nem buscando pelo protocolo direto, sem o guc @spec:AC-3.1.3", async () => {
    const achado = await prisma.document.findFirst({
      where: { verificationProtocol: PROTO_A },
    });
    expect(achado).toBeNull();
  });

  it("nem pelo id do documento @spec:AC-3.1.3", async () => {
    expect(await prisma.document.findUnique({ where: { id: docAId } })).toBeNull();
  });

  /* ── AC-3.1.2 — o helper acha a linha certa, e só ela ─────────────────── */

  it("withVerificationProtocol acha a linha daquele protocolo @spec:AC-3.1.2", async () => {
    const achado = await withVerificationProtocol(PROTO_A, (tx) =>
      tx.document.findFirst({ where: { verificationProtocol: PROTO_A } }),
    );
    expect(achado?.id).toBe(docAId);
    expect(achado?.tenantId).toBe(A);
  });

  it("🔴 protocolo de OUTRO tenant não enxerga a linha do primeiro @spec:AC-3.1.2", async () => {
    /*
     * O guc de B destranca a linha de B — e SÓ ela. Sem `withTenant` em lugar
     * nenhum: quem isola aqui é o protocolo, não a clínica.
     */
    const doA = await withVerificationProtocol(PROTO_B, (tx) =>
      tx.document.findFirst({ where: { verificationProtocol: PROTO_A } }),
    );
    expect(doA).toBeNull();

    const doB = await withVerificationProtocol(PROTO_B, (tx) =>
      tx.document.findFirst({ where: { verificationProtocol: PROTO_B } }),
    );
    expect(doB?.id).toBe(docBId);
  });

  it("🔴 o guc destranca UMA linha, nunca a tabela @spec:AC-3.1.2", async () => {
    /*
     * ☠️ A sabotagem que este caso mata: uma policy escrita larga demais (por
     * exemplo `USING (true)` num rascunho, ou comparando com a coluna errada)
     * passaria em todos os casos acima — eles pedem a linha certa e a recebem.
     * O que denuncia a policy larga é pedir a tabela INTEIRA de dentro do
     * contexto do protocolo e receber mais de uma linha.
     */
    const todas = await withVerificationProtocol(PROTO_A, (tx) => tx.document.findMany());
    expect(todas.length).toBe(1);
    expect(todas[0]?.id).toBe(docAId);
  });

  it("protocolo inexistente devolve vazio, não erro @spec:AC-3.1.2", async () => {
    const achado = await withVerificationProtocol("NAOEXISTE0000000000000000A", (tx) =>
      tx.document.findFirst({ where: { verificationProtocol: "NAOEXISTE0000000000000000A" } }),
    );
    expect(achado).toBeNull();
  });

  it("🔴 protocolo VAZIO não destranca nada — o nullif da policy @spec:AC-3.1.2", async () => {
    /*
     * O desvio deliberado do molde. Sem `nullif(..., '')`, um guc vazio casaria
     * qualquer linha cujo protocolo fosse '' — e a trava tem de ficar na policy,
     * onde a decisão é tomada, não no chamador.
     */
    /*
     * ⚠️ ACHADO DO GATE `testar-sistema:discriminacao`: sem uma linha com
     * `verificationProtocol = ''` no banco, esta asserção passa COM e SEM o
     * `nullif` — não havia o que casar de qualquer jeito. O caso era decorativo.
     * A linha abaixo é o que lhe dá poder de reprovar.
     */
    const vazioId = await criarDocumento(A, "");
    try {
      const todas = await withVerificationProtocol("", (tx) => tx.document.findMany());
      expect(todas.length).toBe(0);
      expect(todas.some((d) => d.id === vazioId)).toBe(false);
    } finally {
      await withTenant(A, (tx) => tx.document.deleteMany({ where: { id: vazioId } }));
    }
  });

  /* ── D56 — documento sem protocolo é invisível à rota, e não é bug ────── */

  it("documento SEM protocolo (acervo anterior) nunca aparece na rota @spec:AC-3.1.2", async () => {
    /*
     * D56: sem backfill. `NULL = 'qualquer coisa'` avalia NULL em SQL, então a
     * linha não entra no WHERE nem por acidente — é o comportamento que a rota
     * traduz em 404, e isso é o esperado, não defeito.
     */
    const antigoId = await criarDocumento(A, null);
    const todas = await withVerificationProtocol(PROTO_A, (tx) => tx.document.findMany());
    expect(todas.some((d) => d.id === antigoId)).toBe(false);
    expect(todas.length).toBe(1);
  });

  /* ── A policy é FOR SELECT: a rota pública não escreve ────────────────── */

  it("🔴 o contexto do protocolo NÃO permite escrever @spec:AC-3.1.2", async () => {
    /*
     * `public_verification_lookup` é FOR SELECT. INSERT/UPDATE/DELETE seguem só
     * sob `tenant_isolation`, então um update de dentro do contexto anônimo casa
     * com política nenhuma e afeta ZERO linhas — sem erro, sem efeito.
     */
    const afetadas = await withVerificationProtocol(PROTO_A, (tx) =>
      tx.document.updateMany({
        where: { verificationProtocol: PROTO_A },
        data: { patientInitials: "X. X." },
      }),
    );
    expect(afetadas.count).toBe(0);

    const intacto = await withVerificationProtocol(PROTO_A, (tx) =>
      tx.document.findFirst({ where: { verificationProtocol: PROTO_A } }),
    );
    expect(intacto?.patientInitials).toBe("M. S.");
  });
});
