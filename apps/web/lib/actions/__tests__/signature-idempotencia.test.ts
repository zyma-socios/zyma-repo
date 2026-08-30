// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CERTILLION_STATUS,
  CertillionSignatureAdapter,
} from "@repo/core/adapters";
import type { SignaturePort } from "@repo/core";
import type { SignatureCredential } from "@repo/contracts";

/*
 * `@repo/db` é substituído porque este arquivo NÃO testa o repositório do
 * Prisma — testa a RETOMADA. O repositório de verdade tem trava própria, contra
 * o Postgres, em `packages/db/test/signature-attempt.rls.test.ts`: unique,
 * policy e colunas. Dublê de policy é a minha crença sobre ela escrita duas
 * vezes, e é por isso que os dois arquivos existem em vez de um.
 */
vi.mock("@repo/db", () => ({
  withTenant: async () => {
    throw new Error("este arquivo não fala com o banco");
  },
}));

const {
  CHAVES_DO_ENVELOPE_DE_ERRO,
  assinarComRetomada,
  envelopeDoErro,
  sha256Hex,
} = await import("@/lib/signature-attempt");
type Repositorio = Awaited<
  ReturnType<typeof import("@/lib/signature-attempt").repositorioDeTentativas>
>;

/**
 * A IDEMPOTÊNCIA DA ASSINATURA — feature 4.1 da `SPEC-ICP-CERTILLION`.
 *
 * Carrega AC-4.1.2, AC-4.1.3, AC-4.1.4 e AC-4.1.6.
 *
 * 🔴 **B424 — CONFIRA POR ARQUIVO**: a tag `@spec` (com o número do criterion) não tem namespace.
 * As deste arquivo são todas da `SPEC-ICP-CERTILLION`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A PROPRIEDADE, E ELA NÃO É A FORMA DO CONSERTO
 *
 * Nenhum caso aqui pergunta se existe um `if`, se a função se chama assim ou se
 * a linha tal foi escrita. A pergunta é sempre a mesma, e ela é sobre DINHEIRO:
 *
 *   **quantas vezes o passo que COBRA foi chamado?**
 *
 * Por isso toda asserção é sobre a CONTAGEM DE CHAMADAS AO PORT — o dublê é o
 * instrumento, o número é a prova — e nunca sobre o valor de retorno da nossa
 * função. Um conserto que devolvesse o PDF certo chamando `requestSignature`
 * duas vezes passaria por qualquer asserção de retorno e custaria uma
 * assinatura ICP-Brasil real por documento: na Certillion não existe sandbox
 * (R2 do kit), o PDF assinado não se reescreve (invariante 6), não se apaga
 * (invariante 4) e não tem backfill (D56).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O QUE O DUBLÊ DO REPOSITÓRIO PROVA — E O QUE ELE NÃO PROVA
 *
 * Ele implementa a MESMA chave que o banco impõe
 * (`tenant × targetKind × targetId × sourceSha256`), então a contagem de linhas
 * daqui é a mesma pergunta que a de lá. **O que ele não prova** é que o banco
 * impõe a chave — isso é o `signature-attempt.rls.test.ts`, e sem ele este
 * arquivo seria dublê confirmando a forma que eu escrevi (regra permanente).
 */

const CREDENCIAL = { accessToken: "tok", psc: "BIRDID" } as unknown as SignatureCredential;
const PDF = new Uint8Array([37, 80, 68, 70, 1, 2, 3]);
const PDF_ASSINADO = new Uint8Array([37, 80, 68, 70, 9, 9, 9, 9]);

/* ═══════════════════ O REPOSITÓRIO EM MEMÓRIA ═══════════════════ */

interface Linha {
  id: string;
  chave: string;
  documentHash: string | null;
  transactionId: string | null;
  status: string;
  bytesSent: number | null;
  bytesReceived: number | null;
  errorCode: string | null;
  errorDetail: unknown;
  /** A trava do ato cobrado — o MESMO predicado que o `UPDATE` do banco usa. */
  signingStartedAt: Date | null;
  updatedAt: Date;
}

