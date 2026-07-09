import { z } from "zod";
import { IdSchema, TenantIdSchema } from "./common";
import { AppointmentStatusSchema, ApptTypeSchema } from "./enums";

export const DURATIONS_MIN = [15, 20, 30, 45, 60] as const;

export const AppointmentSchema = z.object({
  id: IdSchema,
  tenantId: TenantIdSchema,
  patientId: IdSchema,
  doctorId: IdSchema,
  startsAt: z.date(),
  durationMin: z.number().int(),
  type: ApptTypeSchema,
  status: AppointmentStatusSchema,
  notes: z.string().nullable(),
});
export type Appointment = z.infer<typeof AppointmentSchema>;

const DurationSchema = z
  .number()
  .int()
  .refine((v): v is (typeof DURATIONS_MIN)[number] =>
    (DURATIONS_MIN as readonly number[]).includes(v), "Duração inválida.");

export const CreateAppointmentSchema = z.object({
  patientId: IdSchema,
  doctorId: IdSchema,
  startsAt: z.coerce.date(),
  durationMin: DurationSchema.default(30),
  type: ApptTypeSchema.default("ROTINA"),
  notes: z.string().trim().max(500, "Máximo de 500 caracteres.").optional(),
  // Registro retroativo: consulta no passado pode nascer "Realizada".
  status: AppointmentStatusSchema.optional(),
});
export type CreateAppointmentInput = z.infer<typeof CreateAppointmentSchema>;

export const UpdateAppointmentSchema = CreateAppointmentSchema.extend({
  appointmentId: IdSchema,
  status: AppointmentStatusSchema.optional(),
});
export type UpdateAppointmentInput = z.infer<typeof UpdateAppointmentSchema>;

/** Drag na grade ou "Reagendar": só muda o início (duração preservada). */
export const RescheduleAppointmentSchema = z.object({
  appointmentId: IdSchema,
  startsAt: z.coerce.date(),
});
export type RescheduleAppointmentInput = z.infer<typeof RescheduleAppointmentSchema>;

export const CancelAppointmentSchema = z.object({ appointmentId: IdSchema });
