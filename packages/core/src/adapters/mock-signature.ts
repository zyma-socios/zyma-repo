import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { randomUUID } from "node:crypto";
import type { SignatureCredential } from "@repo/contracts";
import type {
  CompleteAuthRequest,
  CreateAuthLinkRequest,
  DownloadDocumentRequest,
  DownloadDocumentResult,
  RequestSignatureRequest,
  RequestSignatureResult,
  SignaturePort,
  UploadDocumentRequest,
  UploadDocumentResult,
} from "../ports/signature";
import { SignatureDocumentRejectedError } from "../errors";

/**
 * MockSignatureAdapter — o caminho de dev (SIGNATURE_ADAPTER=mock). Autoriza
 * instantaneamente (o "PSC" é o próprio callback) e "assina" desenhando uma
 * tarja explícita de TESTE no PDF. NENHUMA validade jurídica.
 *
 * Ele existe por dois motivos, e o segundo é o que importa: exercitar o fluxo
 * de UI/DB/S3 sem gastar assinatura real, e ser o **gate de que a interface é
 * neutra de fornecedor** — se o mock não implementar o port sem contorcionismo,
 * o port vazou detalhe da Certillion.
 *
 * O documento vive num mapa em memória entre o upload e o download, imitando
 * a retenção de 24–48 h do servidor real. Some a cada reinício, e é assim
 * mesmo: em dev, ninguém assina o que não acabou de gerar.
 */
export class MockSignatureAdapter implements SignaturePort {
  private readonly documentos = new Map<string, Uint8Array>();
  private readonly assinados = new Map<string, string>();

  async createAuthLink(request: CreateAuthLinkRequest): Promise<{ url: string }> {
    // Volta direto ao callback com o state — auth "instantânea".
    const url = new URL(request.redirectUri);
    url.searchParams.set("state", request.state);
    url.searchParams.set("code", `mock-code-${randomUUID()}`);
    url.searchParams.set("mock", "1");
    return { url: url.toString() };
  }

  async completeAuth(
    request: CompleteAuthRequest,
  ): Promise<{ credential: SignatureCredential }> {
    void request;
    return {
      credential: {
        accessToken: `mock-token-${randomUUID()}`,
        // Sessão de 8 h — dentro da faixa que os PSCs reais concedem.
        expiresAt: new Date(Date.now() + 8 * 3600_000),
        subjectName: "CERTIFICADO DE TESTE",
        cpf: null,
      },
    };
  }

  async uploadDocument(request: UploadDocumentRequest): Promise<UploadDocumentResult> {
    const documentHash = `mock-doc-${randomUUID()}`;
    this.documentos.set(documentHash, request.pdf);
    return { documentHash };
  }

  async requestSignature(
    request: RequestSignatureRequest,
  ): Promise<RequestSignatureResult> {
    if (!this.documentos.has(request.documentHash)) {
      /* Mesmo erro que o real dá para hash desconhecido — se o mock aceitasse
         qualquer coisa, a ordem errada dos passos passaria batido em dev. */
      throw new SignatureDocumentRejectedError();
    }
    const transactionId = `mock-tx-${randomUUID()}`;
    this.assinados.set(transactionId, request.documentHash);
    return { transactionId, signedAt: new Date() };
  }

  async downloadDocument(
    request: DownloadDocumentRequest,
  ): Promise<DownloadDocumentResult> {
    const documentHash = this.assinados.get(request.transactionId);
    const original = documentHash ? this.documentos.get(documentHash) : undefined;
    if (!original) throw new SignatureDocumentRejectedError();

    /* A tarja mora AQUI, no passo em que os bytes voltam — é o análogo do
       download do PDF assinado. Desenhá-la no upload marcaria o documento
       antes de existir assinatura nenhuma. */
    const doc = await PDFDocument.load(original);
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const fontSmall = await doc.embedFont(StandardFonts.Helvetica);
    const pages = doc.getPages();
    const last = pages[pages.length - 1]!;
    const { width } = last.getSize();

    const bandHeight = 46;
    last.drawRectangle({
      x: 24,
      y: 18,
      width: width - 48,
      height: bandHeight,
      color: rgb(1, 0.95, 0.8),
      borderColor: rgb(0.72, 0.53, 0.04),
      borderWidth: 1,
    });
    last.drawText("ASSINATURA DE TESTE — SEM VALIDADE JURÍDICA", {
      x: 32,
      y: 18 + bandHeight - 18,
      size: 10,
      font,
      color: rgb(0.55, 0.35, 0),
    });
    last.drawText(`transação ${request.transactionId}`, {
      x: 32,
      y: 18 + 10,
      size: 8,
      font: fontSmall,
      color: rgb(0.35, 0.3, 0.1),
    });

    return { signedPdf: await doc.save() };
  }
}
