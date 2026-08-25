import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { MockSignatureAdapter } from "./mock-signature";
import { SignatureDocumentRejectedError } from "../errors";

async function blankPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  return doc.save();
}

/**
 * Extrai o texto desenhado num PDF — de verdade, não por busca nos bytes.
 *
 * ☠️ POR QUE ISTO PRECISA EXISTIR. Buscar `"ASSINATURA DE TESTE"` nos bytes do
 * PDF dá **falso negativo sempre**: o pdf-lib emite texto como string HEX
 * (`<415353494E...>`) dentro de um content stream **comprimido com Flate**. Um
 * teste que fizesse a busca ingênua nunca acharia a tarja e, para "passar",
 * acabaria assertando outra coisa — que foi exatamente o que aconteceu com a
 * primeira versão deste caso.
 *
 * Então: descomprime cada stream e decodifica as strings HEX que ele carrega.
 */
function textoDesenhado(pdf: Uint8Array): string {
  const buf = Buffer.from(pdf);
  const partes: string[] = [];
  let i = 0;
  while (true) {
    const ini = buf.indexOf("stream", i);
    if (ini === -1) break;
    let corpo = ini + "stream".length;
    if (buf[corpo] === 0x0d) corpo++;
    if (buf[corpo] === 0x0a) corpo++;
    const fim = buf.indexOf("endstream", corpo);
    if (fim === -1) break;
    const bruto = buf.subarray(corpo, fim);
    let conteudo = "";
    try {
      conteudo = inflateSync(bruto).toString("latin1");
    } catch {
      conteudo = bruto.toString("latin1");
    }
    /* `<41 53 53...>` → texto. É a forma que o pdf-lib emite. */
    for (const m of conteudo.matchAll(/<([0-9A-Fa-f\s]+)>/g)) {
      const hex = m[1]!.replace(/\s+/g, "");
      if (hex.length % 2 === 0 && hex.length > 0) {
        partes.push(Buffer.from(hex, "hex").toString("utf16le"));
        partes.push(Buffer.from(hex, "hex").toString("latin1"));
      }
    }
    /* E as strings literais `(assim)`, para o caso de a fonte mudar. */
    for (const m of conteudo.matchAll(/\(((?:[^()\\]|\\.)*)\)/g)) partes.push(m[1]!);
    i = fim + 1;
  }
  return partes.join("\n");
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

  it("🔴 e a tarja 'SEM VALIDADE JURÍDICA' está MESMO no PDF que volta", async () => {
    /*
     * ☠️ CASO NASCIDO DE ACHADO DO `evaluator`. O caso acima se chamava
     * "...com a tarja" e **não testava a tarja**: assertava
     * `signedPdf.length > 0` e que o PDF carrega. Apagar o texto da tarja
     * deixava `@repo/core` 914/914 verde. Título prometendo o que o corpo não
     * prova é pior que teste ausente — ele compra confiança.
     *
     * 🔴 POR QUE ESTA TARJA É A ÚLTIMA DEFESA. O mock existe para dev, e a
     * guarda contra ele vazar para produção é o `buildSignature` (AC-1.3.4).
     * Se aquela guarda falhar, a tarja é a ÚNICA coisa entre um PDF de mentira
     * e o balcão da farmácia. É defesa em profundidade: as duas têm de existir,
     * e as duas têm de ter trava.
     */
    const adapter = new MockSignatureAdapter();
    const original = await blankPdf();
    const { documentHash } = await adapter.uploadDocument({ pdf: original });
    const { transactionId } = await adapter.requestSignature({
      credential: {
        accessToken: "tok",
        expiresAt: new Date(Date.now() + 3600_000),
        subjectName: null,
        cpf: null,
      },
      documentHash,
      profile: "AD_RB",
    });
    const { signedPdf } = await adapter.downloadDocument({ transactionId });

    const texto = textoDesenhado(signedPdf);
    expect(texto).toContain("ASSINATURA DE TESTE");
    expect(texto).toContain("SEM VALIDADE");
    // E o número da transação, que é o que torna a falha rastreável.
    expect(texto).toContain(transactionId);

    /*
     * O outro lado, e sem ele o caso passaria por acaso: o PDF de ORIGEM não
     * tem nada disso. Se `textoDesenhado` estivesse lendo lixo constante, ou
     * casando qualquer coisa, esta asserção reprovaria.
     */
    const textoOriginal = textoDesenhado(original);
    expect(textoOriginal).not.toContain("ASSINATURA DE TESTE");
    expect(textoOriginal).not.toContain("SEM VALIDADE");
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
