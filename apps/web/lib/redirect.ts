/**
 * Sanitiza um destino de redirect vindo de querystring (?redirect=...).
 * Aceita SOMENTE paths internos ("/x"): nada de URLs absolutas, "//host"
 * (protocol-relative) ou esquemas — evita open redirect.
 */
export function safeInternalPath(
  value: string | null | undefined,
): string | null {
  if (!value) return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return null;
  }
  return value;
}
