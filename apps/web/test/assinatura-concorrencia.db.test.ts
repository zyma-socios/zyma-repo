// @vitest-environment node
/**
 * A TRAVA DO ATO COBRADO E A PROVA DA COBRANÇA, CONTRA O POSTGRES DE VERDADE.
 *
 * Sprint 4 da `SPEC-ICP-CERTILLION`. Promovida das sondas do gate
 * `testar-sistema:falhas` de 29/08/2026 (achados **F2** e **F4**; o F2 é o
 * mesmo defeito que o gate `verificar-seguranca:full` numerou **S1**).
 *
 * 🔴 **B424 — CONFIRA POR ARQUIVO**: a tag `@spec:` não tem namespace. As deste
 * arquivo são todas da `SPEC-ICP-CERTILLION`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO EXISTE, SE JÁ HÁ `signature-idempotencia.test.ts`
 *
 * Aquele exercita a RETOMADA contra um repositório em memória que impõe a mesma
 * chave do banco — e prova a decisão da orquestração. O que ele **não pode**
 * provar é o que só existe no Postgres: que `UPDATE ... WHERE signingStartedAt
 * IS NULL OR <= limite` serializa duas execuções simultâneas. Dublê de
 * concorrência é a minha crença sobre o banco escrita duas vezes, e foi
 * exatamente essa crença que caiu aqui: o comentário do `@@unique` afirmava que
 * o unique barrava a segunda requisição, e a medição devolveu **1 linha e 2
 * assinaturas ICP-Brasil reais**.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ A PROPRIEDADE, E ELA NÃO É A FORMA DO CONSERTO
 *
 * Nenhum caso pergunta se existe uma coluna chamada `signingStartedAt`, se o
 * `where` tem um `OR` ou se a função se chama assim. A pergunta é sempre:
 *
 *   **quantas vezes o passo que COBRA foi chamado?**
 *
 * Um conserto por outro mecanismo — advisory lock, fila, transação serializável
 * — passa por este arquivo inteiro, e deve passar.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⛔ RUN_DB_TESTS=1 e papel `zyma_app` (B425 · B443)
 *
 *   RUN_DB_TESTS=1 pnpm --filter web test -- assinatura-concorrencia.db
 *
 * ⚠️ Sem `RUN_DB_TESTS` o arquivo inteiro é PULADO — e suíte verde com este
 * arquivo pulado não afirma nada sobre a corrida.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma, withTenant } from "@repo/db";
import {
  SignatureDocumentRejectedError,
  SignatureInFlightError,
  classificarFalhaDeAssinatura,
  type SignaturePort,
} from "@repo/core";
import { SIGNATURE_TIMEOUT_MS } from "@repo/core/adapters";
import {
  TRAVA_DO_ATO_COBRADO_MS,
  assinarComRetomada,
  repositorioDeTentativas,
  type AlvoDeAssinatura,
  type RepositorioDeTentativas,
} from "@/lib/signature-attempt";

const TENANT = randomUUID();
const MEDICO = "medico-s4-concorrencia";
const PDF = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);

interface Contagem {
  upload: number;
  assinar: number;
  baixar: number;
}

function portContado(opts: {
  aoAssinar?: (n: number) => Promise<void> | void;
  aoBaixar?: (n: number) => Promise<void> | void;
}): { port: SignaturePort; c: Contagem } {
  const c: Contagem = { upload: 0, assinar: 0, baixar: 0 };
  const port: SignaturePort = {
    createAuthLink: async () => ({ url: "" }),
    completeAuth: async () => ({ credential: {} as never }),
    uploadDocument: async () => {
      c.upload += 1;
      return { documentHash: `dh-${c.upload}` };
    },
    requestSignature: async () => {
      const n = (c.assinar += 1);
      await opts.aoAssinar?.(n);
      return { transactionId: `tx-${n}`, signedAt: new Date() };
    },
    downloadDocument: async () => {
      const n = (c.baixar += 1);
      await opts.aoBaixar?.(n);
      return { signedPdf: new Uint8Array([9, 9, 9]) };
    },
  };
  return { port, c };
}

function chamada(
  port: SignaturePort,
  alvo: AlvoDeAssinatura,
  repositorio: RepositorioDeTentativas = repositorioDeTentativas(TENANT),
) {
  return assinarComRetomada({
    port,
    repositorio,
    alvo,
    userId: MEDICO,
    pdf: PDF,
    credential: { accessToken: "tok" } as never,
    profile: "AD_RB",
    adapter: "mock",
  });
}

async function linha(alvo: AlvoDeAssinatura) {
  return withTenant(TENANT, (tx) =>
    tx.signatureAttempt.findFirst({
      where: { targetKind: alvo.kind, targetId: alvo.id },
      select: {
        id: true,
        status: true,
        transactionId: true,
        documentHash: true,
        errorCode: true,
        errorDetail: true,
        signingStartedAt: true,
      },
    }),
  );
}

async function contarLinhas(alvo: AlvoDeAssinatura) {
  return withTenant(TENANT, (tx) =>
    tx.signatureAttempt.count({
      where: { targetKind: alvo.kind, targetId: alvo.id },
    }),
  );
}

/**
 * Um repositório real com uma BARREIRA no `abrir`.
 *
 * ☠️ O instrumento é a metade que decide este arquivo. Sem barreira, duas
 * chamadas em `Promise.all` podem se resolver em série por acidente de
 * escalonamento — e o caso vira o sequencial, que JÁ passava antes do conserto.
 * Segurando todas no `abrir` até a última chegar, a disputa acontece
 * provadamente no ponto que interessa: com todas as linhas abertas e nenhuma
 * trava tomada.
 */
