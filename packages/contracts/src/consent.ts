import { z } from "zod";
import { IdSchema, TenantIdSchema } from "./common";

/**
 * Finalidade do consentimento (LGPD art. 9º: finalidade específica).
 *
 * GRAVACAO ≠ CONTATO_WHATSAPP — consentir a gravação da consulta não é
 * consentir receber mensagem, e vice-versa. `.default("GRAVACAO")` preserva o
 * significado das linhas que já existem (o único fluxo até aqui era gravação).
 */
export const ConsentScopeSchema = z.enum(["GRAVACAO", "CONTATO_WHATSAPP"]);
export type ConsentScope = z.infer<typeof ConsentScopeSchema>;

/** Consentimento do paciente — base legal LGPD. */
export const ConsentSchema = z.object({
  id: IdSchema,
  tenantId: TenantIdSchema,
  patientId: IdSchema,
  scope: ConsentScopeSchema.default("GRAVACAO"),
  termVersion: z.string().min(1),
  givenAt: z.date(),
  /** Revogação (paciente responde "parar" no WhatsApp). */
  revokedAt: z.date().nullable().default(null),
});
export type Consent = z.infer<typeof ConsentSchema>;

export const GiveConsentSchema = z.object({
  patientId: IdSchema,
  termVersion: z.string().min(1),
});
export type GiveConsentInput = z.infer<typeof GiveConsentSchema>;
