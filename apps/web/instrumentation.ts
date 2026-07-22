import * as Sentry from "@sentry/nextjs";
import { sentryOptions, tracesSampler } from "@/lib/observability";

/**
 * Instrumentação do servidor (Épico 24, Bloco 1).
 *
 * Roda uma vez por processo, antes de qualquer request. `runtime` distingue
 * Node (rotas, actions, workers) de Edge (middleware) — o SDK é o mesmo, a
 * inicialização não.
 *
 * Sem `NEXT_PUBLIC_SENTRY_DSN` nada é enviado e o app sobe igual: o produto
 * tem que rodar em qualquer máquina, sem conta em serviço nenhum.
 */
export async function register() {
  const options = sentryOptions();
  if (!options.dsn) return;

  if (process.env.NEXT_RUNTIME === "nodejs" || process.env.NEXT_RUNTIME === "edge") {
    Sentry.init({ ...options, tracesSampler });
  }
}

/**
 * Erros de request do servidor (App Router). Sem isto, exceção em Server
 * Component e Server Action vira 500 e some.
 */
export const onRequestError = Sentry.captureRequestError;
