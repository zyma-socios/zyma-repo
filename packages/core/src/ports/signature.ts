import type { SignatureRequest, SignatureResult } from "@repo/contracts";

/**
 * SignaturePort — assinatura do prontuário. Placeholder no MVP; a integração
 * real (ICP-Brasil) entra depois. Mantemos a interface definida para o resto
 * do domínio já depender do contrato, não do fornecedor.
 */
export interface SignaturePort {
  sign(request: SignatureRequest): Promise<SignatureResult>;
}
