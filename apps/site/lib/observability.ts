import { baseSentryOptions, type BaseSentryOptions } from "@repo/core/observability";

/**
 * Observabilidade do site institucional (Épico 24).
 *
 * Mais enxuto que o do app de propósito: aqui não há PHI nem sessão, só
 * páginas públicas e o formulário de contato. O que importa enxergar é o
 * formulário falhando calado — que é receita entrando pela porta e batendo
 * numa porta fechada.
 */
export function sentryOptions(): BaseSentryOptions {
  return baseSentryOptions({
    dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
    environment: process.env.VERCEL_ENV || process.env.NODE_ENV || "development",
    release:
      process.env.ZYMA_RELEASE || process.env.VERCEL_GIT_COMMIT_SHA || undefined,
    tracesSampleRate: 0.02,
  });
}
