import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { randomUUID } from "node:crypto";
import type { PscCredential } from "@repo/contracts";
import type {
  CompleteAuthRequest,
  CreateAuthLinkRequest,
  SignPdfRequest,
  SignPdfResult,
  SignaturePort,
} from "../ports/signature";

/**
 * MockSignatureAdapter — default em dev/homolog SEM credenciais BRy
 * (SIGNATURE_ADAPTER=mock). Autoriza instantaneamente (o "PSC" é o próprio
 * callback) e "assina" desenhando uma tarja explícita de TESTE no PDF.
 * NENHUMA validade jurídica — serve para exercitar o fluxo completo de
 * UI/DB/S3 antes da contratação BRy.
 */
export class MockSignatureAdapter implements SignaturePort {
  async createAuthLink(request: CreateAuthLinkRequest): Promise<{ url: string }> {
    // Volta direto ao callback com o state — auth "instantânea".
    const url = new URL(request.redirectUri);
    url.searchParams.set("state", request.state);
    url.searchParams.set("mock", "1");
    return { url: url.toString() };
  }

  async completeAuth(request: CompleteAuthRequest): Promise<{ credential: PscCredential }> {
    void request;
    return {
      credential: {
        uuidCert: `mock-cert-${randomUUID()}`,
        url: "https://mock.psc.local",
        token: `mock-token-${randomUUID()}`,
        // Sessão "plantão" de 8h — igual ao lifetime típico real.
        expiresAt: new Date(Date.now() + 8 * 3600_000),
        subjectName: "CERTIFICADO DE TESTE",
        cpf: null,
      },
    };
  }

  async signPdf(request: SignPdfRequest): Promise<SignPdfResult> {
    const doc = await PDFDocument.load(request.pdf);
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const fontSmall = await doc.embedFont(StandardFonts.Helvetica);
    const pages = doc.getPages();
    const last = pages[pages.length - 1]!;
    const { width } = last.getSize();

    // Tarja de teste no rodapé da última página (nunca confundir com real).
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
    last.drawText(
      `${request.visual.signerName} · ${request.visual.crm} · ${request.visual.signedAtLabel} · ${request.docType}`,
      {
        x: 32,
        y: 18 + 10,
        size: 8,
        font: fontSmall,
        color: rgb(0.35, 0.3, 0.1),
      },
    );

    const signedPdf = await doc.save();
    return {
      signedPdf,
      signatureId: `mock-sig-${randomUUID()}`,
      signedAt: new Date(),
    };
  }
}