function repositorioEmMemoria(tenantId: string) {
  const linhas = new Map<string, Linha>();
  let seq = 0;

  const repo: Repositorio = {
    async abrir({ alvo, sourceSha256 }) {
      /* A MESMA chave do unique do banco. Trocar isto por um id de linha
         próprio faria a bancada inteira medir outra coisa. */
      const chave = `${tenantId}|${alvo.kind}|${alvo.id}|${sourceSha256}`;
      const existente = linhas.get(chave);
      if (existente) return { ...existente };
      const nova: Linha = {
        id: `att_${++seq}`,
        chave,
        documentHash: null,
        transactionId: null,
        status: "INICIADA",
        bytesSent: null,
        bytesReceived: null,
        errorCode: null,
        errorDetail: null,
        signingStartedAt: null,
        /* ⚠️ RELATIVO ao relógio do caso, nunca um instante de parede absoluto:
           fixture com data fixa comparada contra `Date.now()` é bomba-relógio,
           e este sprint já pagou por uma (5 casos vermelhos meia hora depois de
           escrita). Aqui o valor só precisa ser "antes de agora". */
        updatedAt: new Date(Date.now() - 60_000),
      };
      linhas.set(chave, nova);
      return { ...nova };
    },

    /* A MESMA pergunta que o `findFirst` do banco faz: existe linha DESTE alvo
       com `transactionId` gravado? E o dublê honra o ESCOPO da união — um que
       ignorasse `estes-bytes` devolveria a linha de outro conteúdo, que é
       exatamente o `transactionId` adivinhado que a B474 proíbe na trilha. */
    async assinaturaPagaPendente(alvo, busca) {
      const prefixo = `${tenantId}|${alvo.kind}|${alvo.id}|`;
      const alvoExato =
        busca.escopo === "estes-bytes" ? `${prefixo}${busca.sourceSha256}` : null;
      for (const l of linhas.values()) {
        if (!l.chave.startsWith(prefixo)) continue;
        if (l.transactionId === null) continue;
        if (alvoExato !== null && l.chave !== alvoExato) continue;
        return {
          id: l.id,
          transactionId: l.transactionId,
          sourceSha256: l.chave.slice(prefixo.length),
          status: l.status,
        };
      }
      return null;
    },
    /**
     * A TRAVA DO ATO COBRADO, com o MESMO predicado do banco.
     *
     * ⚠️ O que este dublê prova é a DECISÃO da orquestração (tomar antes de
     * cobrar, recusar quando não tomou, liberar só o próprio carimbo). O que
     * ele NÃO prova é a atomicidade sob concorrência real — isso é
     * `test/assinatura-concorrencia.db.test.ts`, contra o Postgres, e sem ele
     * este arquivo seria dublê confirmando a forma que eu escrevi.
     */
    async tomarTravaDaCobranca(id, { agora, limite }) {
      const l = achar(id);
      const livre = l.signingStartedAt === null || l.signingStartedAt <= limite;
      if (!livre) return null;
      l.signingStartedAt = agora;
      return agora;
    },
    async liberarTravaDaCobranca(id, { carimbo }) {
      const l = achar(id);
      /* CONDICIONAL AO DONO: carimbo alheio não é tocado. */
      if (l.signingStartedAt?.getTime() === carimbo.getTime()) l.signingStartedAt = null;
    },
    async registrarUpload(id, dados) {
      const l = achar(id);
      l.documentHash = dados.documentHash;
      l.bytesSent = dados.bytesSent;
      l.updatedAt = new Date();
    },
    async registrarAssinatura(id, dados) {
      const l = achar(id);
      l.transactionId = dados.transactionId;
      l.status = "ASSINADA";
      l.errorCode = null;
      l.updatedAt = new Date();
    },
    async registrarDownload(id, dados) {
      const l = achar(id);
      l.status = "BAIXADA";
      l.bytesReceived = dados.bytesReceived;
      l.updatedAt = new Date();
    },
    async registrarErro(id, dados) {
      const l = achar(id);
      l.errorCode = dados.errorCode;
      l.errorDetail = dados.errorDetail;
      /* A SEGUNDA tentativa de persistir a prova da cobrança (F4). */
      if (dados.transactionId) {
        l.transactionId = dados.transactionId;
        l.status = "ASSINADA";
      } else if (!dados.manterAssinada) {
        l.status = "ERRO";
      }
      l.updatedAt = new Date();
    },
    async esquecerUpload(id) {
      achar(id).documentHash = null;
    },
  };

  function achar(id: string): Linha {
    for (const l of linhas.values()) if (l.id === id) return l;
    throw new Error(`linha ${id} não existe — o dublê perdeu o alvo`);
  }

  return {
    repo,
    linhas,
    contarPara: (kind: string, targetId: string) =>
      [...linhas.values()].filter((l) => l.chave.startsWith(`${tenantId}|${kind}|${targetId}|`))
        .length,
    unica: () => {
      const todas = [...linhas.values()];
      expect(todas, "o dublê não guardou linha nenhuma").toHaveLength(1);
      return todas[0]!;
    },
  };
}

