import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  apagarSessoesDeAssinaturaVelhas,
  sanitizarSessoesDeAssinatura,
} from "../src/sanitizar-sessoes-de-assinatura";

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
/** O COLEGA de clínica. A regressão A6-R1 vivia exatamente aqui. */
const OUTRO_MEDICO = randomUUID();
/**
 * ⚠️ MÉDICOS SEPARADOS PARA AS LINHAS `ATIVA`, e não é gosto de fixture.
 *
 * O índice parcial `signature_session_uma_ativa_por_medico` (migration
 * `20260826120000`, achado D1) proíbe DUAS sessões `ATIVA` do mesmo médico na
 * mesma clínica. A 1ª versão desta fixture semeava três — e o índice a
 * REPROVOU no instante em que entrou.
 *
 * ☠️ Isso não foi inconveniência: foi o índice ensinando a fixture. Ela estava
 * exercitando um estado que produção não pode ter, e um teste que semeia o
 * impossível prova coisa nenhuma sobre o possível.
 */
const MEDICO_DA_VENCIDA = randomUUID();
const MEDICO_DA_SEM_JANELA = randomUUID();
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
/** 🔴 A sessão EM VOO: o médico está no app do PSC AGORA. */
const PENDENTE_EM_VOO = randomUUID();
/** A mesma coisa, mas de OUTRO médico da mesma clínica. */
const EM_VOO_DE_OUTRO = randomUUID();
/** Sem janela nenhuma (achado A6-R3) — legado, guarda token e CPF. */
const SEM_JANELA = randomUUID();

