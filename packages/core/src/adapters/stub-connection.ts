import {
  WhatsAppConnectionResultSchema,
  type WhatsAppConnectionResult,
  type WhatsAppSignupStart,
} from "@repo/contracts";
import type { WhatsAppConnectionPort } from "../ports/whatsapp-connection";
import { WhatsAppError } from "../errors";

/**
 * Conexão simulada — desenvolvimento e teste.
 *
 * Permite exercitar a tela, a gravação da conexão, o roteamento por
 * `phone_number_id` e o envio pela conta da clínica **sem contratar BSP nem
 * virar Tech Provider**. Quando o provedor real for escolhido, ele entra como
 * outro adapter e nada mais muda.
 *
 * Os identificadores são derivados do `tenantId` de propósito: precisam ser
 * estáveis entre chamadas (reconectar não pode gerar número novo) e únicos
 * entre clínicas (`phoneNumberId` é chave única e de roteamento).
 */
export class StubWhatsAppConnectionAdapter implements WhatsAppConnectionPort {
  readonly provider = "stub";

  async startSignup(input: { tenantId: string }): Promise<WhatsAppSignupStart> {
    return {
      kind: "stub",
      // Em dev a "autorização" é a própria tela devolvendo um código fixo.
      url: null,
      config: { tenantId: input.tenantId },
    };
  }

  async completeSignup(input: {
    tenantId: string;
    code: string;
  }): Promise<WhatsAppConnectionResult> {
    if (!input.code) {
      throw new WhatsAppError("Código de autorização ausente.");
    }

    return WhatsAppConnectionResultSchema.parse({
      wabaId: `stub-waba-${input.tenantId}`,
      phoneNumberId: `stub-pn-${input.tenantId}`,
      displayPhoneNumber: "+55 11 90000-0000",
      provider: this.provider,
      // Sem custódia definida, não há para onde apontar.
      credentialRef: null,
    });
  }
}
