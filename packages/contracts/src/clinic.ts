import { z } from "zod";
import { IdSchema } from "./common";

/** A clínica é o tenant — raiz do isolamento. */
export const ClinicSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  createdAt: z.date(),
});
export type Clinic = z.infer<typeof ClinicSchema>;

export const CreateClinicSchema = z.object({
  name: z.string().min(1).max(200),
});
export type CreateClinicInput = z.infer<typeof CreateClinicSchema>;
