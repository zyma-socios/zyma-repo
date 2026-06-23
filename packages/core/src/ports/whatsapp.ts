import type { WhatsAppMessage } from "@repo/contracts";

/**
 * WhatsAppPort — mensagens. Placeholder; entra pós-MVP. Contrato definido para
 * o domínio não acoplar ao fornecedor (Meta Cloud API, Twilio, etc.).
 */
export interface WhatsAppPort {
  send(message: WhatsAppMessage): Promise<void>;
}