/* ═══════════════════════ O PORT DUBLÊ ═══════════════════════ */

interface PortDuble {
  port: SignaturePort;
  /** A contagem POR PASSO. `assinar` é o único que custa dinheiro. */
  chamadas: { subir: number; assinar: number; baixar: number };
}

function portDuble(
  opts: { aoAssinar?: () => void; aoBaixar?: () => void } = {},
): PortDuble {
  const chamadas = { subir: 0, assinar: 0, baixar: 0 };
  const port = {
    createAuthLink: async () => ({ url: "" }),
    completeAuth: async () => ({ credential: CREDENCIAL }),
    async uploadDocument() {
      chamadas.subir += 1;
      return { documentHash: `dh_${chamadas.subir}` };
    },
    async requestSignature() {
      chamadas.assinar += 1;
      opts.aoAssinar?.();
      return { transactionId: `tx_${chamadas.assinar}`, signedAt: new Date() };
    },
    async downloadDocument() {
      chamadas.baixar += 1;
      opts.aoBaixar?.();
      return { signedPdf: PDF_ASSINADO };
    },
  } satisfies SignaturePort;
  return { port, chamadas };
}

const TENANT = "org_1";

function chamar(
  repo: Repositorio,
  port: SignaturePort,
  alvo: { kind: "DOCUMENT" | "PRONTUARIO"; id: string },
  extras: { antesDeCobrar?: () => boolean } = {},
) {
  return assinarComRetomada({
    port,
    repositorio: repo,
    alvo,
    userId: "medico_1",
    pdf: PDF,
    credential: CREDENCIAL,
    profile: "AD_RB",
    adapter: "mock",
    alias: "documento",
    ...extras,
  });
}

/* ═════════════════════════ OS CASOS ═════════════════════════ */

