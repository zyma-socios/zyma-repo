// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { SignatureCredentialSchema } from "@repo/contracts";
import { SignatureDocumentRejectedError } from "@repo/core";
import type { SignaturePort } from "@repo/core";
import { assinarPdf } from "@/lib/signature";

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

describe("F1 — o caminho feliz chama cada passo UMA vez", () => {
  it("upload, assinatura e download: 1 cada, nunca 2", async () => {
    /*
     * A linha de base do cenário caro. Sem ela, "só chamou uma vez no erro"
     * não significaria nada — poderia ser que nunca chamasse.
     */
    const { port, chamadas } = portEspiao();
    const r = await assinarPdf({
      port,
      pdf: new Uint8Array([1]),
      credential: credencial,
      profile: "AD_RB",
    });
    expect(chamadas).toEqual({ upload: 1, assinatura: 1, download: 1 });
    expect(r.signatureId).toBe("tx-1");
  });
});

describe("F2 — 🔴 o download falha DEPOIS de a assinatura ter sido cobrada", () => {
  it("a falha do passo 3 NÃO dispara um 4º passo escondido", async () => {
    const { port, chamadas } = portEspiao({ falharNoDownload: true });
    await expect(
      assinarPdf({
        port,
        pdf: new Uint8Array([1]),
        credential: credencial,
        profile: "AD_RB",
      }),
    ).rejects.toBeInstanceOf(SignatureDocumentRejectedError);

    // O erro sobe. O que NÃO pode acontecer é o adapter tentar consertar
    // sozinho re-assinando: seria a cobrança dobrada, invisível.
    expect(chamadas.assinatura).toBe(1);
    expect(chamadas.upload).toBe(1);
  });

  it("☠️ mas RETENTAR do começo COBRA DE NOVO — a dívida da 4.1, provada", async () => {
    /*
     * ⚠️ ESTE CASO NÃO GUARDA UM ACERTO. Ele DOCUMENTA um defeito conhecido,
     * por execução, para que ninguém o descubra na fatura.
     *
     * `assinarPdf` é provisório: a orquestração com idempotência ancorada no
     * SHA-256 (D52) é a feature 4.2, apoiada na tabela `SignatureAttempt` da
     * 4.1 — que não existe. Sem ela, nada persiste o `transactionId` entre
     * tentativas, e quem retentar o fluxo inteiro paga a segunda assinatura.
     *
     * ⛔ Quando a 4.1 entrar, ESTE CASO TEM DE FICAR VERMELHO. É o sinal de
     * que a dívida morreu; inverta a asserção então, não antes.
     *
     * ⚠️ NÃO é regressão deste sprint: o `signPdf` removido tinha exatamente
     * o mesmo comportamento numa chamada só.
     */
    const { port, chamadas } = portEspiao({ falharNoDownload: true });
    const tentar = () =>
      assinarPdf({
        port,
        pdf: new Uint8Array([1]),
        credential: credencial,
        profile: "AD_RB",
      }).catch(() => undefined);

    await tentar();
    await tentar();

    // Duas tentativas → DUAS assinaturas cobradas. É o defeito, medido.
    expect(chamadas.assinatura).toBe(2);
  });

  it("o transactionId vai ao log ANTES do download — a falha é recuperável à mão", async () => {
    /*
     * É a única mitigação que existe hoje: com o id no log, um humano baixa
     * o PDF sem re-assinar. Sem ele, o dinheiro gasto some sem rastro.
     */
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      const { port } = portEspiao({ falharNoDownload: true });
      await assinarPdf({
        port,
        pdf: new Uint8Array([1]),
        credential: credencial,
        profile: "AD_RB",
      }).catch(() => undefined);

      expect(info).toHaveBeenCalledWith("[signature] assinatura cobrada", {
        transactionId: "tx-1",
      });
    } finally {
      info.mockRestore();
    }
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
