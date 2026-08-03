/**
 * @repo/core — Lógica de negócio AGNÓSTICA (sem Next, sem React).
 *
 * Reaproveitável pelo app web e pelo futuro mobile (Expo). Define os ports de
 * integração (interfaces), os adapters reais (Deepgram/Anthropic/S3), a máquina
 * de estados do prontuário e o ProntuarioService que o worker do JV consome.
 */
export * from "./errors";

// Ports (interfaces) + adapters (implementações)
export * from "./ports/index";
export * from "./adapters/index";

// Domínio do financeiro v2 (fluxo de caixa, parcelas, recorrência, repasse)
export * from "./finance/index";

// Regra de acesso a dado clínico (docs/REGRA-ACESSO-DADO-CLINICO.md)
export * from "./clinical/access";
export * from "./clinical/export-failure";

// Domínio dos encontros (Épico 29): tipo, documento permitido e uso de IA
export * from "./encounter/rules";

// Domínio do estoque (Épico 31): saldo derivado, baixa e custo
export * from "./estoque/stock";

// Horário local da clínica (o worker roda em UTC — conversão nunca é implícita)
export * from "./time/sao-paulo";
export * from "./time/clinic-date";

// Domínio do WhatsApp (Fase 2 — lembretes)
export * from "./whatsapp/phone";
export * from "./whatsapp/affirmation";
export * from "./whatsapp/thread-state";
export * from "./whatsapp/conversation";
export * from "./whatsapp/reminder";

// Disponibilidade na agenda (checagem que não existia em nenhuma camada)
export * from "./agenda/availability";

// Domínio do prontuário
export * from "./prontuario/state-machine";
// Trava de 30 min (edição vs adendo) e política de cancelamento (Épico 30)
export * from "./prontuario/lock";
// Composição da anamnese dirigida nos campos canônicos (Épico 30)
export * from "./prontuario/anamnese";
// Concatenação de extrações por lote do prontuário importado (Sprint 2, 2.2)
export * from "./prontuario/merge-extraction";
export type { ProntuarioRepository, AuditRepository } from "./prontuario/repository";
export { ProntuarioService, type ProntuarioServiceDeps } from "./prontuario/service";
export {
  processJob,
  type ProcessJobDeps,
  type ProcessJobResult,
} from "./prontuario/process-job";
// Escolha de adapter do scribe (decisão pura, testável — B7/B8)
export * from "./scribe/adapter-choice";
// Nível do microfone (medidor de gravação — B13)
export * from "./scribe/mic-level";

/* Observabilidade (Épico 24) — logger com scrubbing de PHI/segredo na fonte. */
export {
  Logger,
  createLogger,
  type LogLevel,
  type LogFields,
  type LogSink,
  type LoggerOptions,
} from "./observability/logger";
export {
  REDACTED,
  SAFE_CONTEXT_KEYS,
  scrubContext,
  scrubError,
  scrubText,
} from "./observability/scrub";
export {
  baseSentryOptions,
  scrubSentryEvent,
  scrubSentrySpan,
  type BaseSentryOptions,
  type SentryEventLike,
} from "./observability/sentry-options";

/* FHIR R4 (Épico 27) — serializador do export clínico. NÃO é RNDS. */
export {
  toFhirBundle,
  type FhirBundle,
  type FhirResource,
  type FhirReference,
  type FhirCodeableConcept,
} from "./fhir/bundle";

/* Suporte (Sprint 4, 4.3) — agrupamento, backoff e prazo do aviso de resposta. */
export * from "./support/reply-delivery";

/* Registro importado (B34) — finalize do upload presignado, testável com storage falso. */
export {
  finalizeImportedUpload,
  type FinalizeImportedInput,
  type FinalizeImportedResult,
} from "./imported/finalize";