function repositorioComBarreira(quantos: number) {
  const real = repositorioDeTentativas(TENANT);
  let chegaram = 0;
  let liberar!: () => void;
  const todasChegaram = new Promise<void>((r) => {
    liberar = r;
  });
  const repo: RepositorioDeTentativas = {
    ...real,
    async abrir(input) {
      const l = await real.abrir(input);
      chegaram += 1;
      if (chegaram >= quantos) liberar();
      /* Teto para o caso degenerado de alguém não chegar: o teste reprova pela
         âncora abaixo, não pendura a suíte. */
      await Promise.race([todasChegaram, new Promise((r) => setTimeout(r, 5_000))]);
      return l;
    },
  };
  return { repo, quantosChegaram: () => chegaram };
}

describe.skipIf(!process.env.RUN_DB_TESTS)("a corrida da assinatura, contra o Postgres", () => {
  beforeAll(async () => {
    await prisma.organization.create({
      data: { id: TENANT, name: "S4Conc", slug: `s4conc-${TENANT.slice(0, 8)}` },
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

  /* ═════════ A retomada SEQUENCIAL não recobra — as 3 posições ═════════ */

  describe("a retomada sequencial", () => {
    it("ÂNCORA: o caminho feliz cobra EXATAMENTE 1 e grava o transactionId", async () => {
      const alvo: AlvoDeAssinatura = { kind: "DOCUMENT", id: `anc-${randomUUID()}` };
      const { port, c } = portContado({});
      await chamada(port, alvo);
      expect(c).toEqual({ upload: 1, assinar: 1, baixar: 1 });
      const l = await linha(alvo);
      expect(l?.status).toBe("BAIXADA");
      expect(l?.transactionId).toBe("tx-1");
      /* A trava foi LIBERADA no fim — senão a próxima assinatura legítima do
         mesmo artefato ficaria presa até o carimbo vencer. */
      expect(l?.signingStartedAt, "a trava ficou de pé depois do sucesso").toBeNull();
    });

    it("@spec:AC-4.1.3 falha ENTRE upload e assinatura: a retentativa NÃO re-sobe", async () => {
      const alvo: AlvoDeAssinatura = { kind: "DOCUMENT", id: `seq-b-${randomUUID()}` };
      let explodir = true;
      const { port, c } = portContado({
        aoAssinar: () => {
          if (explodir) {
            explodir = false;
            throw new Error("rede caiu antes de assinar");
          }
        },
      });
      await expect(chamada(port, alvo)).rejects.toThrow();
      expect(c.upload).toBe(1);
      const depoisDoErro = await linha(alvo);
      expect(depoisDoErro?.documentHash).toBe("dh-1");
      expect(depoisDoErro?.transactionId).toBeNull();
      /* A falha ANTES da cobrança libera a trava: retentar é legítimo e não
         pode esperar o carimbo vencer. */
      expect(depoisDoErro?.signingStartedAt).toBeNull();

      await chamada(port, alvo);
      expect(c.upload, "re-subiu o PDF").toBe(1);
      expect(await contarLinhas(alvo)).toBe(1);
    });

    it("@spec:AC-4.2.7 falha ENTRE assinatura e download: a retentativa NÃO re-assina", async () => {
      const alvo: AlvoDeAssinatura = { kind: "DOCUMENT", id: `seq-c-${randomUUID()}` };
      let explodir = true;
      const { port, c } = portContado({
        aoBaixar: () => {
          if (explodir) {
            explodir = false;
            throw new Error("S3 fora do ar");
          }
        },
      });
      await expect(chamada(port, alvo)).rejects.toThrow();
      expect(c.assinar).toBe(1);
      const l1 = await linha(alvo);
      expect(l1?.transactionId, "o transactionId não foi persistido").toBe("tx-1");
      /* Crédito gasto não vira tentativa perdida (`manterAssinada`). */
      expect(l1?.status).toBe("ASSINADA");

      await chamada(port, alvo);
      expect(c.assinar, "🔴 RECOBROU").toBe(1);
      expect(c.baixar).toBe(2);
      expect(await contarLinhas(alvo)).toBe(1);
    });

    it("@spec:AC-4.1.2 processo MORTO depois do transactionId gravado: a retomada só baixa", async () => {
      const alvo: AlvoDeAssinatura = { kind: "DOCUMENT", id: `seq-d-${randomUUID()}` };
      const { port, c } = portContado({
        /* A queda BRUTA (deploy, lambda derrubada): o processo some depois de o
           transactionId ter sido gravado, sem catch e sem finally. */
        aoBaixar: () => {
          throw new Error("processo morto");
        },
      });
      await expect(chamada(port, alvo)).rejects.toThrow();
      expect((await linha(alvo))?.transactionId).toBe("tx-1");

      const { port: port2, c: c2 } = portContado({});
      await chamada(port2, alvo);
      expect(c2.assinar, "🔴 RECOBROU depois da queda").toBe(0);
      expect(c2.upload, "re-subiu depois da queda").toBe(0);
      expect(c2.baixar).toBe(1);
      expect(c.assinar).toBe(1);
    });
  });

  /* ═════════════ F2 — CONCORRÊNCIA no mesmo alvo ═════════════ */

  describe("execuções concorrentes pelo MESMO alvo (F2 / S1)", () => {
    it("ÂNCORA: em SÉRIE, o mesmo alvo cobra 1× (a retomada pelo transactionId)", async () => {
      const alvo: AlvoDeAssinatura = { kind: "DOCUMENT", id: `par-anc-${randomUUID()}` };
      const { port, c } = portContado({});
      await chamada(port, alvo);
      await chamada(port, alvo);
      expect(c.assinar, "em série já recobra?").toBe(1);
      expect(await contarLinhas(alvo)).toBe(1);
    });

    /*
     * ⚠️ O DOMÍNIO É A GRADE, NÃO UMA CÉLULA. `targetKind` × quantidade de
     * execuções simultâneas. Uma fixture só (2 abas num DOCUMENT) prova o
     * ponto; a propriedade é sobre todo alvo assinável e todo número de
     * concorrentes — e foi um domínio em CRUZ que produziu a B442.
     */
    const GRADE: { kind: "DOCUMENT" | "PRONTUARIO"; simultaneas: number }[] = [
      { kind: "DOCUMENT", simultaneas: 2 },
      { kind: "DOCUMENT", simultaneas: 3 },
      { kind: "PRONTUARIO", simultaneas: 2 },
      { kind: "PRONTUARIO", simultaneas: 3 },
    ];

    for (const caso of GRADE) {
      it(`@spec:AC-4.2.7 ${caso.simultaneas} execuções simultâneas num ${caso.kind} cobram UMA vez`, async () => {
        const alvo: AlvoDeAssinatura = {
          kind: caso.kind,
          id: `par-${caso.simultaneas}-${randomUUID()}`,
        };
        const { port, c } = portContado({});
        const { repo, quantosChegaram } = repositorioComBarreira(caso.simultaneas);

        const r = await Promise.allSettled(
          Array.from({ length: caso.simultaneas }, () => chamada(port, alvo, repo)),
        );

        /* ÂNCORA ANTI-VÁCUO: sem ela, um caso em que só UMA execução chegou a
           rodar passaria "provando" que não houve corrida — quando na verdade
           não houve concorrência nenhuma. */
        expect(quantosChegaram(), "as execuções não chegaram a disputar").toBe(
          caso.simultaneas,
        );

        const ok = r.filter((x) => x.status === "fulfilled");
        const recusadas = r.filter((x) => x.status === "rejected");

        expect(await contarLinhas(alvo), "o unique deixou nascer duas linhas").toBe(1);
        expect(c.assinar, "🔴 MAIS DE UMA COBRANÇA no mesmo alvo").toBe(1);
        expect(ok, "nenhuma execução concluiu").toHaveLength(1);
        expect(recusadas).toHaveLength(caso.simultaneas - 1);

        for (const recusada of recusadas) {
          const erro = (recusada as PromiseRejectedResult).reason;
          expect(erro, "a recusa não é a da trava").toBeInstanceOf(SignatureInFlightError);
          /* 🔴 O RAIO é a metade que o lote consome: recusar o item não pode
             derrubar os OUTROS artefatos da consulta. */
          expect(
            classificarFalhaDeAssinatura(erro),
            "a recusa abortaria o lote inteiro",
          ).toBe("item_recusado");
        }
      });
    }

    it("@spec:AC-4.2.7 a recusa NÃO carimba erro na linha de quem está assinando", async () => {
      /* Se a trava fosse tomada dentro do `try`, a execução recusada gravaria
         `errorCode`/`errorDetail` na linha que a vencedora está usando — e o
         resumo do lote leria falha sobre uma assinatura que deu certo. */
      const alvo: AlvoDeAssinatura = { kind: "DOCUMENT", id: `par-erro-${randomUUID()}` };
      const { port } = portContado({});
      const { repo } = repositorioComBarreira(2);
      await Promise.allSettled([chamada(port, alvo, repo), chamada(port, alvo, repo)]);
      const l = await linha(alvo);
      expect(l?.status).toBe("BAIXADA");
      expect(l?.errorCode, "a recusa sujou a linha da vencedora").toBeNull();
    });

    it("@spec:AC-4.2.4 carimbo de trava ABANDONADO não prende o artefato para sempre", async () => {
      const alvo: AlvoDeAssinatura = { kind: "DOCUMENT", id: `par-velho-${randomUUID()}` };
      const { port, c } = portContado({
        aoAssinar: () => {
          throw new Error("processo morto no meio da assinatura");
        },
      });
      await expect(chamada(port, alvo)).rejects.toThrow();
      /* Simula o processo que morreu SEM liberar: envelhece o carimbo além do
         teto. ⚠️ RELATIVO a `Date.now()`, nunca um instante de parede absoluto
         — fixture com data fixa comparada contra o relógio é bomba-relógio, e
         este sprint já pagou por uma. */
      const abandonado = new Date(Date.now() - TRAVA_DO_ATO_COBRADO_MS - 60_000);
      await withTenant(TENANT, (tx) =>
        tx.signatureAttempt.updateMany({
          where: { targetKind: alvo.kind, targetId: alvo.id },
          data: { signingStartedAt: abandonado },
        }),
      );

      const { port: p2, c: c2 } = portContado({});
      await chamada(p2, alvo);
      expect(c2.assinar, "🔴 o artefato ficaria inassinável para sempre").toBe(1);
      expect(c.assinar).toBe(1);
    });

    it("@spec:AC-4.2.4 o teto da trava é MAIOR que o deadline do nosso lado", () => {
      /*
       * ⛔ A relação, e não o número. Se o carimbo vencesse antes de o nosso
       * lado desistir, outra aba roubaria a trava com a assinatura AINDA EM
       * VOO — que é a F2 de volta, com atraso. Nenhum dos dois números foi
       * medido (D78), mas a ordem entre eles é obrigatória.
       */
      expect(TRAVA_DO_ATO_COBRADO_MS).toBeGreaterThan(SIGNATURE_TIMEOUT_MS);
    });
  });

  /* ═════════ F4 — a escrita do transactionId falha ═════════ */

  describe("a prova da cobrança quando a confirmação não grava (F4)", () => {
    it("@spec:AC-4.2.7 falha em `registrarAssinatura`: a prova é gravada assim mesmo e a retentativa NÃO recobra", async () => {
      const alvo: AlvoDeAssinatura = { kind: "DOCUMENT", id: `f4-${randomUUID()}` };
      const real = repositorioDeTentativas(TENANT);
      const gerados: string[] = [];
      const repo: RepositorioDeTentativas = {
        ...real,
        async registrarAssinatura(_id, dados) {
          gerados.push(dados.transactionId);
          throw new Error("banco fora do ar ao gravar o transactionId");
        },
      };
      const { port, c } = portContado({});
      await expect(chamada(port, alvo, repo)).rejects.toThrow();

      /* ÂNCORA: o provedor COBROU. Sem isto o caso passaria por vácuo se o
         fluxo nem chegasse ao passo pago. */
      expect(c.assinar, "não chegou a cobrar: o caso não mediu nada").toBe(1);
      expect(gerados, "a escrita canônica nem foi tentada").toEqual(["tx-1"]);

      const l = await linha(alvo);
      expect(l?.transactionId, "🔴 a prova da cobrança evaporou").toBe("tx-1");
      expect(l?.status, "transactionId sem ASSINADA é linha que se contradiz").toBe(
        "ASSINADA",
      );
      /* ⚠️ O evento mais caro do sistema não pode se chamar
         `erro_desconhecido` como qualquer outro: sem código próprio não há
         como reconciliar contra a fatura. */
      expect(l?.errorCode).toBe("signature.confirmacao_nao_gravada");

      const { port: p2, c: c2 } = portContado({});
      await chamada(p2, alvo);
      expect(c2.assinar, "🔴 a retentativa RECOBROU").toBe(0);
      expect(c2.baixar).toBe(1);
    });

    it("@spec:AC-4.2.7 banco INTEIRO fora do ar depois de cobrar: a retentativa continua sem recobrar", async () => {
      /*
       * ⚠️ O caso acima cobre a falha de UMA escrita. Este cobre o pior caso —
       * NENHUMA escrita funciona depois da cobrança —, porque é onde a
       * afirmação "a prova é gravada assim mesmo" deixa de valer e a
       * propriedade precisa de outro fiador.
       *
       * O fiador é este: sem banco, a retentativa não consegue nem ABRIR a
       * linha, então ela não chega ao passo cobrado. É residual declarada, não
       * garantia — e é o que está escrito no `catch` de `assinarComRetomada`.
       */
      const alvo: AlvoDeAssinatura = { kind: "DOCUMENT", id: `f4-total-${randomUUID()}` };
      const real = repositorioDeTentativas(TENANT);
      const morto = async () => {
        throw new Error("banco fora do ar");
      };
      const repoQueMorre: RepositorioDeTentativas = {
        ...real,
        registrarAssinatura: morto,
        registrarErro: morto,
        registrarDownload: morto,
        liberarTravaDaCobranca: morto,
      };
      const { port, c } = portContado({});
      await expect(chamada(port, alvo, repoQueMorre)).rejects.toMatchObject({
        /* ⛔ A frase que sobe é da classe CONFERIR, nunca "tente de novo":
           repetir aqui pode CRIAR uma segunda assinatura. */
        code: "signature.prova_perdida",
      });
      expect(c.assinar).toBe(1);

      const repoTodoMorto: RepositorioDeTentativas = {
        ...real,
        abrir: morto as never,
      };
      const { port: p2, c: c2 } = portContado({});
      await expect(chamada(p2, alvo, repoTodoMorto)).rejects.toThrow();
      expect(c2.assinar, "🔴 recobrou com o banco fora do ar").toBe(0);
    });
  });

  /* ═════════ AC-4.1.6 — errorDetail sobre TODO o domínio ═════════ */

  describe("errorDetail nunca vaza, em nenhuma classe de erro", () => {
    const PHI = "Maria Silva, 42 anos, HIV+, CPF 123.456.789-00";

    const CLASSES: { nome: string; erro: unknown }[] = [
      { nome: "DomainError do domínio", erro: new SignatureDocumentRejectedError(PHI) },
      { nome: "Error cru com PHI na message", erro: new Error(`Certillion 500: ${PHI}`) },
      {
        nome: "Error com PHI no cause",
        erro: new Error("Provedor HTTP 500.", { cause: new Error(PHI) }),
      },
      { nome: "string lançada", erro: PHI },
      { nome: "objeto com corpo do provedor", erro: { body: PHI, status: 500 } },
    ];

    for (const classe of CLASSES) {
      it(`@spec:AC-4.1.6 ${classe.nome}: o JSON gravado não contém PHI`, async () => {
        const alvo: AlvoDeAssinatura = { kind: "DOCUMENT", id: `envelope-${randomUUID()}` };
        const { port } = portContado({
          aoAssinar: () => {
            throw classe.erro;
          },
        });
        await expect(chamada(port, alvo)).rejects.toBeDefined();
        const l = await linha(alvo);
        const bruto = JSON.stringify(l?.errorDetail ?? null);
        /* ÂNCORA ANTI-VÁCUO: sem ela, um errorDetail NULO passaria por vácuo em
           todas as cinco classes, "provando" que nada vaza porque nada foi
           gravado. */
        expect(l, "a linha não existe: o caso não mediu nada").not.toBeNull();
        expect(l?.errorCode, "errorCode vazio: nada foi gravado").toBeTruthy();
        expect(bruto).not.toContain("Maria Silva");
        expect(bruto).not.toContain("123.456.789-00");
        expect(bruto).not.toContain("HIV");
        expect(Object.keys(JSON.parse(bruto) ?? {}).sort()).toEqual([
          "code",
          "detail",
          "http",
          "name",
        ]);
      });
    }
  });
});
