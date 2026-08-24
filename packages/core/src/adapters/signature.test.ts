import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { MockSignatureAdapter } from "./mock-signature";
import { SignatureDocumentRejectedError } from "../errors";

async function blankPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  return doc.save();
}

/*
 * O mock é o caminho de dev E o gate de que o port é neutro de fornecedor.
 * Os casos da BRy que viviam aqui saíram junto com o adapter (D50); os do
 * fornecedor real estão em `certillion-signature.test.ts`, com fetch falso.
 */
describe("MockSignatureAdapter", () => {
  it("auth instantânea: o link volta ao callback com o state e um code", async () => {
    const adapter = new MockSignatureAdapter();
    const { url } = await adapter.createAuthLink({
      pscName: "VIDAAS",
      redirectUri: "http://localhost:3000/api/assinatura/callback",
      state: "abc123",
      codeChallenge: "desafio",
      lifetimeSec: 3600,
    });
    const parsed = new URL(url);
    expect(parsed.pathname).toBe("/api/assinatura/callback");
    expect(parsed.searchParams.get("state")).toBe("abc123");
    expect(parsed.searchParams.get("mock")).toBe("1");
    // Sem `code` o callback não teria o que trocar — o mock imita o PSC.
    expect(parsed.searchParams.get("code")).toMatch(/^mock-code-/);
  });

  it("completeAuth devolve credencial de teste com expiração futura", async () => {
    const adapter = new MockSignatureAdapter();
    const { credential } = await adapter.completeAuth({
      code: "c1",
      codeVerifier: "v1",
      pscName: "VIDAAS",
      redirectUri: "http://localhost:3000/api/assinatura/callback",
    });
    expect(credential.accessToken).toMatch(/^mock-token-/);
    expect(credential.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("os três passos em sequência devolvem um PDF carregável com a tarja", async () => {
    const adapter = new MockSignatureAdapter();
    const { credential } = await adapter.completeAuth({
      code: "c1",
      codeVerifier: "v1",
      pscName: "VIDAAS",
      redirectUri: "http://x/cb",
    });
    const { documentHash } = await adapter.uploadDocument({ pdf: await blankPdf() });
    const { transactionId } = await adapter.requestSignature({
      credential,
      documentHash,
      profile: "AD_RB",
    });
    expect(transactionId).toMatch(/^mock-tx-/);

    const { signedPdf } = await adapter.downloadDocument({ transactionId });
    expect(signedPdf.length).toBeGreaterThan(0);
    // O PDF resultante continua carregável (tarja desenhada, não corrompido).
    await expect(PDFDocument.load(signedPdf)).resolves.toBeTruthy();
  });

  it("assinar hash que não foi enviado é recusa de DOCUMENTO, não erro genérico", async () => {
    /*
     * Se o mock aceitasse qualquer hash, a ordem errada dos passos passaria
     * batido em dev e só apareceria na primeira chamada real — que é paga.
     */
    const adapter = new MockSignatureAdapter();
    const { credential } = await adapter.completeAuth({
      code: "c1",
      codeVerifier: "v1",
      pscName: "VIDAAS",
      redirectUri: "http://x/cb",
    });
    await expect(
      adapter.requestSignature({
        credential,
        documentHash: "nunca-enviado",
        profile: "AD_RB",
      }),
    ).rejects.toBeInstanceOf(SignatureDocumentRejectedError);
  });

  it("baixar transação inexistente é recusa de DOCUMENTO", async () => {
    const adapter = new MockSignatureAdapter();
    await expect(
      adapter.downloadDocument({ transactionId: "mock-tx-inexistente" }),
    ).rejects.toBeInstanceOf(SignatureDocumentRejectedError);
  });
});