describe("a retomada da assinatura não cobra duas vezes", () => {
  /* ═════════ ÂNCORA — o instrumento vê o passo que cobra ═════════ */

  it("ÂNCORA: a primeira assinatura chama os TRÊS passos, uma vez cada", async () => {
    /*
     * ☠️ Sem esta âncora, todo caso de "não chamou" abaixo passaria por VÁCUO.
     * Um dublê que nunca fosse alcançado — nome de método errado, port trocado,
     * função que devolve cedo — deixaria as contagens em zero e APROVARIA o
     * defeito inteiro, afirmando "não cobrou de novo" sobre um fluxo que não
     * cobrou nem a primeira vez.
     */
    const r = repositorioEmMemoria(TENANT);
    const d = portDuble();
    const saida = await chamar(r.repo, d.port, { kind: "PRONTUARIO", id: "e1" });

    expect(d.chamadas).toEqual({ subir: 1, assinar: 1, baixar: 1 });
    expect(saida.retomada).toBe(false);
    expect(saida.sourceSha256).toBe(sha256Hex(PDF));
    /* E a linha guardou o que a próxima tentativa vai ler. */
    expect(r.unica().transactionId).toBe("tx_1");
    expect(r.unica().documentHash).toBe("dh_1");
    expect(r.unica().status).toBe("BAIXADA");
  });

  /* ═════════════ AC-4.1.2 — já tem transactionId ═════════════ */

  it("com `transactionId` na linha, a retentativa NÃO assina de novo — só baixa @spec:AC-4.1.2", async () => {
    const r = repositorioEmMemoria(TENANT);
    const alvo = { kind: "PRONTUARIO", id: "e1" } as const;

    /* 1ª volta: assina de verdade. Depois disso o crédito já foi gasto. */
    await chamar(r.repo, portDuble().port, alvo);
    expect(r.unica().transactionId).toBe("tx_1");

    /* 2ª volta, com um dublê NOVO: a contagem começa em zero, então tudo que
       ela registrar é gasto desta tentativa. */
    const d = portDuble();
    await chamar(r.repo, d.port, alvo);

    /* 🔴 A propriedade inteira: ZERO chamadas ao passo que cobra. */
    expect(d.chamadas.assinar).toBe(0);
    /* E nem sobe de novo — o documento já está lá. */
    expect(d.chamadas.subir).toBe(0);
    expect(d.chamadas.baixar).toBe(1);
  });

  it("a retomada devolve o MESMO `signatureId` da assinatura paga @spec:AC-4.1.2", async () => {
    /*
     * ⚠️ Contagem zero não basta sozinha: um conserto que pulasse a assinatura
     * e devolvesse um id INVENTADO também zeraria a contagem — e o PDF baixado
     * seria de outra transação, ou de nenhuma.
     */
    const r = repositorioEmMemoria(TENANT);
    const alvo = { kind: "DOCUMENT", id: "d1" } as const;
    const primeira = await chamar(r.repo, portDuble().port, alvo);
    const segunda = await chamar(r.repo, portDuble().port, alvo);
    expect(segunda.signatureId).toBe(primeira.signatureId);
    expect(segunda.retomada).toBe(true);
  });

  /* ═════════════ AC-4.1.3 — já tem documentHash ═════════════ */

  it("com `documentHash` e sem `transactionId`, a retentativa NÃO sobe de novo — só assina @spec:AC-4.1.3", async () => {
    const r = repositorioEmMemoria(TENANT);
    const alvo = { kind: "PRONTUARIO", id: "e1" } as const;

    /* 1ª volta: o download falha DEPOIS do upload e ANTES da assinatura?
       Não — o passo que falha aqui é a assinatura, que é o que deixa a linha
       com `documentHash` e sem `transactionId`. É o estado do AC-4.1.3. */
    const quebrado = portDuble();
    quebrado.port.requestSignature = async () => {
      throw new Error("o PSC não respondeu");
    };
    await expect(chamar(r.repo, quebrado.port, alvo)).rejects.toThrow();
    expect(r.unica().documentHash).toBe("dh_1");
    expect(r.unica().transactionId).toBeNull();

    /* 2ª volta, dublê novo. */
    const d = portDuble();
    await chamar(r.repo, d.port, alvo);

    expect(d.chamadas.subir).toBe(0);
    expect(d.chamadas.assinar).toBe(1);
    expect(d.chamadas.baixar).toBe(1);
  });

  it("e a assinatura da 2ª volta usa o hash GUARDADO, não um novo @spec:AC-4.1.3", async () => {
    const r = repositorioEmMemoria(TENANT);
    const alvo = { kind: "DOCUMENT", id: "d1" } as const;
    const quebrado = portDuble();
    quebrado.port.requestSignature = async () => {
      throw new Error("o PSC não respondeu");
    };
    await expect(chamar(r.repo, quebrado.port, alvo)).rejects.toThrow();

    const vistos: string[] = [];
    const d = portDuble();
    const original = d.port.requestSignature.bind(d.port);
    d.port.requestSignature = async (req) => {
      vistos.push(req.documentHash);
      return original(req);
    };
    await chamar(r.repo, d.port, alvo);
    expect(vistos).toEqual(["dh_1"]);
  });

  /* ═════════════ AC-4.1.4 — a linha é reaproveitada ═════════════ */

  it("N tentativas sobre o MESMO conteúdo deixam a contagem em 1, em TODO targetKind @spec:AC-4.1.4", async () => {
    /*
     * ☠️ O DOMÍNIO, e não um ponto dele (B442). `targetKind` é `PRONTUARIO` ou
     * `DOCUMENT`, e o segundo se desdobra nos TRÊS tipos que uma consulta
     * produz. Fixture única prova o ponto; a SPEC cobra a função.
     */
    const dominio = [
      { kind: "PRONTUARIO", id: "entry_1" },
      { kind: "DOCUMENT", id: "doc_receita" },
      { kind: "DOCUMENT", id: "doc_atestado" },
      { kind: "DOCUMENT", id: "doc_pedido_exame" },
    ] as const;

    for (const alvo of dominio) {
      const r = repositorioEmMemoria(TENANT);
      const d = portDuble();
      for (let i = 0; i < 5; i++) await chamar(r.repo, d.port, alvo);

      expect(r.contarPara(alvo.kind, alvo.id), `${alvo.kind}/${alvo.id}`).toBe(1);
      /* E as 4 tentativas seguintes não custaram nada. */
      expect(d.chamadas.assinar, `${alvo.kind}/${alvo.id} cobrou de novo`).toBe(1);
    }
  });

  it("conteúdo DIFERENTE abre outra tentativa — e assina de novo, porque é outro documento @spec:AC-4.1.4", async () => {
    /*
     * ⚠️ A metade que impede a trava de virar "nunca assina duas vezes". Se o
     * médico corrigir a nota e reemitir, o PDF é OUTRO e precisa de assinatura
     * própria — uma idempotência que reaproveitasse a linha aqui devolveria o
     * PDF ANTIGO assinado, atestando texto que não é mais o registro.
     */
    const r = repositorioEmMemoria(TENANT);
    const d = portDuble();
    const alvo = { kind: "PRONTUARIO", id: "entry_1" } as const;

    await chamar(r.repo, d.port, alvo);
    await assinarComRetomada({
      port: d.port,
      repositorio: r.repo,
      alvo,
      userId: "medico_1",
      pdf: new Uint8Array([37, 80, 68, 70, 4, 5, 6]),
      credential: CREDENCIAL,
      profile: "AD_RB",
      adapter: "mock",
    });

    expect(r.contarPara(alvo.kind, alvo.id)).toBe(2);
    expect(d.chamadas.assinar).toBe(2);
  });

  /* ═══ Casos alternativos da 4.1 (sem tag: a SPEC não os numerou) ═══ */

  it("download que falha DEPOIS da cobrança mantém a linha ASSINADA — crédito gasto não vira tentativa perdida", async () => {
    const r = repositorioEmMemoria(TENANT);
    const d = portDuble({
      aoBaixar: () => {
        throw new Error("o S3 recusou a gravação");
      },
    });
    await expect(chamar(r.repo, d.port, { kind: "DOCUMENT", id: "d1" })).rejects.toThrow();

    const linha = r.unica();
    expect(linha.status).toBe("ASSINADA");
    expect(linha.transactionId).toBe("tx_1");
    /* E a próxima tentativa não re-assina: é o AC-4.1.2 chegando por este
       caminho, que é o que "conserto de CLASSE" quer dizer. */
    const d2 = portDuble();
    await chamar(r.repo, d2.port, { kind: "DOCUMENT", id: "d1" });
    expect(d2.chamadas.assinar).toBe(0);
  });

  describe("🔴 a linha NUNCA se contradiz: `transactionId` gravado e `status: ERRO` (M15)", () => {
    /*
     * ═══════════════════════════════════════════════════════════════════════
     * ☠️ O CASO ACIMA PROVAVA UM PONTO — E O PONTO ERRADO DO DOMÍNIO
     *
     * Ele cobre UMA das duas maneiras de a assinatura já estar paga: a que
     * cobrou NESTA execução. A outra — a **retomada pura**, linha que abriu
     * já com `transactionId` porque uma execução ANTERIOR pagou — passava
     * descoberta, e o gate `testar-sistema:discriminacao` mediu a consequência
     * (sobrevivente **M15**): trocar o estado inicial da cobrança por `false`
     * deixa a retomada pura gravar `status: ERRO` **sobre uma linha com
     * `transactionId`**, e as 58 travas de unidade mais as 39 de banco
     * continuam VERDES.
     *
     * ⚠️ O ESTRAGO NÃO É COBRANÇA DOBRADA — o gate corrigiu a própria suspeita
     * para baixo, e está certo: `registrarErro` não apaga o `transactionId`, e
     * a retentativa continua só baixando. O estrago é o que o MÉDICO LÊ: quem
     * conta o lote conta por `status`, e o resumo diria **"falhou"** sobre um
     * documento assinado e PAGO. É a B432/D68 outra vez — *isto é verdade no
     * instante em que é escrito?* —, e a resposta neste estado seria não.
     *
     * ═══════════════════════════════════════════════════════════════════════
     * 🔴 A PROPRIEDADE, e ela é sobre a LINHA, não sobre o `manterAssinada`
     *
     * *Crédito gasto não vira tentativa perdida*: se `transactionId` está
     * gravado, o `status` não é `ERRO`. Nenhum caso aqui olha o argumento que
     * a orquestração passa nem o nome dele — um conserto que chegue lá por
     * outro caminho passa por este bloco inteiro, e deve passar.
     *
     * ⚠️ E o domínio são as DUAS origens do pagamento × os erros que chegam
     * depois dele. Uma delas sozinha foi exatamente o que deixou o M15 vivo.
     */
    const ERROS_DEPOIS_DA_COBRANCA = [
      { nome: "Error cru (o S3 recusou)", novo: () => new Error("o S3 recusou a gravação") },
      { nome: "TypeError de rede", novo: () => new TypeError("fetch failed") },
      {
        nome: "erro de domínio do fornecedor (301 TIMEOUT)",
        novo: async () => {
          const { SignatureTimeoutError } = await import("@repo/core");
          return new SignatureTimeoutError();
        },
      },
    ];

    for (const erro of ERROS_DEPOIS_DA_COBRANCA) {
      it(`cobrou NESTA execução e ${erro.nome} no download: a linha continua ASSINADA`, async () => {
        const r = repositorioEmMemoria(TENANT);
        const lancado = await erro.novo();
        const d = portDuble({
          aoBaixar: () => {
            throw lancado;
          },
        });
        await expect(chamar(r.repo, d.port, { kind: "DOCUMENT", id: "d1" })).rejects.toThrow();

        const linha = r.unica();
        expect(linha.transactionId, "âncora: o passo caro ACONTECEU").not.toBeNull();
        expect(linha.status, `${erro.nome}: linha contraditória`).not.toBe("ERRO");
      });

      it(`🔴 RETOMADA PURA e ${erro.nome} no download: a linha continua ASSINADA (M15)`, async () => {
        const r = repositorioEmMemoria(TENANT);
        const alvo = { kind: "DOCUMENT", id: "d1" } as const;

        /*
         * 1ª volta: cobra e falha no download. A linha fica paga e o
         * `transactionId` de pé — é o pré-requisito da retomada PURA.
         */
        const primeira = portDuble({
          aoBaixar: () => {
            throw new Error("o S3 recusou na primeira volta");
          },
        });
        await expect(chamar(r.repo, primeira.port, alvo)).rejects.toThrow();
        expect(r.unica().transactionId, "âncora: a 1ª volta pagou").not.toBeNull();

        /*
         * 2ª volta: NADA é cobrado (a linha já tem `transactionId`), e o
         * download falha de novo. É aqui que o M15 vivia — a execução que não
         * cobrou nada rebaixava para `ERRO` a linha que a anterior pagou.
         */
        const lancado = await erro.novo();
        const segunda = portDuble({
          aoBaixar: () => {
            throw lancado;
          },
        });
        await expect(chamar(r.repo, segunda.port, alvo)).rejects.toThrow();

        expect(segunda.chamadas.assinar, "âncora: a retomada é PURA, não cobrou").toBe(0);
        const linha = r.unica();
        expect(linha.transactionId, "a prova da cobrança não pode sumir").not.toBeNull();
        expect(linha.status, `${erro.nome}: a retomada pura rebaixou uma linha PAGA`).not.toBe(
          "ERRO",
        );
      });
    }

    it("ÂNCORA: falha ANTES de a cobrança voltar DEIXA a linha em ERRO", async () => {
      /*
       * ☠️ A metade oposta, e sem ela o bloco inteiro passaria com um
       * `manterAssinada` cravado em `true` — que apagaria a diferença entre
       * "gastou crédito" e "não gastou" e faria o resumo do lote contar como
       * assinado o que nunca chegou ao provedor. `status: ERRO` sobre linha SEM
       * `transactionId` é a linha honesta.
       */
      const r = repositorioEmMemoria(TENANT);
      const d = portDuble();
      d.port.requestSignature = async () => {
        throw new Error("o PSC recusou antes de cobrar");
      };
      await expect(chamar(r.repo, d.port, { kind: "DOCUMENT", id: "d1" })).rejects.toThrow();

      const linha = r.unica();
      expect(linha.transactionId).toBeNull();
      expect(linha.status).toBe("ERRO");
    });
  });

  it("documento expirado no servidor do fornecedor refaz SÓ o upload, e não cobra a mais", async () => {
    const { SignatureDocumentRejectedError } = await import("@repo/core");
    const r = repositorioEmMemoria(TENANT);
    const alvo = { kind: "DOCUMENT", id: "d1" } as const;

    /* 1ª volta: sobe e a assinatura morre por outro motivo, deixando o hash. */
    const quebrado = portDuble();
    quebrado.port.requestSignature = async () => {
      throw new Error("rede");
    };
    await expect(chamar(r.repo, quebrado.port, alvo)).rejects.toThrow();

    /* 2ª volta: o hash guardado é recusado (expirou lá). */
    const d = portDuble();
    let primeira = true;
    const original = d.port.requestSignature.bind(d.port);
    d.port.requestSignature = async (req) => {
      if (primeira) {
        primeira = false;
        throw new SignatureDocumentRejectedError();
      }
      return original(req);
    };
    await chamar(r.repo, d.port, alvo);

    /* Refez o upload UMA vez e cobrou UMA vez. */
    expect(d.chamadas.subir).toBe(1);
    expect(d.chamadas.assinar).toBe(1);
  });

  it("recusa do documento sobre upload FRESCO sobe para quem chamou — não vira laço", async () => {
    const { SignatureDocumentRejectedError } = await import("@repo/core");
    const r = repositorioEmMemoria(TENANT);
    const d = portDuble();
    /* ⚠️ A contagem é PRÓPRIA porque o método do dublê foi SUBSTITUÍDO — ler
       `d.chamadas.assinar` aqui mediria o contador de dentro do método que já
       não roda, e daria zero em código correto. Asserção sobre o objeto errado
       é a classe de erro dominante deste repositório; aqui ela foi vista. */
    let tentativas = 0;
    d.port.requestSignature = async () => {
      tentativas += 1;
      throw new SignatureDocumentRejectedError();
    };
    await expect(chamar(r.repo, d.port, { kind: "DOCUMENT", id: "d1" })).rejects.toBeInstanceOf(
      SignatureDocumentRejectedError,
    );
    /* Um upload, uma tentativa de assinar. Sem laço. */
    expect(d.chamadas.subir).toBe(1);
    expect(tentativas).toBe(1);
  });

  it("o portão do ato cobrado recusa ANTES de chamar o passo que cobra", async () => {
    const r = repositorioEmMemoria(TENANT);
    const d = portDuble();
    await expect(
      chamar(r.repo, d.port, { kind: "DOCUMENT", id: "d1" }, { antesDeCobrar: () => false }),
    ).rejects.toMatchObject({ code: "signature.rate_limited" });
    expect(d.chamadas.assinar).toBe(0);
  });

  it("a RETOMADA não consome o portão — a assinatura dela já foi paga", async () => {
    /*
     * ⚠️ Sem isto, retentar o download de um lote de 4 gastaria 4 unidades da
     * franquia de ATOS COBRADOS sem cobrar assinatura nenhuma — e o médico
     * bateria no nosso próprio limite tentando recuperar o que já pagou.
     */
    const r = repositorioEmMemoria(TENANT);
    const alvo = { kind: "DOCUMENT", id: "d1" } as const;
    await chamar(r.repo, portDuble().port, alvo);

    let consultas = 0;
    await chamar(r.repo, portDuble().port, alvo, {
      antesDeCobrar: () => {
        consultas += 1;
        return true;
      },
    });
    expect(consultas).toBe(0);
  });
});

