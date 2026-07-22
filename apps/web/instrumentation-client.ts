import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/observability";

/**
 * Instrumentação do NAVEGADOR (Épico 24, Bloco 1).
 *
 * O `beforeSend` de `@repo/core` roda aqui também — no cliente ele importa
 * ainda mais, porque é onde o dado do paciente está na tela.
 *
 * `replaysSessionSampleRate` NÃO é ligado, e é uma decisão: Session Replay
 * grava a tela, e a tela deste app tem prontuário. Mesmo com máscara, é a
 * ferramenta com maior chance de vazar PHI do catálogo inteiro do Sentry.
 */
const options = sentryOptions();
if (options.dsn) {
  Sentry.init({
    ...options,
    // Erro do cliente é mais barato de amostrar que trace, mas o volume vem
    // de extensão de navegador e rede ruim — nada disso é bug nosso.
    tracesSampleRate: 0,
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
