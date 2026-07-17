import { z } from "zod";
import { IdSchema, TenantIdSchema } from "./common";

/**
 * Ações auditáveis (trilha LGPD). Lista aberta, mas tipamos as conhecidas
 * para evitar strings soltas e divergência entre produtores.
 */
export const AuditActionSchema = z.enum([
  "consent.given",
  "consent.revoked",
  "patient.created",
  "appointment.created",
  "consultation.started",
  "draft.created",
  "draft.transitioned",
  "draft.approved",
  "draft.failed",
  "entry.created",
  "transcript.saved",
  "draft.edited",
  "prontuario.viewed",
  "user.invited",
  "user.login",
  "session.transitioned",
  "document.issued",
  "share.created",
  "share.revoked",
  "share.accessed",
  "checkout.created",
  "billing.portal_opened",
  "subscription.updated",
  "subscription.quantity_synced",
]);
export type AuditAction = z.infer<typeof AuditActionSchema>;

export const AuditLogSchema = z.object({
  id: IdSchema,
  tenantId: TenantIdSchema,
  userId: IdSchema.nullable(),
  action: z.string(),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.date(),
});
export type AuditLog = z.infer<typeof AuditLogSchema>;

export const RecordAuditSchema = z.object({
  action: AuditActionSchema,
  userId: IdSchema.optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export type RecordAuditInput = z.infer<typeof RecordAuditSchema>;