/* ══════════ AC-4.1.6 — o que NUNCA entra no `errorDetail` ══════════ */

/**
 * O varredor do domínio de erros do adapter.
 *
 * ☠️ Ele exercita o adapter REAL contra um `fetch` dublê — não uma fixture de
 * erro escrita à mão. Fixture escrita a partir da crença do código concorda com
 * o defeito (regra permanente): se eu escrevesse os erros que ACHO que o
 * adapter produz, um código novo dele passaria por baixo da varredura para
 * sempre.
 */
function respostaComErro(codigoInterno: number, veneno: string): Response {
  return {
    ok: false,
    status: 400,
    clone() {
      return this as unknown as Response;
    },
    async json() {
      return {
        status: {
          code: codigoInterno,
          name: "ERRO_DO_FORNECEDOR",
          /* 🔴 O VENENO: o corpo do provedor pode ecoar o que foi enviado. */
          detail: veneno,
        },
        /* E um eco do payload, que é o modo de falha real da B373. */
        echo: veneno,
      };
    },
  } as unknown as Response;
}

describe("o envelope do erro nunca carrega conteúdo do documento nem dado de paciente", () => {
  /** Tudo que não pode aparecer no JSON gravado, em nenhum ramo. */
  const VENENO =
    "Maria Aparecida da Silva · CPF 123.456.789-09 · queixa: dor torácica há 3 dias";

  /* O domínio: TODO código interno que o adapter conhece. Não uma amostra. */
  const CODIGOS = Object.values(CERTILLION_STATUS).filter(
    (c) => c !== CERTILLION_STATUS.SIGNATURE_VALID,
  );

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("ÂNCORA: a varredura cobre todo o catálogo de códigos do fornecedor @spec:AC-4.1.6", () => {
    /* Sem esta âncora, um `Object.values` que passasse a devolver lista vazia
       deixaria o `for` de baixo rodar zero vezes e o caso passar por vácuo. */
    expect(CODIGOS.length).toBeGreaterThanOrEqual(17);
    expect(CODIGOS).toContain(CERTILLION_STATUS.ACCOUNT_NO_CREDIT);
    expect(CODIGOS).toContain(CERTILLION_STATUS.WRONG_DOCUMENT_TYPE);
  });

  it("em TODO código que o adapter produz, o envelope tem só as 4 chaves e nenhum veneno @spec:AC-4.1.6", async () => {
    let exercitados = 0;

    for (const codigo of CODIGOS) {
      const adapter = new CertillionSignatureAdapter({
        clientId: "id",
        clientSecret: "segredo",
        env: "test",
        logger: { warn: () => {}, error: () => {} },
        fetchFn: (async (url: string) => {
          /* O token de sistema tem de passar, senão a varredura mede o erro
             de autenticação em vez do código sob teste. */
          if (String(url).includes("client_token")) {
            return {
              ok: true,
              clone() {
                return this;
              },
              async json() {
                return { access_token: "t", expires_in: 300 };
              },
            } as unknown as Response;
          }
          return respostaComErro(codigo, VENENO);
        }) as unknown as typeof fetch,
      });

      const erro = await adapter
        .requestSignature({
          credential: CREDENCIAL,
          documentHash: "dh",
          profile: "AD_RB",
        })
        .then(
          () => null,
          (e: unknown) => e,
        );

      expect(erro, `código ${codigo} não produziu erro`).not.toBeNull();
      exercitados += 1;

      const envelope = envelopeDoErro(erro);
      /* A LISTA FECHADA que a SPEC autoriza — e ela é comparada inteira, não
         por `toContain`: uma chave EXTRA é justamente o modo de vazar. */
      expect(Object.keys(envelope).sort(), `código ${codigo}`).toEqual(
        [...CHAVES_DO_ENVELOPE_DE_ERRO].sort(),
      );

      const gravado = JSON.stringify(envelope);
      for (const pedaco of VENENO.split(" · ")) {
        expect(gravado, `código ${codigo} vazou "${pedaco}"`).not.toContain(pedaco);
      }
      /* E nada do corpo do fornecedor, nem o nome do campo. */
      expect(gravado).not.toContain("ERRO_DO_FORNECEDOR");
    }

    /* ÂNCORA: o laço rodou sobre o domínio inteiro. */
    expect(exercitados).toBe(CODIGOS.length);
  });

  it("erro que NÃO é nosso não contribui com nada — nem `message` @spec:AC-4.1.6", async () => {
    /*
     * ☠️ O ramo mais perigoso, e o que a PoC do achado A4 mediu chegando ao
     * NAVEGADOR: um `Error` cru aqui é qualquer coisa — o `throw` do
     * `buildSignature` citando as envs da Certillion, um erro de conexão do
     * Prisma com o host do Neon, um `fetch failed`. Gravá-lo no banco é a mesma
     * fuga com outro endereço.
     */
    const cru = new Error(
      "SIGNATURE_ADAPTER=certillion sem CERTILLION_CLIENT_SECRET; " +
        "ep-falling-mouse-ac8j4kxb.sa-east-1.aws.neon.tech:5432",
    );
    const envelope = envelopeDoErro(cru);

    expect(Object.keys(envelope).sort()).toEqual([...CHAVES_DO_ENVELOPE_DE_ERRO].sort());
    const gravado = JSON.stringify(envelope);
    expect(gravado).not.toContain("CERTILLION_CLIENT_SECRET");
    expect(gravado).not.toContain("neon.tech");
    expect(envelope).toEqual({ code: null, name: null, detail: null, http: null });
  });

  it("o erro NOSSO contribui com o código estável, que é o que serve para reconciliar @spec:AC-4.1.6", async () => {
    /* A metade positiva: um envelope sempre vazio passaria em tudo acima e não
       serviria para nada — é o "verde por vácuo" da própria trava. */
    const { SignatureNoCreditsError } = await import("@repo/core");
    expect(envelopeDoErro(new SignatureNoCreditsError())).toEqual({
      code: "signature.no_credits",
      name: "SignatureNoCreditsError",
      detail: null,
      http: null,
    });
  });
});
