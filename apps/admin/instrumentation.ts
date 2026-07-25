import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/observability";

/**
 * Boot do servidor do apps/admin.
 *
 * `register()` roda uma vez quando o servidor sobe — é o ponto certo para o
 * fail-fast de env: se faltar uma variável obrigatória, o processo aborta aqui,
 * no boot, e não no meio de uma request. Não roda durante `next build`, então o
 * build passa mesmo numa máquina sem segredos.
 */
export async function register() {
  // Validação de env ANTES de qualquer outra coisa: sem as envs obrigatórias, o
  // app não tem por que subir. O import é dinâmico para o build nunca avaliá-lo.
  const { validateAdminEnv } = await import("@/lib/env");
  validateAdminEnv();

  // Sem DSN, nada é enviado e o app sobe igual.
  const options = sentryOptions();
  if (!options.dsn) return;
  if (process.env.NEXT_RUNTIME === "nodejs" || process.env.NEXT_RUNTIME === "edge") {
    Sentry.init(options);
  }
}

export const onRequestError = Sentry.captureRequestError;
