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
    /*
     * ☠️ O `where` NÃO É REDUNDANTE COM O `withTenant`, e a diferença é o
     * tamanho do estrago. O `withTenant` confia na RLS para limitar o alcance —
     * e a RLS **não se aplica** a papel com `BYPASSRLS`, que é o caso do
     * `neondb_owner` da `DIRECT_URL` deste projeto. Sob ele, `deleteMany({})`
     * sem `where` não apaga o tenant A: apaga a tabela `Document` INTEIRA.
     *
     * ⚠️ Achado do gate `testar-sistema:discriminacao` (3ª rodada) enquanto
     * escrevia a trava da M39 — que é justamente a que pede conexão NÃO-pooled,
     * ou seja, a que empurra quem for rodá-la para trocar a `DATABASE_URL` pela
     * `DIRECT_URL`. O caminho óbvio para rodar o teste era o caminho para
     * apagar a tabela.
     *
     * 🔴 Não é hipótese neste repositório: o banco JÁ FOI apagado em 06/08/2026
     * por uma URL apontada para o lugar errado. A defesa não pode ser "ninguém
     * roda assim" — tem de ser o `where`, que vale sob qualquer papel.
     */
    await withTenant(A, (tx) => tx.document.deleteMany({ where: { tenantId: A } }));
    await withTenant(B, (tx) => tx.document.deleteMany({ where: { tenantId: B } }));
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

  /* ── O guc é TRANSACTION-LOCAL, e isso é medido, não declarado (M39) ──── */

  it("🔴 o guc do protocolo morre com a transação — o `true` do set_config @spec:AC-3.1.2", async () => {
    /*
     * ═══════════════════════════════════════════════════════════════════════
     * ☠️ A MUTAÇÃO **M39** SOBREVIVEU A TRÊS RODADAS DO GATE
     * `testar-sistema:discriminacao` — e nas duas últimas ele nem precisou
     * rodá-la: bastou `git diff -- packages/db/` vir vazio para ela continuar
     * viva "por inspeção".
     *
     *     SELECT set_config('app.verification_protocol', $1, true)   ← hoje
     *     SELECT set_config('app.verification_protocol', $1, false)  ← a mutação
     *
     * O `true` é o que torna a variável TRANSACTION-LOCAL (equivalente a
     * `SET LOCAL`). Com `false` ela vira de SESSÃO — e, sob o pooler do Neon
     * (PgBouncer em modo transação), a conexão volta para o pool carregando o
     * protocolo do visitante anterior. A próxima request que reusar aquele
     * backend começa com a policy `public_verification_lookup` já destrancada
     * para um documento que não é dela.
     *
     * ⚠️ Nenhum caso deste arquivo aferia isso, e nem podia: todos entram e saem
     * pelo `withVerificationProtocol`, e DENTRO da transação o guc vale o
     * protocolo nos dois casos. A diferença só aparece OLHANDO DE FORA dela.
     *
     * ✅ A propriedade: **fora da transação, no MESMO backend, o guc não vale o
     * protocolo.**
     *
     * ⛔ O que este caso NÃO faz: um dublê da policy. O que está sob teste é o
     * comportamento do Postgres com um argumento booleano — escrever a minha
     * crença sobre ele duas vezes provaria a crença, não o banco.
     *
     * ───────────────────────────────────────────────────────────────────────
     * ⚠️ A ÂNCORA DO `pg_backend_pid()`, E POR QUE ELA É O CORAÇÃO DO CASO
     *
     * Sob o pooler, a sonda de fora pode cair num backend DIFERENTE — e aí ela
     * devolveria `''` mesmo com a mutação aplicada. Seria um VERDE FALSO, que é
     * o pior resultado possível para uma trava de vazamento.
     *
     * Por isso o pid dos dois lados é comparado ANTES da asserção que importa:
     * backend diferente = medição inválida = VERMELHO explícito, com a
     * instrução de como refazer. Esta trava erra para o lado de acusar demais,
     * nunca para o de aprovar sem ter medido.
     *
     * ⚠️ COMO RODAR COM DETERMINISMO — medido em 27/08/2026, e o caminho tem uma
     * armadilha: o papel `zyma_app` (o do runtime) apontando para o host DIRETO
     * do Neon (o mesmo `ep-…` da `DIRECT_URL`, sem o sufixo `-pooler`), com
     * `connection_limit=1`. Resultado: `pid` idêntico nas duas sondas, guc
     * `"SONDA…"` dentro e `""` fora.
     *
     * ⛔ NÃO troque `DATABASE_URL` pela `DIRECT_URL` inteira: ela usa
     * `neondb_owner`, e o `afterAll` deste arquivo faz
     * `withTenant(A, tx => tx.document.deleteMany({}))`. Sob um papel que passa
     * por cima da RLS, esse `deleteMany({})` sem `where` não apaga o tenant A —
     * apaga a tabela `Document` inteira. É a URL do host que muda, nunca o papel.
     *
     * ───────────────────────────────────────────────────────────────────────
     * ⚠️ O PROTOCOLO DA SONDA NÃO EXISTE NO BANCO, e isso é a rede de proteção:
     * se a mutação estiver aplicada e o guc de fato vazar para o pool, o que
     * vaza destranca ZERO linhas. O pior caso é uma variável obsoleta numa
     * conexão — não um documento de paciente exposto. A 1ª rodada do gate
     * contaminou o pooler do Neon por horas justamente por não ter tido esse
     * cuidado.
     *
     * ⚠️ E o valor é `''`, não `NULL`: o Postgres RESTAURA o valor anterior da
     * sessão ao fim da transação, e ele já tinha sido setado antes. Uma trava
     * escrita como `toBeNull()` daria vermelho falso — foi medido.
     *
     * 🔴 B425: `packages/db` NÃO roda no CI. Esta trava existe e está fora da
     * rede automática — quem a executa é o gate, à mão, com `RUN_DB_TESTS=1`.
     * ═══════════════════════════════════════════════════════════════════════
     */
    const SONDA = "SONDA00000000000000000000A";
    const LER = `SELECT pg_backend_pid() AS pid, current_setting('app.verification_protocol', true) AS guc`;
    type Leitura = { pid: number; guc: string | null };

    try {
      const dentro = await withVerificationProtocol(SONDA, (tx) =>
        tx.$queryRawUnsafe<Leitura[]>(LER),
      );
      /*
       * A âncora anti-vácuo: sem ela, um helper que parasse de setar o guc
       * (ou um `current_setting` com o nome errado) faria a asserção de fora
       * passar por ausência — verde por nada ter sido setado em lugar nenhum.
       */
      expect(
        dentro[0]?.guc,
        "o guc NÃO valia o protocolo nem dentro da transação — a sonda não mediu nada",
      ).toBe(SONDA);

      const fora = await prisma.$queryRawUnsafe<Leitura[]>(LER);
      expect(
        fora[0]?.pid,
        `o pooler trocou de backend entre as duas sondas (${dentro[0]?.pid} → ${fora[0]?.pid}): ` +
          `esta medição NÃO vale. Aponte DATABASE_URL para a DIRECT_URL e rode de novo.`,
      ).toBe(dentro[0]?.pid);

      expect(
        fora[0]?.guc,
        "o guc do protocolo SOBREVIVEU à transação — `set_config(..., false)` deixa a variável " +
          "na SESSÃO, e sob o pooler a conexão volta ao pool destrancada para o documento anterior",
      ).not.toBe(SONDA);
    } finally {
      /*
       * Melhor esforço de limpeza: se a mutação estiver aplicada, o guc ficou na
       * sessão e este `set_config` a zera. Sob o pooler pode cair noutro backend
       * — é por isso que a sonda usa um protocolo que não casa linha nenhuma.
       */
      await prisma.$executeRawUnsafe(
        `SELECT set_config('app.verification_protocol', '', false)`,
      );
    }
  });
});
