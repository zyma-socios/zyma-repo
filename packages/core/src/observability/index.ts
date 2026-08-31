/**
 * Observabilidade (Épico 24) — logger e política do Sentry.
 *
 * Subpath separado do índice raiz porque isto é código PURO: sem Prisma, sem
 * Stripe, sem AWS SDK. O site institucional importa daqui sem arrastar meio
 * SDK da AWS para dentro de uma landing page.
 */
export {
  Logger,
  createLogger,
  type LogLevel,
  type LogFields,
  type LogSink,
  type LoggerOptions,
} from "./logger";
export {
  REDACTED,
  SAFE_CONTEXT_KEYS,
  safeErrorForTransport,
  scrubContext,
  scrubError,
  scrubText,
} from "./scrub";
export {
  baseSentryOptions,
  scrubSentryEvent,
  scrubSentrySpan,
  type BaseSentryOptions,
  type SentryEventLike,
} from "./sentry-options";
