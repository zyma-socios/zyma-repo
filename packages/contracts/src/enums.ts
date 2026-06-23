import { z } from "zod";

/**
 * Papéis RBAC dentro de uma clínica (organização).
 * Espelha o enum `Role` do Prisma e os papéis do Better Auth (organization plugin).
 */
export const RoleSchema = z.enum(["MEDICO", "SECRETARIA", "ADMIN"]);
export type Role = z.infer<typeof RoleSchema>;

/** Estados de uma consulta agendada. */
export const AppointmentStatusSchema = z.enum([
  "AGENDADO",
  "CONFIRMADO",
  "CONCLUIDO",
  "CANCELADO",
]);
export type AppointmentStatus = z.infer<typeof AppointmentStatusSchema>;

/**
 * Máquina de estados do rascunho de prontuário (ProntuarioDraft).
 *
 *   GRAVANDO → TRANSCREVENDO → ESTRUTURANDO → AGUARDANDO_REVISAO → APROVADO
 *
 * Só APROVADO (ação humana do médico) gera o ProntuarioEntry imutável.
 */
export const DraftStateSchema = z.enum([
  "GRAVANDO",
  "TRANSCREVENDO",
  "ESTRUTURANDO",
  "AGUARDANDO_REVISAO",
  "APROVADO",
]);
export type DraftState = z.infer<typeof DraftStateSchema>;

/**
 * Transições válidas da máquina de estados. A chave é o estado de origem;
 * o valor é a lista de estados de destino permitidos. Usado em
 * `@repo/core` para validar transições antes de persistir.
 */
export const DRAFT_STATE_TRANSITIONS: Readonly<Record<DraftState, readonly DraftState[]>> = {
  GRAVANDO: ["TRANSCREVENDO"],
  TRANSCREVENDO: ["ESTRUTURANDO"],
  ESTRUTURANDO: ["AGUARDANDO_REVISAO"],
  AGUARDANDO_REVISAO: ["APROVADO"],
  APROVADO: [], // estado terminal: gera ProntuarioEntry imutável
} as const;
