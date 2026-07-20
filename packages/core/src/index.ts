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

// Domínio do prontuário
export * from "./prontuario/state-machine";
export type { ProntuarioRepository, AuditRepository } from "./prontuario/repository";
export { ProntuarioService, type ProntuarioServiceDeps } from "./prontuario/service";
export {
  processJob,
  type ProcessJobDeps,
  type ProcessJobResult,
} from "./prontuario/process-job";
