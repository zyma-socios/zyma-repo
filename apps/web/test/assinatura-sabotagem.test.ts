// @vitest-environment node
import { describe, expect, it } from "vitest";
import { SignatureCredentialSchema } from "@repo/contracts";
import { SignatureDocumentRejectedError } from "@repo/core";
import type { SignaturePort } from "@repo/core";
import { assinarComRetomada } from "@/lib/signature-attempt";

/**
 * SABOTAGEM da assinatura ICP (gate `testar-sistema:falhas`, sprint 1 da
 * `SPEC-ICP-CERTILLION`).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O QUE ESTE ARQUIVO PERGUNTA
 *
 * O gate de features pergunta *funciona?*. Este pergunta *falha bem?* — e
 * neste sprint "falha mal" tem um significado muito estreito e muito caro:
 *
 *   1. **cobrar duas vezes pela mesma assinatura** (a retentativa refaz o
 *      passo que já foi pago);
 *   2. **gravar como assinado o que não foi** (HTTP 200 sem assinatura);
 *   3. **deixar o médico sem saber o que fazer** quando a credencial dele
 *      não serve mais.
 *
 * ⛔ NENHUM caso aqui chama a API real. Não existe sandbox na Certillion:
 * toda assinatura é ICP-Brasil de verdade e sai do balde único de 200/mês.
 * O port é injetado.
 */

/** Port de mentira que conta quantas vezes cada passo foi chamado. */
function portEspiao(opts: { falharNoDownload?: boolean } = {}) {
  const chamadas = { upload: 0, assinatura: 0, download: 0 };
  const port: SignaturePort = {
    createAuthLink: async () => ({ url: "https://psc.exemplo/authorize" }),
    completeAuth: async () => ({
      credential: {
        accessToken: "tok",
        expiresAt: new Date(Date.now() + 3600_000),
        subjectName: null,
        cpf: null,
      },
    }),
    uploadDocument: async () => {
      chamadas.upload += 1;
      return { documentHash: `dh-${chamadas.upload}` };
    },
    requestSignature: async () => {
      chamadas.assinatura += 1;
      return { transactionId: `tx-${chamadas.assinatura}`, signedAt: new Date() };
    },
    downloadDocument: async () => {
      chamadas.download += 1;
      if (opts.falharNoDownload) throw new SignatureDocumentRejectedError();
      return { signedPdf: new Uint8Array([37, 80, 68, 70]) };
    },
  };
  return { port, chamadas };
}

const credencial = {
  accessToken: "tok",
  expiresAt: new Date(Date.now() + 3600_000),
  subjectName: null,
  cpf: null,
};

/**
 * O repositório de tentativas EM MEMÓRIA, com a MESMA chave que o banco impõe.
 *
 * ⚠️ Ele existe aqui porque o que este arquivo pergunta é sobre a ORQUESTRAÇÃO,
 * e ela precisa ser exercitável sem Postgres. O unique e a policy têm trava
 * própria contra o banco em `packages/db/test/signature-attempt.rls.test.ts` —
 * dublê de policy é a minha crença sobre ela escrita duas vezes.
 */
