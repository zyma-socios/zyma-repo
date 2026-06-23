import type { SignatureRequest, SignatureResult, WhatsAppMessage } from "@repo/contracts";
import type { SignaturePort } from "../ports/signature";
import type { WhatsAppPort } from "../ports/whatsapp";

/**
 * Implementação placeholder do SignaturePort (MVP). A integração real
 * (ICP-Brasil) substitui esta classe sem tocar no resto do domínio.
 */
export class NoopSignatureAdapter implements SignaturePort {
  async sign(request: SignatureRequest): Promise<SignatureResult> {
    return {
      provider: "noop",
      signatureId: `noop_${request.payloadHash.slice(0, 16)}`,
      signedAt: new Date(),
    };
  }
}

/**
 * Implementação placeholder do WhatsAppPort (pós-MVP). Loga e descarta.
 */
export class NoopWhatsAppAdapter implements WhatsAppPort {
  async send(message: WhatsAppMessage): Promise<void> {
    console.info(`[whatsapp:noop] → ${message.to}: ${message.body}`);
  }
}
