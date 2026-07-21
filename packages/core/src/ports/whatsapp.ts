import type { WhatsAppInbound, WhatsAppOutbound, WhatsAppSendResult } from "@repo/contracts";

/**
 * WhatsAppPort — canal de mensagens com o paciente.
 *
 * Era `send(message: {to, body}): Promise<void>`, um stub de mão única. Três
 * fatos da Meta obrigaram a ampliar:
 *
 * 1. **Template.** Mensagem iniciada pela clínica cai fora da janela de 24h, e
 *    fora dela texto livre é recusado. `WhatsAppOutbound` é união discriminada
 *    justamente para que o chamador não consiga esquecer disso.
 * 2. **Bidirecional.** O valor da feature está na resposta do paciente, então o
 *    port precisa saber ler o webhook — inclusive verificar a assinatura, que é
 *    responsabilidade do fornecedor e não do domínio.
 * 3. **messageId.** `Promise<void>` descartava o `wamid`, sem o qual não há
 *    como correlacionar callback de status nem descobrir a qual lembrete o
 *    paciente respondeu.
 *
 * Implementações: `MetaWhatsAppAdapter` (Cloud API) e `NoopWhatsAppAdapter`
 * (dev sem credencial — loga e devolve um id sintético).
 */
/**
 * Metade de ENTRADA do canal, isolada da de saída.
 *
 * A separação não é estética: o webhook verifica a assinatura **antes** de
 * saber de qual clínica é a mensagem, e a assinatura usa o app secret, que é
 * global. As credenciais de envio, essas sim, são por tenant.
 */
export interface WhatsAppInboundVerifier {
  /**
   * Verifica a assinatura e normaliza o envelope da Meta.
   *
   * Recebe o corpo **cru**: qualquer parse antes da verificação invalidaria o
   * HMAC. Lança `WhatsAppError` quando a assinatura não confere — o chamador
   * traduz isso no status HTTP adequado.
   */
  parseInbound(input: { rawBody: string; signature: string | null }): Promise<WhatsAppInbound>;
}

export interface WhatsAppPort extends WhatsAppInboundVerifier {
  send(message: WhatsAppOutbound): Promise<WhatsAppSendResult>;
}
