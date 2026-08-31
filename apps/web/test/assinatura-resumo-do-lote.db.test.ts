// @vitest-environment node
/**
 * O SERVIDOR CONTA CERTO — `lerResumoDoLote` contra o Postgres de verdade.
 *
 * Sprint 4 da `SPEC-ICP-CERTILLION`, feature 4.3. Carrega o `AC-4.3.14`.
 *
 * 🔴 **B424 — CONFIRA POR ARQUIVO**: a tag `@spec` (com o número do criterion)
 * não tem namespace e colide com outras SPECs. As deste arquivo são todas da
 * `SPEC-ICP-CERTILLION`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO EXISTE: A FUNÇÃO ERA VÁCUO
 *
 * O gate `testar-sistema:discriminacao` de 29/08/2026 mediu: `lerResumoDoLote`
 * é **dublado nos três arquivos que o citam** (`assinatura-lote.test.tsx`,
 * `assinatura-botao-individual.test.tsx`, `rotulo-de-artefato.test.tsx`) e
 * **executado por nenhum**. A prova foi uma âncora: um `throw` no corpo da
 * função deixou os **2122 casos da suíte idênticos à pristina**. Cinco mutações
 * semânticas sobreviveram por isso (M42–M46) — inclusive contar tentativa
 * FALHADA como assinada e contar o que a COLEGA assinou no mesmo minuto.
 *
 * ⚠️ E o `AC-4.3.3` não estava errado: ele cobra que o painel EXIBA o que o
 * servidor mandou, e isso a suíte prova bem. A frase única é que misturava duas
 * propriedades, e a segunda — *o servidor CONTA certo* — não tinha trava
 * nenhuma. A SPEC foi separada em 29/08/2026, e este arquivo é a metade nova.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⛔ POR QUE PRECISA DO BANCO, e um dublê não serve
 *
 * O que se quer provar é o `where`, o `orderBy` e a projeção — três coisas que
 * rodam DENTRO do Postgres. Um dublê delas é a minha crença sobre elas escrita
 * duas vezes: se eu entendi errado o `orderBy: { createdAt: "desc" }`, escrevo
 * o dublê errado do mesmo jeito e o teste concorda com o defeito. Foi
 * exatamente essa a origem do vácuo.
 *
 * ⚠️ E o RLS: papel errado numa tabela com RLS **não dá 403, dá ZERO sem erro**.
 * Um caso de "não deve contar" passaria por lista vazia, afirmando que o dado
 * da colega não vazou quando na verdade não se olhou dado nenhum. Por isso toda
 * asserção de ausência aqui tem, ao lado, uma **âncora que EXIGE conteúdo**.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⛔ RUN_DB_TESTS=1 e papel `zyma_app` (B425 · B443)
 *
 *   RUN_DB_TESTS=1 pnpm --filter web test -- assinatura-resumo-do-lote.db
 *
 * ⚠️ Sem `RUN_DB_TESTS` o arquivo inteiro é PULADO — e suíte verde com este
 * arquivo pulado não afirma nada sobre a contagem.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma, withTenant } from "@repo/db";

const TENANT = randomUUID();
const MEDICO = `medico-${randomUUID()}`;
/** A COLEGA — mesma clínica, outra franquia (D58). */
const COLEGA = `colega-${randomUUID()}`;

/** Os alvos do lote. `i % 3` faz os três tipos de documento aparecerem. */
const ALVOS = [
  { kind: "PRONTUARIO" as const, id: `entry-${randomUUID()}` },
  { kind: "DOCUMENT" as const, id: `receita-${randomUUID()}` },
  { kind: "DOCUMENT" as const, id: `atestado-${randomUUID()}` },
  { kind: "DOCUMENT" as const, id: `exame-${randomUUID()}` },
];

/**
 * Grava uma tentativa com o status pedido.
 *
 * ⚠️ `sourceSha256` distinto por linha: o unique é
 * `(tenant, kind, id, sourceSha256)`, e é ele que permite DUAS tentativas sobre
 * o mesmo alvo — que é o cenário do "conteúdo corrigido abre linha nova".
 */
