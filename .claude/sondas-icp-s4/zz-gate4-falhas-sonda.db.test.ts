// @vitest-environment node
/**
 * SONDA DO GATE `testar-sistema:falhas` — sprint 4 da SPEC-ICP-CERTILLION.
 *
 * ⛔ Arquivo de MEDIÇÃO, não trava permanente. Removido ao fim do gate.
 *
 * Mede contra o Postgres de DEV, sob o papel `zyma_app` (B443), com o
 * `repositorioDeTentativas` REAL — nada de dublê de banco: o que está sob
 * medição é justamente a afirmação do schema de que *"duas requisições
 * concorrentes pelo mesmo alvo colidem no unique e a segunda retoma"*.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma, withTenant } from "@repo/db";
import type { SignaturePort } from "@repo/core";
import { SignatureDocumentRejectedError } from "@repo/core";
import {
  assinarComRetomada,
  repositorioDeTentativas,
  sha256Hex,
  type AlvoDeAssinatura,
} from "@/lib/signature-attempt";

const TENANT = randomUUID();
const MEDICO = "medico-gate4";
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

function chamada(port: SignaturePort, alvo: AlvoDeAssinatura) {
  return assinarComRetomada({
    port,
    repositorio: repositorioDeTentativas(TENANT),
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

describe.skipIf(!process.env.RUN_DB_TESTS)("sonda de falhas do sprint 4", () => {
  beforeAll(async () => {
    await prisma.organization.create({
      data: { id: TENANT, name: "Gate4", slug: `gate4-${TENANT.slice(0, 8)}` },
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

  /* ═════════════ S1 — a retomada SEQUENCIAL não recobra ═════════════ */

  describe("S1 · a retomada nunca recobra (sequencial)", () => {
    it("ÂNCORA: o caminho feliz cobra EXATAMENTE 1 e grava o transactionId", async () => {
      const alvo: AlvoDeAssinatura = { kind: "DOCUMENT", id: `s1-ancora-${randomUUID()}` };
      const { port, c } = portContado({});
      await chamada(port, alvo);
      expect(c).toEqual({ upload: 1, assinar: 1, baixar: 1 });
      const l = await linha(alvo);
      expect(l?.status).toBe("BAIXADA");
      expect(l?.transactionId).toBe("tx-1");
    });

    it("falha ENTRE upload e assinatura: a retentativa NÃO re-sobe e cobra 1×", async () => {
      const alvo: AlvoDeAssinatura = { kind: "DOCUMENT", id: `s1-b-${randomUUID()}` };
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
      expect(c.assinar).toBe(1);
      const depoisDoErro = await linha(alvo);
      expect(depoisDoErro?.documentHash).toBe("dh-1");
      expect(depoisDoErro?.transactionId).toBeNull();

      await chamada(port, alvo);
      /* 🔴 O upload NÃO se repete (o documentHash da linha foi reaproveitado) e
         a assinatura sai 2× no TOTAL — mas a primeira nunca chegou a cobrar,
         porque explodiu DENTRO do requestSignature. */
      expect(c.upload, "re-subiu o PDF").toBe(1);
      expect(await contarLinhas(alvo)).toBe(1);
    });

    it("🔴 falha ENTRE assinatura e download: a retentativa NÃO re-assina", async () => {
      const alvo: AlvoDeAssinatura = { kind: "DOCUMENT", id: `s1-c-${randomUUID()}` };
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

    it("🔴 processo MORTO depois do transactionId gravado: a retomada só baixa", async () => {
      const alvo: AlvoDeAssinatura = { kind: "DOCUMENT", id: `s1-d-${randomUUID()}` };
      const { port, c } = portContado({
        /* Simula a queda BRUTA (deploy, lambda derrubada): o processo some
           depois de o transactionId ter sido gravado, sem catch, sem finally. */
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

  /* ═════════════ S2 — CONCORRÊNCIA no mesmo alvo ═════════════ */

  describe("S2 · duas requisições concorrentes pelo MESMO alvo", () => {
    it("ÂNCORA: em SÉRIE, o mesmo alvo cobra 1× (o unique retoma)", async () => {
      const alvo: AlvoDeAssinatura = { kind: "DOCUMENT", id: `s2-ancora-${randomUUID()}` };
      const { port, c } = portContado({});
      await chamada(port, alvo);
      await chamada(port, alvo);
      expect(c.assinar, "em série já recobra?").toBe(1);
      expect(await contarLinhas(alvo)).toBe(1);
    });

    it("🔴 EM PARALELO (duas abas), quantas vezes o passo COBRADO é chamado?", async () => {
      const alvo: AlvoDeAssinatura = { kind: "DOCUMENT", id: `s2-par-${randomUUID()}` };
      /* A barreira segura a PRIMEIRA que chegar ao passo de assinar até a
         segunda também chegar — é o que "duas abas ao mesmo tempo" significa,
         e sem ela o teste viraria o caso sequencial por acidente de escalonamento. */
      let liberar!: () => void;
      const ambasChegaram = new Promise<void>((r) => {
        liberar = r;
      });
      let chegaram = 0;
      const { port, c } = portContado({
        aoAssinar: async () => {
          chegaram += 1;
          if (chegaram >= 2) liberar();
          await Promise.race([
            ambasChegaram,
            new Promise((r) => setTimeout(r, 3_000)),
          ]);
        },
      });

      const r = await Promise.allSettled([chamada(port, alvo), chamada(port, alvo)]);
      const oks = r.filter((x) => x.status === "fulfilled").length;

      const l = await linha(alvo);
      const n = await contarLinhas(alvo);

      console.log(
        `[S2-PARALELO] linhas=${n} · upload=${c.upload} · ASSINAR=${c.assinar} ` +
          `· baixar=${c.baixar} · resolvidas=${oks} · transactionId=${l?.transactionId}`,
      );

      /* A asserção é a AFIRMAÇÃO DO SCHEMA: "a segunda lê a linha existente e
         retoma". Se ela vale, o passo cobrado sai 1×. */
      expect(n, "o unique deixou nascer duas linhas").toBe(1);
      expect(c.assinar, "🔴 DUAS COBRANÇAS no mesmo alvo").toBe(1);
    });
  });

  /* ═════════════ S3 — o transactionId que o banco não aceitou ═════════════ */

  describe("S3 · a escrita do transactionId falha", () => {
    it("🔴 se `registrarAssinatura` falhar, o transactionId sobrevive em algum lugar?", async () => {
      const alvo: AlvoDeAssinatura = { kind: "DOCUMENT", id: `s3-${randomUUID()}` };
      const real = repositorioDeTentativas(TENANT);
      const capturado: string[] = [];
      const repo = {
        ...real,
        registrarAssinatura: async (id: string, dados: { transactionId: string }) => {
          capturado.push(dados.transactionId);
          throw new Error("banco fora do ar ao gravar o transactionId");
        },
      };
      const { port, c } = portContado({});
      await expect(
        assinarComRetomada({
          port,
          repositorio: repo,
          alvo,
          userId: MEDICO,
          pdf: PDF,
          credential: { accessToken: "tok" } as never,
          profile: "AD_RB",
          adapter: "mock",
        }),
      ).rejects.toThrow();

      expect(c.assinar, "cobrou").toBe(1);
      const l = await linha(alvo);
      console.log(
        `[S3] cobrou=${c.assinar} · transactionId_na_linha=${l?.transactionId} ` +
          `· status=${l?.status} · errorCode=${l?.errorCode} ` +
          `· errorDetail=${JSON.stringify(l?.errorDetail)} · gerado=${capturado.join(",")}`,
      );

      /* A retentativa: ela sabe que já foi cobrada? */
      const { port: p2, c: c2 } = portContado({});
      await chamada(p2, alvo);
      console.log(`[S3-RETRY] assinar=${c2.assinar} (0 = retomou · 1 = RECOBROU)`);
      expect(c2.assinar, "🔴 a retentativa RECOBROU").toBe(0);
    });
  });

  /* ═════ S5 — o resumo diz "assinado" sobre PDF que não foi guardado ═════ */

  describe("S5 · a gravação no S3 falha DEPOIS do download", () => {
    it("🔴 a linha fica `BAIXADA` — e o resumo conta BAIXADA como ASSINADO", async () => {
      const alvo: AlvoDeAssinatura = { kind: "DOCUMENT", id: `s5-${randomUUID()}` };
      const { port, c } = portContado({});

      /* A orquestração termina com SUCESSO e devolve o PDF assinado... */
      const r = await chamada(port, alvo);
      expect(c).toEqual({ upload: 1, assinar: 1, baixar: 1 });
      expect(r.signedPdf.byteLength).toBeGreaterThan(0);

      /* ...e é o CHAMADOR (signature.ts:653) que grava no storage, DEPOIS.
         Aqui esse passo falha — S3 fora do ar, credencial expirada, disco. */
      const gravar = async () => {
        throw new Error("S3 recusou o putObject");
      };
      await expect(gravar()).rejects.toThrow();

      const l = await linha(alvo);
      console.log(
        `[S5] status_da_linha=${l?.status} · o resumo conta BAIXADA como assinado ` +
          `(signature.ts:563) · Document.signatureStatus iria para ERRO (signature.ts:736)`,
      );
      /* A propriedade cobrada pelo AC-4.3.3: o número tem de ser VERDADE no
         instante em que é escrito. `BAIXADA` significa "assinado E guardado"
         — o docblock de `lerResumoDoLote` diz isso com todas as letras. */
      expect(
        l?.status,
        "🔴 a linha diz BAIXADA (= assinado e guardado) e o PDF não foi guardado",
      ).not.toBe("BAIXADA");
    });
  });

  /* ═════════════ S4 — errorDetail sobre TODO o domínio ═════════════ */

  describe("S4 · errorDetail nunca vaza, em nenhuma classe de erro", () => {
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
      it(`${classe.nome}: o JSON gravado não contém PHI`, async () => {
        const alvo: AlvoDeAssinatura = { kind: "DOCUMENT", id: `s4-${randomUUID()}` };
        const { port } = portContado({
          aoAssinar: () => {
            throw classe.erro;
          },
        });
        await expect(chamada(port, alvo)).rejects.toBeDefined();
        const l = await linha(alvo);
        const bruto = JSON.stringify(l?.errorDetail ?? null);
        /* ÂNCORA ANTI-VÁCUO: sem ela, um errorDetail NULO passaria por vácuo
           em todas as cinco classes, "provando" que nada vaza porque nada foi
           gravado. */
        expect(l, "a linha não existe: a sonda não mediu nada").not.toBeNull();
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
