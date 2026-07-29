/**
 * Mensagem ao usuário para uma falha de exportação clínica (B10). Distingue
 * "storage não configurado" (infra faltando → mensagem acionável) de qualquer
 * outra falha (genérica, "tente de novo"). Duck-typed no `code` do DomainError
 * para ser robusto a fronteira de bundle.
 */
export const EXPORT_STORAGE_UNCONFIGURED_MESSAGE =
  "A exportação ainda não está disponível: o armazenamento de arquivos não está configurado neste ambiente. Avise quem administra o sistema.";
export const EXPORT_GENERIC_FAILURE_MESSAGE = "Não foi possível gerar a exportação agora.";

export function exportFailureMessage(error: unknown): string {
  const code = (error as { code?: unknown } | null | undefined)?.code;
  return code === "storage.unconfigured"
    ? EXPORT_STORAGE_UNCONFIGURED_MESSAGE
    : EXPORT_GENERIC_FAILURE_MESSAGE;
}