async function gravarTentativa(opts: {
  alvo: { kind: "PRONTUARIO" | "DOCUMENT"; id: string };
  userId: string;
  status: string;
  createdAt: Date;
  sha?: string;
}) {
  return withTenant(TENANT, (tx) =>
    tx.signatureAttempt.create({
      data: {
        tenantId: TENANT,
        userId: opts.userId,
        targetKind: opts.alvo.kind,
        targetId: opts.alvo.id,
        sourceSha256: opts.sha ?? randomUUID().replace(/-/g, "").padEnd(64, "0"),
        profile: "AD_RB",
        adapter: "mock",
        status: opts.status,
        createdAt: opts.createdAt,
      },
    }),
  );
}

/**
 * Carrega a action com o contexto de UM médico.
 *
 * ⛔ O único ponto substituído é `requireAppContext` — a sessão, que não existe
 * num runner. `@repo/db` é o REAL: é ele que este arquivo veio medir.
 */
async function acaoComoUsuario(userId: string) {
  vi.resetModules();
  vi.doMock("@/lib/app-context", () => ({
    requireAppContext: async () => ({
      tenantId: TENANT,
      userId,
      memberRole: "MEDICO",
      userName: "Dra. Ana",
      clinicName: "Clínica Zyma",
    }),
  }));
  vi.doMock("next/cache", () => ({ revalidatePath: () => {} }));
  const { lerResumoDoLote } = await import("@/lib/actions/signature");
  return lerResumoDoLote;
}

/** O resumo, já desembrulhado — reprova alto se a action recusou. */
async function resumo(
  userId: string,
  alvos: { kind: string; id: string }[] = ALVOS,
): Promise<{ assinados: number; falharam: number; naoTentados: number }> {
  const lerResumoDoLote = await acaoComoUsuario(userId);
  const r = await lerResumoDoLote({ alvos });
  if (!r.ok) throw new Error(`a action recusou: ${r.error}`);
  return r.data!;
}

const AGORA = () => new Date();
const ANTES = (ms: number) => new Date(Date.now() - ms);

