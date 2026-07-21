import type { WhatsAppCredentials } from "@repo/contracts";

/**
 * WhatsAppCredentialsPort — de qual conta a clínica manda mensagem.
 *
 * Existe para separar **quem é a credencial** de **como ela é guardada**. Hoje
 * nenhuma credencial de clínica é persistida: a custódia do segredo (KMS,
 * cifra na aplicação ou custódia pelo BSP) é decisão pendente do Yan, e este
 * port é o ponto onde essa decisão entra depois sem tocar em mais nada.
 *
 * `null` significa "esta clínica não conectou conta própria" — e não é erro: é
 * o caminho de fallback para o número único da Zyma, que a Fase 2.1 entregou e
 * continua sendo o padrão.
 */
export interface WhatsAppCredentialsPort {
  resolve(tenantId: string): Promise<WhatsAppCredentials | null>;
}
