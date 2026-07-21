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

// Horário local da clínica (o worker roda em UTC — conversão nunca é implícita)
export * from "./time/sao-paulo";

// Domínio do WhatsApp
export * from "./whatsapp/phone";
export * from "./whatsapp/affirmation";
export * from "./whatsapp/thread-state";
export * from "./whatsapp/conversation";
export * from "./whatsapp/reminder";

// Disponibilidade na agenda (checagem que não existia em nenhuma camada)
export * from "./agenda/availability";

// Domínio do prontuário
export * from "./prontuario/state-machine";
export type { ProntuarioRepository, AuditRepository } from "./prontuario/repository";
export { ProntuarioService, type ProntuarioServiceDeps } from "./prontuario/service";
export {
  processJob,
  type ProcessJobDeps,
  type ProcessJobResult,
} from "./prontuario/process-job";
