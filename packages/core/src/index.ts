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

/* Assinatura ICP-Brasil (SPEC-ICP-CERTILLION, sprint 4): o RAIO da falha — de
   que o lote da 4.3 depende para decidir abortar × seguir — e a trava da
   corrida do prontuário (lacuna L1). As duas são decisões PURAS e moram aqui
   porque quem as toma não pode divergir entre a action e a tela. */
export * from "./assinatura/falha";
export * from "./assinatura/trava";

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
export * from "./scribe/failure-message";

/* O assistente (SPEC-ASSISTENTE-IA). A ORDEM de provedores (D128) é pura e vive
   ao lado da escolha do scribe de propósito: as duas são a mesma lição do B7. */
export * from "./assistant/adapter-choice";
export * from "./assistant/build";
export { serializeToolResult, validateToolCall } from "./assistant/tool-call";
// O pacote de conhecimento (D106) e o prefixo congelado do prompt (D107/D125)
export * from "./assistant/knowledge/index";
export * from "./assistant/system-prompt";
export * from "./assistant/horarios";
export * from "./assistant/normalizar-voz";
export * from "./assistant/canarias";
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
  safeErrorForTransport,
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

/*
 * Templates de e-mail transacional. Vieram de `apps/web/lib/email-templates.ts`
 * no sprint 3 do admin: o e-mail "o suporte respondeu" passou a ser disparado
 * pelo módulo compartilhado `@repo/db/support-reply`, que os dois apps chamam.
 * Também exportados em `@repo/core/email` para quem não quer o índice inteiro.
 */
export {
  supportReplyEmail,
  supportTicketOpenedEmail,
  verificationEmail,
  welcomeEmail,
  type EmailContent,
} from "./email/templates";

/* Registro importado (B34) — finalize do upload presignado, testável com storage falso. */
export {
  finalizeImportedUpload,
  type FinalizeImportedInput,
  type FinalizeImportedResult,
} from "./imported/finalize";
