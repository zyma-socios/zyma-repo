import type { SignatureCredential, SignatureProfile } from "@repo/contracts";

/**
 * SignaturePort — assinatura digital ICP-Brasil via PSC em nuvem.
 *
 * Fluxo: createAuthLink (o médico vai ao PSC autorizar) → callback nosso →
 * completeAuth (troca o code pelo token de assinatura) → e, por documento,
 * uploadDocument → requestSignature → downloadDocument.
 *
 * 🔴 Os TRÊS passos de assinatura são métodos independentes de propósito
 * (regra R2 do fornecedor). Não existe, e não pode existir, um `assinar()`
 * que os encadeie: quando o download falha, um método único faria a
 * retentativa refazer a assinatura — que já foi cobrada. Cada passo devolve
 * o identificador que o passo seguinte consome, e quem orquestra (com
 * retentativa POR PASSO e idempotência ancorada no SHA-256 do conteúdo, D52)
 * são as actions, nunca o adapter.
 *
 * Implementações: MockSignatureAdapter (dev, sem credenciais, com tarja de
 * teste) e CertillionSignatureAdapter (produção). A interface é neutra de
 * fornecedor: nenhum símbolo daqui carrega nome de empresa.
 */

export interface CreateAuthLinkRequest {
  /** Identificador do PSC (`/oauth/psc-info`). Enum aberto de propósito. */
  pscName: string;
  redirectUri: string;
  /** Token anti-CSRF gerado por nós; volta intacto no callback. */
  state: string;
  /** Desafio PKCE (S256) — o par do `codeVerifier` guardado por nós. */
  codeChallenge: string;
  /** CPF do médico (quando conhecido) — pré-seleciona a conta no PSC. */
  cpfHint?: string;
  /** Duração PEDIDA da sessão, em segundos. O PSC pode conceder menos (R6). */
  lifetimeSec: number;
}

export interface CompleteAuthRequest {
  /** `code` de uso único recebido no callback. */
  code: string;
  /** O `code_verifier` gerado no início DESTE fluxo. */
  codeVerifier: string;
  /** Mesmo PSC informado no `/authorize`. */
  pscName: string;
  /** IDÊNTICO ao enviado no `/authorize` — a causa nº 1 de `invalid_grant`. */
  redirectUri: string;
}

export interface UploadDocumentRequest {
  pdf: Uint8Array;
  /** Nome descritivo, não exibido ao usuário final. */
  alias?: string;
}

export interface UploadDocumentResult {
  /**
   * Identificador OPACO do documento no servidor do fornecedor. Apesar do
   * nome, não é hash criptográfico do arquivo — não recalcule, persista.
   * Expira em 24–48 h; passado isso o upload precisa ser refeito.
   */
  documentHash: string;
}

export interface RequestSignatureRequest {
  credential: SignatureCredential;
  documentHash: string;
  profile: SignatureProfile;
  alias?: string;
}

export interface RequestSignatureResult {
  /**
   * 🔴 PERSISTIR antes de qualquer outra coisa. É a prova de que a assinatura
   * foi cobrada, e a única forma de baixar o PDF sem pagar de novo.
   */
  transactionId: string;
  signedAt: Date;
}

export interface DownloadDocumentRequest {
  transactionId: string;
}

export interface DownloadDocumentResult {
  signedPdf: Uint8Array;
}

export interface SignaturePort {
  createAuthLink(request: CreateAuthLinkRequest): Promise<{ url: string }>;
  completeAuth(
    request: CompleteAuthRequest,
  ): Promise<{ credential: SignatureCredential }>;
  uploadDocument(request: UploadDocumentRequest): Promise<UploadDocumentResult>;
  requestSignature(
    request: RequestSignatureRequest,
  ): Promise<RequestSignatureResult>;
  downloadDocument(
    request: DownloadDocumentRequest,
  ): Promise<DownloadDocumentResult>;
}
