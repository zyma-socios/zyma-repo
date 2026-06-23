import { z } from "zod";
import { IdSchema, TenantIdSchema } from "./common";

export const PatientSchema = z.object({
  id: IdSchema,
  tenantId: TenantIdSchema,
  name: z.string().min(1),
  birthDate: z.date().nullable(),
  createdAt: z.date(),
});
export type Patient = z.infer<typeof PatientSchema>;

export const CreatePatientSchema = z.object({
  name: z.string().min(1).max(200),
  birthDate: z.coerce.date().nullable().optional(),
});
export type CreatePatientInput = z.infer<typeof CreatePatientSchema>;