function repositorioEmMemoria() {
  const linhas = new Map<string, Record<string, unknown>>();
  let seq = 0;
  const achar = (id: string) => {
    for (const l of linhas.values()) if (l.id === id) return l;
    throw new Error(`linha ${id} sumiu`);
  };
  return {
    async abrir({ alvo, sourceSha256 }: { alvo: { kind: string; id: string }; sourceSha256: string }) {
      const chave = `${alvo.kind}|${alvo.id}|${sourceSha256}`;
      const existente = linhas.get(chave);
      if (existente) return { ...existente } as never;
      const nova = {
        id: `att_${++seq}`,
        documentHash: null,
        transactionId: null,
        status: "INICIADA",
        signingStartedAt: null,
        updatedAt: new Date("2026-08-29T10:00:00.000Z"),
      };
      linhas.set(chave, nova);
      return { ...nova } as never;
    },
    /*
     * 🔴 A trava do ato cobrado, com o MESMO predicado do banco. Um dublê que
     * tomasse sempre faria "a segunda execução é recusada" passar por
     * construção; um que nunca tomasse prenderia todo caso feliz deste arquivo.
     */
    async tomarTravaDaCobranca(
      id: string,
      { agora, limite }: { agora: Date; limite: Date },
    ) {
      const l = achar(id);
      const atual = (l.signingStartedAt as Date | null | undefined) ?? null;
      if (atual !== null && atual.getTime() > limite.getTime()) return null;
      l.signingStartedAt = agora;
      return agora;
    },
    async liberarTravaDaCobranca(id: string, { carimbo }: { carimbo: Date }) {
      const l = achar(id);
      const atual = (l.signingStartedAt as Date | null | undefined) ?? null;
      /* CONDICIONAL AO DONO: carimbo alheio não é tocado. */
      if (atual !== null && atual.getTime() === carimbo.getTime()) l.signingStartedAt = null;
    },
    async registrarUpload(id: string, d: { documentHash: string }) {
      achar(id).documentHash = d.documentHash;
    },
    async registrarAssinatura(id: string, d: { transactionId: string }) {
      const l = achar(id);
      l.transactionId = d.transactionId;
      l.status = "ASSINADA";
    },
    async registrarDownload(id: string) {
      achar(id).status = "BAIXADA";
    },
    async registrarErro() {},
    async esquecerUpload(id: string) {
      achar(id).documentHash = null;
    },
  } as unknown as Parameters<typeof assinarComRetomada>[0]["repositorio"];
}

const ALVO = { kind: "DOCUMENT", id: "doc_1" } as const;

function assinar(
  port: SignaturePort,
  repositorio: Parameters<typeof assinarComRetomada>[0]["repositorio"],
) {
  return assinarComRetomada({
    port,
    repositorio,
    alvo: ALVO,
    userId: "medico_1",
    pdf: new Uint8Array([1]),
    credential: credencial,
    profile: "AD_RB",
    adapter: "mock",
  });
}

describe("F1 — o caminho feliz chama cada passo UMA vez", () => {
  it("upload, assinatura e download: 1 cada, nunca 2", async () => {
    /*
     * A linha de base do cenário caro. Sem ela, "só chamou uma vez no erro"
     * não significaria nada — poderia ser que nunca chamasse.
     */
    const { port, chamadas } = portEspiao();
    const r = await assinar(port, repositorioEmMemoria());
    expect(chamadas).toEqual({ upload: 1, assinatura: 1, download: 1 });
    expect(r.signatureId).toBe("tx-1");
  });
});

describe("F2 — 🔴 o download falha DEPOIS de a assinatura ter sido cobrada", () => {
  it("a falha do passo 3 NÃO dispara um 4º passo escondido", async () => {
    const { port, chamadas } = portEspiao({ falharNoDownload: true });
    await expect(assinar(port, repositorioEmMemoria())).rejects.toBeInstanceOf(
      SignatureDocumentRejectedError,
    );

    // O erro sobe. O que NÃO pode acontecer é o adapter tentar consertar
    // sozinho re-assinando: seria a cobrança dobrada, invisível.
    expect(chamadas.assinatura).toBe(1);
    expect(chamadas.upload).toBe(1);
  });

  it("☠️ retentar do começo NÃO cobra de novo — a dívida da 4.1 MORREU", async () => {
    /*
     * ═══════════════════════════════════════════════════════════════════════
     * 🔴 ESTE CASO ESTAVA INVERTIDO, POR ESCRITO, ATÉ O SPRINT 4.
     *
     * A versão anterior media o DEFEITO — `expect(chamadas.assinatura).toBe(2)`
     * — e trazia a instrução no corpo: *"quando a 4.1 entrar, ESTE CASO TEM DE
     * FICAR VERMELHO. É o sinal de que a dívida morreu; inverta a asserção
     * então, não antes."* A 4.1 entrou (`SignatureAttempt`, D52) e a 4.2 passou
     * a orquestrar por `assinarComRetomada`. A asserção foi invertida aqui, e o
     * `assinarPdf` que a produzia foi REMOVIDO.
     *
     * ⚠️ O que mudou não é o cuidado de quem chama: é que o `transactionId`
     * agora é persistido ANTES do download. A segunda tentativa lê a linha,
     * enxerga a assinatura paga e **só baixa**.
     * ═══════════════════════════════════════════════════════════════════════
     */
    const repositorio = repositorioEmMemoria();
    const { port, chamadas } = portEspiao({ falharNoDownload: true });
    const tentar = () => assinar(port, repositorio).catch(() => undefined);

    await tentar();
    await tentar();

    /* Duas tentativas → UMA assinatura cobrada. Dois downloads tentados. */
    expect(chamadas.assinatura).toBe(1);
    expect(chamadas.download).toBe(2);
    /* E nem o upload se repete: o documento já está no servidor deles. */
    expect(chamadas.upload).toBe(1);
  });

  it("o `transactionId` fica na LINHA antes do download — a falha é recuperável sem re-assinar", async () => {
    /*
     * ⚠️ A mitigação mudou de lugar e de natureza. Antes era um `console.info`
     * — um humano lendo log. Agora é uma linha em `SignatureAttempt`, que a
     * própria retentativa consulta. O caso guarda a PROPRIEDADE (o id
     * sobrevive à falha do download), não o canal.
     */
    const repositorio = repositorioEmMemoria();
    const { port } = portEspiao({ falharNoDownload: true });
    await assinar(port, repositorio).catch(() => undefined);

    /* Uma segunda passada não cobra: é a prova de que o id ficou guardado, e
       ela não depende de eu saber ler a estrutura interna do repositório. */
    const segundo = portEspiao();
    await assinar(segundo.port, repositorio);
    expect(segundo.chamadas.assinatura).toBe(0);
    expect(segundo.chamadas.download).toBe(1);
  });
});

