import { z } from "zod";
import { IdSchema, TenantIdSchema } from "./common";

/** Consentimento do paciente — base legal LGPD. */
export const ConsentSchema = z.object({
  id: IdSchema,
  tenantId: TenantIdSchema,
  patientId: IdSchema,
  termVersion: z.string().min(1),
  givenAt: z.date(),
});
export type Consent = z.infer<typeof ConsentSchema>;

export const GiveConsentSchema = z.object({
  patientId: IdSchema,
  termVersion: z.string().min(1),
});
export type GiveConsentInput = z.infer<typeof GiveConsentSchema>;
