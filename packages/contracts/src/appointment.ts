import { z } from "zod";
import { IdSchema, TenantIdSchema } from "./common";
import { AppointmentStatusSchema } from "./enums";

export const AppointmentSchema = z.object({
  id: IdSchema,
  tenantId: TenantIdSchema,
  patientId: IdSchema,
  doctorId: IdSchema,
  startsAt: z.date(),
  status: AppointmentStatusSchema,
});
export type Appointment = z.infer<typeof AppointmentSchema>;

export const CreateAppointmentSchema = z.object({
  patientId: IdSchema,
  doctorId: IdSchema,
  startsAt: z.coerce.date(),
});
export type CreateAppointmentInput = z.infer<typeof CreateAppointmentSchema>;