describe("F3 — 🔴 credencial no formato ANTIGO (BRy) depois do deploy", () => {
  /*
   * ☠️ O CENÁRIO REAL, e ele não é hipotético: a migration que invalida as
   * sessões antigas roda MANUALMENTE em produção neste projeto. Existe,
   * portanto, uma janela em que o código novo está no ar e o banco ainda tem
   * linha `ATIVA` no formato da BRy — e é justamente quando o médico clica em
   * "assinar".
   */
  const credencialDaBry = {
    uuidCert: "cert-1",
    url: "https://kms.psc",
    token: "tok",
    expiresAt: new Date().toISOString(),
    subjectName: "DR TESTE",
    cpf: null,
  };

  it("o schema novo REJEITA a forma antiga — não a aceita por acidente", () => {
    /*
     * O esperado vem da forma que o adapter REMOVIDO gravava (uuidCert/url/
     * token), não da minha lembrança dela: é o shape que estava no
     * `PscCredentialSchema` até este sprint.
     */
    expect(SignatureCredentialSchema.safeParse(credencialDaBry).success).toBe(false);
  });

  it("e a leitura devolve `null` em vez de explodir", async () => {
    const { lerCredencialDaSessao } = await import("@/lib/signature");
    expect(lerCredencialDaSessao(credencialDaBry)).toBeNull();
    expect(lerCredencialDaSessao(null)).toBeNull();
    expect(lerCredencialDaSessao({ lixo: 1 })).toBeNull();
    // E o formato certo continua passando — senão isto rejeitaria tudo.
    expect(lerCredencialDaSessao({
      accessToken: "tok",
      expiresAt: new Date().toISOString(),
    })).not.toBeNull();
  });

  it("🔒 TRAVA: as actions não podem chamar `.parse(` direto na credencial", async () => {
    /*
     * O conserto é usar `lerCredencialDaSessao`. `SignatureCredentialSchema
     * .parse()` LANÇA um ZodError, e nas actions ele nascia FORA do try —
     * escapava como erro não tratado de server action, e o médico via uma
     * falha genérica em vez de "reconecte seu certificado".
     *
     * Esta trava casa GRAFIA, não comportamento: ela não impede alguém de
     * lançar de outro jeito. Ela impede a regressão exata que aconteceu.
     */
    const { readFileSync } = await import("node:fs");
    const { fileURLToPath } = await import("node:url");
    const fonte = readFileSync(
      fileURLToPath(new URL("../lib/actions/signature.ts", import.meta.url)),
      "utf8",
    );
    expect(fonte).not.toMatch(/SignatureCredentialSchema\s*\.\s*parse\s*\(/);
    // E prova que o substituto está em uso — senão a trava passaria por ausência.
    expect(fonte).toMatch(/lerCredencialDaSessao/);
  });
});