async function semear(
  id: string,
  status: string,
  expiraEmMin: number | null,
  comSegredo: boolean,
  userId: string = USER,
) {
  await owner.$executeRaw`
    INSERT INTO "SignatureSession"
      ("id","tenantId","userId","provider","status","state","codeVerifier",
       "credential","expiresAt","createdAt","updatedAt")
    VALUES (${id}, ${T}, ${userId}, 'BIRDID', ${status},
            ${comSegredo ? "st-" + id.slice(0, 6) : null},
            ${comSegredo ? "vrf-" + id.slice(0, 6) : null},
            ${comSegredo ? JSON.stringify(CREDENCIAL) : null}::jsonb,
            ${expiraEmMin === null
              ? null
              : new Date(AGORA.getTime() + expiraEmMin * MIN)}, now(), now())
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
      await semear(ATIVA_VENCIDA, "ATIVA", -5, true, MEDICO_DA_VENCIDA);
      /* O fluxo abandonado: o médico clicou em conectar e nunca voltou. */
      await semear(PENDENTE_ABANDONADA, "PENDENTE", -30, true);
      /* Já saneada numa passada anterior: não deve entrar na contagem. */
      await semear(JA_LIMPA, "EXPIRADA", -100, false);
      /*
       * 🔴 AS LINHAS QUE A FIXTURE DA 1ª VERSÃO NÃO TINHA — e a ausência
       * delas deixou passar a regressão A6-R1.
       *
       * Eu havia semeado `PENDENTE` só com janela JÁ VENCIDA (-30 min): o
       * caso que confirmava a minha crença de que PENDENTE = abandonada.
       * `PENDENTE` com janela ABERTA é o médico autenticando no celular
       * NESTE instante, e o predicado `status != 'ATIVA'` a varria.
       */
      await semear(PENDENTE_EM_VOO, "PENDENTE", 14, true);
      await semear(EM_VOO_DE_OUTRO, "PENDENTE", 14, true, OUTRO_MEDICO);
      /* Sem janela: legado que guarda token e CPF (A6-R3). */
      await semear(SEM_JANELA, "ATIVA", null, true, MEDICO_DA_SEM_JANELA);
    });

    afterAll(async () => {
      await owner.$executeRaw`DELETE FROM "SignatureSession" WHERE "tenantId" = ${T}`;
      await owner.organization.deleteMany({ where: { id: T } });
      await owner.$disconnect();
    });

    it("🔴 NÃO toca a sessão EM VOO — nem a minha, nem a do colega", async () => {
      /*
       * ☠️ A REGRESSÃO A6-R1, a mais cara que este sprint produziu.
       *
       * Com o predicado antigo (`status != 'ATIVA'`), estas duas linhas eram
       * varridas: o `codeVerifier` sumia e o `state` FICAVA, então o callback
       * do médico ENCONTRAVA a sessão e morria em `verifier_ausente` — a
       * autorização dele queimada, com o sintoma parecendo defeito do PSC.
       *
       * Bastava uma clínica com dois médicos conectando na mesma manhã: o
       * primeiro a concluir derrubava o segundo.
       */
      await sanitizarSessoesDeAssinatura(owner, AGORA, { escopo: "clinica-inteira" });

      for (const id of [PENDENTE_EM_VOO, EM_VOO_DE_OUTRO]) {
        const linha = await ler(id);
        expect(linha.credential, id).not.toBeNull();
        expect(linha.codeVerifier, id).not.toBeNull();
        expect(linha.status, id).toBe("PENDENTE");
      }
    });

    it("🔴 apaga token e verifier de toda sessão que não serve mais", async () => {
      await sanitizarSessoesDeAssinatura(owner, AGORA, { escopo: "clinica-inteira" });

      for (const id of [EXPIRADA, ATIVA_VENCIDA, PENDENTE_ABANDONADA, SEM_JANELA]) {
        const linha = await ler(id);
        expect(linha.credential, id).toBeNull();
        expect(linha.codeVerifier, id).toBeNull();
      }
    });

    it("🔴 o escopo por médico impede varrer a sessão do colega", async () => {
      /*
       * A outra metade do A6-R1: `withTenant` isola a CLÍNICA, não a pessoa.
       * O callback passa `userId` justamente para não alcançar o colega.
       *
       * A asserção é sobre uma sessão VENCIDA do outro médico: ela É saneável
       * pelo predicado, e mesmo assim não pode ser tocada quando o escopo é
       * meu. Sem o filtro, seria.
       */
      const vencidaDoOutro = randomUUID();
      await semear(vencidaDoOutro, "EXPIRADA", -60, true, OUTRO_MEDICO);

      await sanitizarSessoesDeAssinatura(owner, AGORA, { escopo: "medico", userId: USER });
      expect((await ler(vencidaDoOutro)).credential).not.toBeNull();

      /* A contraprova: SEM `userId` ela é alcançada. Sem isto, "não tocou"
         passaria num código que não toca em nada. */
      expect(await sanitizarSessoesDeAssinatura(owner, AGORA, { escopo: "clinica-inteira" })).toBeGreaterThan(0);
      expect((await ler(vencidaDoOutro)).credential).toBeNull();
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

    it("🔴 EXPIRADA com janela no FUTURO é saneada (achado C6)", async () => {
      /*
       * ☠️ O DEFEITO DE FORMA da 2ª versão do predicado: ela virou lista
       * FECHADA de status, e este caso é ALCANÇÁVEL — o `signDocument` marca
       * `EXPIRADA` no 401 do PSC **sem tocar `expiresAt`**, então a linha
       * ficava morta por status e viva por relógio.
       *
       * Com o predicado por negação ("dá para usar?"), ela é alcançada.
       */
      const expiradaComJanelaFutura = randomUUID();
      await semear(expiradaComJanelaFutura, "EXPIRADA", 120, true);

      await sanitizarSessoesDeAssinatura(owner, AGORA, { escopo: "clinica-inteira" });
      const linha = await ler(expiradaComJanelaFutura);

      expect(linha.credential).toBeNull();
      expect(linha.codeVerifier).toBeNull();
    });

    it("🔴 status DESCONHECIDO com janela aberta também é saneado (achado C6)", async () => {
      /*
       * A outra metade: o gate mediu `'REVOGADA'` com janela aberta guardando
       * token e CPF **para sempre**, porque a lista fechada não a nomeava.
       *
       * ⚠️ O ponto não é a `REVOGADA` — é que a lista de status MUDA, e um
       * predicado que a enumera envelhece em silêncio. Este caso guarda a
       * FORMA do predicado, não um status específico.
       */
      const revogada = randomUUID();
      await semear(revogada, "REVOGADA", 600, true);

      await sanitizarSessoesDeAssinatura(owner, AGORA, { escopo: "clinica-inteira" });
      const linha = await ler(revogada);

      expect(linha.credential).toBeNull();
      expect(linha.codeVerifier).toBeNull();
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
      /* 8 do beforeAll + 1 do escopo + 2 dos casos do C6. */
      expect(Number(total[0]!.n)).toBe(11);
    });

    it("é idempotente: a segunda passada casa zero", async () => {
      /* É o que torna o número honesto — "saneei 3" significa que havia 3,
         não que rodou três vezes. */
      const n = await sanitizarSessoesDeAssinatura(owner, AGORA, { escopo: "clinica-inteira" });
      expect(n).toBe(0);
    });
  },
);

/* ── A purga de 12 meses (achado A20) ─────────────────────────────────── */

const T2 = randomUUID();
const owner2 = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });

/**
 * Semeia com `createdAt` controlado — é ele que a retenção usa como âncora.
 *
 * ☠️ E a âncora foi um achado: com `updatedAt`, o próprio saneamento ZERAVA o
 * relógio (o gate semeou 400 dias, saneou, e a linha ganhou 365 novos).
 */
async function semearVelha(
  id: string,
  diasDeIdade: number,
  comSegredo: boolean,
  /**
   * Há quantas HORAS a linha foi tocada pela última vez.
   *
   * ⚠️ Separado da idade de propósito (achado D2 do delta): a purga usa
   * `createdAt` para a IDADE e `updatedAt` para a JANELA DO ALARME. Semear os
   * dois juntos, como a 1ª versão desta fixture fazia, esconde a diferença —
   * e foi por isso que a janela nova reprovou dois casos que passavam.
   */
  horasDesdeOToque = 48,
) {
  const nascida = new Date(Date.now() - diasDeIdade * 24 * 60 * 60 * 1000);
  const tocada = new Date(Date.now() - horasDesdeOToque * 60 * 60 * 1000);
  await owner2.$executeRaw`
    INSERT INTO "SignatureSession"
      ("id","tenantId","userId","provider","status","state","codeVerifier",
       "credential","expiresAt","createdAt","updatedAt")
    VALUES (${id}, ${T2}, ${USER}, 'BIRDID', 'EXPIRADA', null,
            ${comSegredo ? "vrf-" + id.slice(0, 6) : null},
            ${comSegredo ? JSON.stringify(CREDENCIAL) : null}::jsonb,
            ${nascida}, ${nascida}, ${tocada})
  `;
}

const VELHA_LIMPA = randomUUID();
const NOVA_LIMPA = randomUUID();
const VELHA_COM_SEGREDO = randomUUID();

describe.skipIf(!process.env.RUN_DB_TESTS)(
  "purga de 12 meses das sessões já saneadas (achado A20)",
  () => {
    beforeAll(async () => {
      await owner2.organization.create({
        data: { id: T2, name: "Clínica Retenção", slug: `rt-${T2.slice(0, 8)}` },
      });
      await semearVelha(VELHA_LIMPA, 400, false);
      await semearVelha(NOVA_LIMPA, 100, false);
      /* 🔴 Velha o bastante, mas AINDA COM SEGREDO: não pode ser apagada. */
      await semearVelha(VELHA_COM_SEGREDO, 400, true);
    });

    afterAll(async () => {
      await owner2.$executeRaw`DELETE FROM "SignatureSession" WHERE "tenantId" = ${T2}`;
      await owner2.organization.deleteMany({ where: { id: T2 } });
      await owner2.$disconnect();
    });

    it("🔴 apaga a linha JÁ SANEADA e velha demais", async () => {
      /*
       * ☠️ Esta função é DESTRUTIVA e não tinha um caso sequer (achado A20).
       * Uma função que apaga sem trava é a que ninguém percebe errada até o
       * dado não estar mais lá para conferir.
       */
      const n = await apagarSessoesDeAssinaturaVelhas(owner2);
      expect(n).toBe(1);
      expect(await ler2(VELHA_LIMPA)).toBeUndefined();
    });

    it("🔴 NÃO apaga linha que ainda guarda segredo, por mais velha que seja", async () => {
      /*
       * A trava que impede a purga de esconder uma falha do saneamento: se o
       * saneamento não alcançou a linha, apagá-la faria o problema sumir junto
       * com a evidência. Ela fica, e a passada seguinte a saneia primeiro.
       */
      const linha = await ler2(VELHA_COM_SEGREDO);
      expect(linha).toBeDefined();
      expect(linha!.credential).not.toBeNull();
    });

    it("NÃO apaga a linha nova — a contraprova", async () => {
      /* Sem esta, "apaga a velha" passaria num código que apaga tudo. */
      expect(await ler2(NOVA_LIMPA)).toBeDefined();
    });

    it("🔴 a idade é do `createdAt` — sanear não pode zerar o relógio", async () => {
      /*
       * O achado da âncora, virado trava. Semeia uma linha VELHA e a "saneia"
       * (o que mexe no `updatedAt`); ela tem de continuar apagável.
       */
      const velhaSaneadaAgora = randomUUID();
      await semearVelha(velhaSaneadaAgora, 400, true);
      await sanitizarSessoesDeAssinatura(owner2, new Date(), {
        escopo: "clinica-inteira",
      });

      /*
       * 🔴 A JANELA DO ALARME A SEGURA — e este é o comportamento CERTO
       * (achado D2). O saneamento acabou de tocar a linha, então ela espera
       * uma passada antes de poder ser apagada. Sem a espera, "sobrou linha
       * com segredo" deixaria de significar "o saneamento falhou".
       */
      await apagarSessoesDeAssinaturaVelhas(owner2);
      expect(await ler2(velhaSaneadaAgora)).toBeDefined();

      /*
       * ...e na passada SEGUINTE ela sai, provando que a âncora da IDADE é o
       * `createdAt`: a linha tem 400 dias e o saneamento reescreveu o
       * `updatedAt`. Com a âncora antiga ela ganharia 365 dias novos.
       */
      const daquiASeteHoras = new Date(Date.now() + 7 * 60 * 60 * 1000);
      await apagarSessoesDeAssinaturaVelhas(owner2, daquiASeteHoras);
      expect(await ler2(velhaSaneadaAgora)).toBeUndefined();
    });
  },
);

async function ler2(id: string) {
  const [linha] = await owner2.$queryRaw<
    { credential: unknown }[]
  >`SELECT "credential" FROM "SignatureSession" WHERE "id" = ${id}`;
  return linha;
}
