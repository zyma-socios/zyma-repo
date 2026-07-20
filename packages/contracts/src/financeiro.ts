import { z } from "zod";
import { ApptTypeSchema } from "./enums";

/**
 * Financeiro v1 (Épico 6) — honorários por consulta. Sem gateway de
 * pagamento do paciente, sem NFS-e, sem convênio/TISS (fora do escopo).
 * Valores SEMPRE em centavos (Int), BRL only.
 */

export const PaymentStatusSchema = z.enum(["PENDENTE", "PAGO", "ISENTO"]);
export type PaymentStatus = z.infer<typeof PaymentStatusSchema>;

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  PENDENTE: "Pendente",
  PAGO: "Pago",
  ISENTO: "Isento",
};

export const PaymentMethodSchema = z.enum([
  "DINHEIRO",
  "PIX",
  "CARTAO",
  "CONVENIO",
  "OUTRO",
]);
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  DINHEIRO: "Dinheiro",
  PIX: "Pix",
  CARTAO: "Cartão",
  CONVENIO: "Convênio",
  OUTRO: "Outro",
};

/** Preços default por tipo de consulta (Ajustes, ADMIN). null = desligar. */
export const SetClinicPricingSchema = z.object({
  prices: z
    .array(
      z.object({
        apptType: ApptTypeSchema,
        priceCents: z
          .number()
          .int()
          .min(0, "Valor não pode ser negativo.")
          .max(10_000_000, "Valor alto demais.")
          .nullable(),
      }),
    )
    .min(1),
});
export type SetClinicPricingInput = z.infer<typeof SetClinicPricingSchema>;

/**
 * Lançamento/edição do honorário de uma consulta.
 * Coerências: PAGO exige método (paidAt default = agora); ISENTO zera valor
 * e método; PENDENTE limpa paidAt.
 */
export const RecordPaymentSchema = z
  .object({
    appointmentId: z.string().min(1),
    status: PaymentStatusSchema,
    method: PaymentMethodSchema.optional(),
    priceCents: z.number().int().min(0).max(10_000_000).optional(),
    paidAtISO: z
      .string()
      .refine((v) => !Number.isNaN(Date.parse(v)), "Data inválida.")
      .optional(),
    notes: z.string().trim().max(300).optional(),
  })
  .refine((d) => d.status !== "PAGO" || !!d.method, {
    path: ["method"],
    message: "Informe como foi pago.",
  });
export type RecordPaymentInput = z.infer<typeof RecordPaymentSchema>;

/** Filtros da página /financeiro (estado na URL; default = mês corrente). */
export const FinanceFilterSchema = z.object({
  de: z.string().optional(),
  ate: z.string().optional(),
  medico: z.string().optional(),
  status: PaymentStatusSchema.optional(),
  metodo: PaymentMethodSchema.optional(),
});
export type FinanceFilterInput = z.infer<typeof FinanceFilterSchema>;
