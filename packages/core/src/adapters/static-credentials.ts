import { WhatsAppCredentialsSchema, type WhatsAppCredentials } from "@repo/contracts";
import type { WhatsAppCredentialsPort } from "../ports/whatsapp-credentials";

/**
 * Credenciais vindas de um mapa em memória — desenvolvimento e teste.
 *
 * Serve para exercitar o caminho multi-tenant inteiro (duas clínicas, duas
 * contas) sem banco, sem provedor contratado e sem nenhum segredo persistido.
 *
 * **Não é o mecanismo de produção.** Em produção a credencial vem de onde o
 * Yan decidir (KMS, cifra na aplicação ou custódia do BSP) — este adapter
 * existe justamente para que essa decisão não bloqueie o resto.
 */
export class StaticWhatsAppCredentialsAdapter implements WhatsAppCredentialsPort {
  private readonly byTenant: Map<string, WhatsAppCredentials>;

  constructor(entries: Record<string, WhatsAppCredentials> = {}) {
    this.byTenant = new Map(
      // Valida na construção: credencial malformada falha aqui e não na hora
      // de mandar mensagem para um paciente.
      Object.entries(entries).map(([tenantId, credentials]) => [
        tenantId,
        WhatsAppCredentialsSchema.parse(credentials),
      ]),
    );
  }

  async resolve(tenantId: string): Promise<WhatsAppCredentials | null> {
    return this.byTenant.get(tenantId) ?? null;
  }
}

/** Nunca resolve nada — toda clínica cai no fallback do número único. */
export class NoWhatsAppCredentialsAdapter implements WhatsAppCredentialsPort {
  async resolve(tenantId: string): Promise<WhatsAppCredentials | null> {
    void tenantId;
    return null;
  }
}
