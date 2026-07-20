import type {
  PscCredential,
  PscProvider,
  SignatureProfile,
} from "@repo/contracts";

/**
 * SignaturePort — assinatura digital ICP-Brasil via PSC em nuvem (Épico 5).
 * Fluxo: createAuthLink (redirect ao PSC, "modo plantão") → callback nosso →
 * completeAuth (credencial de sessão) → signPdf N vezes até expirar.
 *
 * Implementações: MockSignatureAdapter (dev/homolog sem credenciais — assina
 * "fake" com tarja de teste) e BrySignatureAdapter (Integra BRy, PAdES com
 * carimbo visual). O plano B (@signpdf + Bird ID direto) entraria aqui também
 * — a interface é neutra de fornecedor.
 */

export interface CreateAuthLinkRequest {
  pscName: PscProvider;
  redirectUri: string;
  /** Token anti-CSRF gerado por nós; volta intacto no callback. */
  state: string;
  /** CPF do médico (quando conhecido) — pré-seleciona a conta no PSC. */
  cpfHint?: string;
  /** Vida útil da sessão de assinatura em segundos ("modo plantão"). */
  lifetimeSec: number;
}

export interface CompleteAuthRequest {
  /** Query params crus recebidos no callback do PSC/BRy. */
  callbackParams: Record<string, string>;
}

export interface SignPdfRequest {
  pdf: Uint8Array;
  credential: PscCredential;
  profile: SignatureProfile;
  /** Carimbo visual no rodapé da última página. */
  visual: {
    signerName: string;
    crm: string;
    signedAtLabel: string;
  };
  /** Rótulo do tipo de documento (RECEITA, PRONTUARIO...) para o carimbo. */
  docType: string;
}

export interface SignPdfResult {
  signedPdf: Uint8Array;
  signatureId: string;
  signedAt: Date;
}

export interface SignaturePort {
  createAuthLink(request: CreateAuthLinkRequest): Promise<{ url: string }>;
  completeAuth(request: CompleteAuthRequest): Promise<{ credential: PscCredential }>;
  signPdf(request: SignPdfRequest): Promise<SignPdfResult>;
}