describe.skipIf(!process.env.RUN_DB_TESTS)(
  "lerResumoDoLote conta o que o SignatureAttempt registrou",
  () => {
    beforeAll(async () => {
      await prisma.organization.create({
        data: { id: TENANT, name: "S4Resumo", slug: `s4res-${TENANT.slice(0, 8)}` },
      });
    });

    afterAll(async () => {
      /* ⛔ SEMPRE com `where` — `deleteMany({})` sob papel com BYPASSRLS já
         apagou este banco em 06/08 (B443). */
      await withTenant(TENANT, (tx) =>
        tx.signatureAttempt.deleteMany({ where: { tenantId: TENANT } }),
      );
      await prisma.organization.deleteMany({ where: { id: TENANT } });
    });

    beforeEach(async () => {
      await withTenant(TENANT, (tx) =>
        tx.signatureAttempt.deleteMany({ where: { tenantId: TENANT } }),
      );
    });

    /* ═════════════ Os três baldes, sobre TODO o domínio ═════════════ */

    it("ÂNCORA: sem linha nenhuma, os 4 alvos contam como NÃO TENTADOS @spec:AC-4.3.14", async () => {
      /*
       * ☠️ A âncora que separa "contou certo" de "não leu nada". Um `where` que
       * parasse de casar devolveria lista vazia, e todo caso de "não conta"
       * ficaria verde por vácuo — a armadilha do RLS, que devolve ZERO em vez
       * de erro.
       */
      expect(await resumo(MEDICO)).toEqual({
        assinados: 0,
        falharam: 0,
        naoTentados: 4,
      });
    });

    it("🔴 só `BAIXADA` conta como assinado — `ASSINADA` é cobrado e NÃO guardado @spec:AC-4.3.14", async () => {
      /*
       * ☠️ O DOMÍNIO É O CONJUNTO DOS STATUS, não um par escolhido por mim.
       * `ASSINADA` é o mais perigoso: a assinatura saiu e foi cobrada, mas o
       * download falhou — para o médico o artefato NÃO está assinado no sistema.
       * Contá-lo como assinado faz ele entregar a receita que não existe.
       */
      await gravarTentativa({ alvo: ALVOS[0]!, userId: MEDICO, status: "BAIXADA", createdAt: AGORA() });
      await gravarTentativa({ alvo: ALVOS[1]!, userId: MEDICO, status: "ASSINADA", createdAt: AGORA() });
      await gravarTentativa({ alvo: ALVOS[2]!, userId: MEDICO, status: "ERRO", createdAt: AGORA() });
      await gravarTentativa({ alvo: ALVOS[3]!, userId: MEDICO, status: "INICIADA", createdAt: AGORA() });

      expect(await resumo(MEDICO)).toEqual({
        assinados: 1,
        falharam: 3,
        naoTentados: 0,
      });
    });

    it("🔴 alvo SEM linha é `não tentado`, nunca falha — o lote que abortou no meio @spec:AC-4.3.14", async () => {
      /*
       * ⚠️ Misturar os dois faria o resumo acusar erro em documento que ninguém
       * tocou, e o médico retentaria o que nunca foi tentado — o que CRIA
       * cobrança. É o caso alternativo da 4.3, e ele é o mais comum.
       */
      await gravarTentativa({ alvo: ALVOS[0]!, userId: MEDICO, status: "BAIXADA", createdAt: AGORA() });
      await gravarTentativa({ alvo: ALVOS[1]!, userId: MEDICO, status: "ERRO", createdAt: AGORA() });

      expect(await resumo(MEDICO)).toEqual({
        assinados: 1,
        falharam: 1,
        naoTentados: 2,
      });
    });

    it("🔴 TODOS assinados: a frase '4 de 4' tem de ser verdadeira @spec:AC-4.3.14", async () => {
      /* A ponta oposta do domínio. Sem ela, um contador que devolvesse sempre
         `assinados: 0` passaria em três dos quatro casos acima. */
      for (const alvo of ALVOS) {
        await gravarTentativa({ alvo, userId: MEDICO, status: "BAIXADA", createdAt: AGORA() });
      }
      expect(await resumo(MEDICO)).toEqual({
        assinados: 4,
        falharam: 0,
        naoTentados: 0,
      });
    });

    /* ═════════════ A tentativa MAIS RECENTE por alvo ═════════════ */

    /*
     * ═══════════════════════════════════════════════════════════════════════
     * ☠️ OS DOIS SENTIDOS SÃO CASOS SEPARADOS, E ISSO NÃO É ESTILO
     *
     * A primeira versão deste bloco punha os dois num caso só: um alvo que
     * falhou-e-depois-deu-certo E outro que deu-certo-e-depois-falhou. Medido:
     * a mutação que faz o resumo refletir a tentativa mais VELHA (M46)
     * **SOBREVIVIA** — as duas metades trocam de balde ao mesmo tempo e o
     * agregado `{assinados: 1, falharam: 1}` fica IDÊNTICO.
     *
     * É a armadilha do domínio em CRUZ com outra roupa: duas variações somadas
     * num agregado podem se cancelar, e a asserção então não observa nenhuma
     * das duas. Um alvo por caso, e cada um discorda sozinho.
     */

    it("🔴 falhou e depois deu certo: vale a MAIS RECENTE @spec:AC-4.3.14", async () => {
      /* Conteúdo corrigido abre linha NOVA; a antiga fala de um PDF que não
         existe mais. Refletir a velha faria o médico reassinar o que já está
         assinado — e repetir CRIA cobrança. */
      const alvo = ALVOS[0]!;
      await gravarTentativa({ alvo, userId: MEDICO, status: "ERRO", createdAt: ANTES(60_000) });
      await gravarTentativa({ alvo, userId: MEDICO, status: "BAIXADA", createdAt: AGORA() });

      expect(await resumo(MEDICO, [alvo])).toEqual({
        assinados: 1,
        falharam: 0,
        naoTentados: 0,
      });
    });

    it("🔴 deu certo e depois falhou: vale a MAIS RECENTE também aqui @spec:AC-4.3.14", async () => {
      /* O sentido oposto — o médico corrigiu o texto e a reassinatura falhou.
         Refletir a velha anunciaria "assinado" sobre um PDF que não existe. */
      const alvo = ALVOS[0]!;
      await gravarTentativa({ alvo, userId: MEDICO, status: "BAIXADA", createdAt: ANTES(60_000) });
      await gravarTentativa({ alvo, userId: MEDICO, status: "ERRO", createdAt: AGORA() });

      expect(await resumo(MEDICO, [alvo])).toEqual({
        assinados: 0,
        falharam: 1,
        naoTentados: 0,
      });
    });

    /* ═════════════ A franquia é do MÉDICO (D58) ═════════════ */

    it("ÂNCORA: o que a COLEGA assinou EXISTE na mesma clínica @spec:AC-4.3.14", async () => {
      /*
       * ☠️ A âncora que EXIGE conteúdo, e sem ela o caso abaixo é vácuo: se o
       * `where` do tenant deixasse de casar, a colega "não apareceria" porque
       * NADA apareceria, e a asserção de isolamento passaria sobre uma leitura
       * vazia. Aqui a mesma linha é lida pelo dono dela e CONTA.
       */
      await gravarTentativa({ alvo: ALVOS[0]!, userId: COLEGA, status: "BAIXADA", createdAt: AGORA() });
      expect((await resumo(COLEGA)).assinados, "a linha da colega não existe").toBe(1);
    });

    it("🔴 o resumo do médico NÃO conta o que a colega assinou no mesmo minuto @spec:AC-4.3.14", async () => {
      /*
       * 🔴 A D58: a franquia é do MÉDICO, e o certificado é dele. Contar a
       * assinatura da colega faria o médico ler "assinado" sobre um artefato que
       * ele não assinou — e deixar de assinar o que precisava.
       *
       * ⚠️ Mesma clínica de propósito: o RLS não separa isto, quem separa é o
       * `userId` no `where`. Um caso com duas CLÍNICAS provaria o RLS e deixaria
       * esta linha descoberta.
       */
      await gravarTentativa({ alvo: ALVOS[0]!, userId: COLEGA, status: "BAIXADA", createdAt: AGORA() });
      await gravarTentativa({ alvo: ALVOS[1]!, userId: MEDICO, status: "BAIXADA", createdAt: AGORA() });

      expect(await resumo(MEDICO)).toEqual({
        assinados: 1,
        falharam: 0,
        naoTentados: 3,
      });
    });

    /* ═════════════ O lote inteiro, não o primeiro item ═════════════ */

    it("🔴 conta TODOS os alvos pedidos, não uma amostra @spec:AC-4.3.14", async () => {
      /*
       * ⚠️ Um `take` no `findMany` (ou um laço que parasse no primeiro achado)
       * faria 3 dos 4 alvos virarem "não tentado" — o médico leria "1 de 4" sobre
       * um lote que assinou tudo, e assinaria de novo. Repetir CRIA cobrança.
       */
      for (const alvo of ALVOS) {
        await gravarTentativa({ alvo, userId: MEDICO, status: "BAIXADA", createdAt: AGORA() });
      }
      /* E a soma dos três baldes é o tamanho do lote, sempre. */
      const r = await resumo(MEDICO);
      expect(r.assinados + r.falharam + r.naoTentados, "a soma não fecha o lote").toBe(
        ALVOS.length,
      );
      expect(r.assinados).toBe(4);
    });
  },
);
