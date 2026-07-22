import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/observability";

/** Servidor do site. Sem DSN, nada é enviado e o site sobe igual. */
export async function register() {
  const options = sentryOptions();
  if (!options.dsn) return;
  if (process.env.NEXT_RUNTIME === "nodejs" || process.env.NEXT_RUNTIME === "edge") {
    Sentry.init(options);
  }
}

export const onRequestError = Sentry.captureRequestError;
