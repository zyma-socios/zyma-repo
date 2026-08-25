import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sanitizarSessoesDeAssinatura } from "../src/sanitizar-sessoes-de-assinatura";

/**
 * O SANEAMENTO DAS SESSÕES DE CERTIFICADO, contra o banco de verdade.
 *
 * Sprint 2 da `SPEC-ICP-CERTILLION`, achado **A6** do gate
 * `verificar-seguranca:full`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ISTO PRECISA DO POSTGRES, e não de um dublê
 *
 * O que se prova aqui é um `where` — e um `where` imitado num dublê é a
 * fixture escrita a partir da minha própria crença sobre o que ele faz. Ela
 * concorda com o defeito por construção: se eu entendi o predicado errado,
 * escrevo o dublê errado do mesmo jeito e o teste passa sobre os dois.
 *
 * O teste de fiação (que o callback CHAMA isto, com o `tx` do `withTenant`)
 * mora em `apps/web/test/assinatura-callback-pkce.test.ts`. Aqui é o predicado.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 AS DUAS METADES DO PREDICADO, e trocar qualquer uma é caro
 *
 * - **Sem "já encerrada"**: apaga a credencial de uma sessão VIVA. O médico é
 *   desconectado no meio de um plantão, sem ter feito nada — e a mensagem que
 *   ele vê ("conecte o certificado novamente") não explica por quê. É o mesmo
 *   modo de falha que a migration do sprint 1 se deu ao trabalho de evitar ao
 *   EXPIRAR só as linhas com o formato antigo.
 * - **Sem "ainda tem o que apagar"**: o `count` devolvido passa a medir
 *   quantas linhas estão encerradas, não quantos segredos foram removidos — e
 *   o número que o cron loga vira ruído que nunca chega a zero.
 *
 * ⚠️ Roda pelo OWNER, não pelo `zyma_app`. `SignatureSession` tem RLS; sob o
 * papel do app, sem `withTenant`, o `updateMany` casaria com política nenhuma
 * e devolveria **zero linhas com sucesso**.
 *
 *   RUN_DB_TESTS=1 pnpm --filter @repo/db test
 */

const T = randomUUID();
const USER = randomUUID();
const AGORA = new Date();
const MIN = 60_000;

const owner = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });

/** A credencial de verdade: é isto que não pode sobrar no banco. */
const CREDENCIAL = {
  accessToken: "tok-do-psc",
  expiresAt: AGORA.toISOString(),
  subjectName: "Dra. Fulana",
  cpf: "000.000.000-00",
};

const VIVA = randomUUID();
const EXPIRADA = randomUUID();
const ATIVA_VENCIDA = randomUUID();
const PENDENTE_ABANDONADA = randomUUID();
const JA_LIMPA = randomUUID();

async function semear(
  id: string,
  status: string,
  expiraEmMin: number,
  comSegredo: boolean,
) {
  await owner.$executeRaw`
    INSERT INTO "SignatureSession"
      ("id","tenantId","userId","provider","status","state","codeVerifier",
       "credential","expiresAt","createdAt","updatedAt")
    VALUES (${id}, ${T}, ${USER}, 'BIRDID', ${status},
            ${comSegredo ? "st-" + id.slice(0, 6) : null},
            ${comSegredo ? "vrf-" + id.slice(0, 6) : null},
            ${comSegredo ? JSON.stringify(CREDENCIAL) : null}::jsonb,
            ${new Date(AGORA.getTime() + expiraEmMin * MIN)}, now(), now())
  `;
}

async function ler(id: string) {
  const [linha] = await owner.$queryRaw<
    { codeVerifier: string | null; credential: unknown; status: string }[]
  >`SELECT "codeVerifier","credential","status" FROM "SignatureSession" WHERE "id" = ${id}`;
  return linha!;
}

describe.skipIf(!process.env.RUN_DB_TESTS)(
  "saneamento de SignatureSession (Sprint 2, achado A6)",
  () => {
    beforeAll(async () => {
      await owner.organization.create({
        data: { id: T, name: "Clínica Saneamento", slug: `sn-${T.slice(0, 8)}` },
      });
      /* ATIVA e com janela no futuro: é o médico assinando AGORA. */
      await semear(VIVA, "ATIVA", 60, true);
      /* Encerrada pelo callback ao expirar o state. */
      await semear(EXPIRADA, "EXPIRADA", -10, true);
      /* ATIVA que o relógio venceu — o `getSignatureState` já não a considera
         conectada, então o token dela não serve para nada. */
      await semear(ATIVA_VENCIDA, "ATIVA", -5, true);
      /* O fluxo abandonado: o médico clicou em conectar e nunca voltou. */
      await semear(PENDENTE_ABANDONADA, "PENDENTE", -30, true);
      /* Já saneada numa passada anterior: não deve entrar na contagem. */
      await semear(JA_LIMPA, "EXPIRADA", -100, false);
    });

    afterAll(async () => {
      await owner.$executeRaw`DELETE FROM "SignatureSession" WHERE "tenantId" = ${T}`;
      await owner.organization.deleteMany({ where: { id: T } });
      await owner.$disconnect();
    });

    it("🔴 apaga token e verifier de toda sessão que não serve mais", async () => {
      const n = await sanitizarSessoesDeAssinatura(owner, AGORA);

      /* TRÊS, e não quatro: a `JA_LIMPA` não tinha o que apagar. */
      expect(n).toBe(3);

      for (const id of [EXPIRADA, ATIVA_VENCIDA, PENDENTE_ABANDONADA]) {
        const linha = await ler(id);
        expect(linha.credential, id).toBeNull();
        expect(linha.codeVerifier, id).toBeNull();
      }
    });

    it("🔴 NÃO toca a sessão viva — o médico não é desconectado do plantão", async () => {
      /*
       * A metade que a asserção de cima não pega: apagar TUDO passaria nela.
       * Este caso roda depois e a linha VIVA continua intacta.
       */
      const linha = await ler(VIVA);
      expect(linha.credential).not.toBeNull();
      expect(linha.codeVerifier).not.toBeNull();
      expect(linha.status).toBe("ATIVA");
    });

    it("a linha FICA — saneia, não apaga", async () => {
      /*
       * A escolha deliberada: a linha responde "por que o certificado
       * desconectou no dia 12?", que é pergunta legítima de auditoria. É a
       * mesma decisão da migration do sprint 1, que EXPIRA em vez de deletar.
       */
      const total = await owner.$queryRaw<
        { n: bigint }[]
      >`SELECT count(*) AS n FROM "SignatureSession" WHERE "tenantId" = ${T}`;
      expect(Number(total[0]!.n)).toBe(5);
    });

    it("é idempotente: a segunda passada casa zero", async () => {
      /* É o que torna o número honesto — "saneei 3" significa que havia 3,
         não que rodou três vezes. */
      const n = await sanitizarSessoesDeAssinatura(owner, AGORA);
      expect(n).toBe(0);
    });
  },
);
