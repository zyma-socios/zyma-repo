import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/observability";

/** Navegador do site. Sem trace: página estática não justifica o custo. */
const options = sentryOptions();
if (options.dsn) {
  Sentry.init({ ...options, tracesSampleRate: 0 });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
