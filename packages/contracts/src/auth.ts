import { z } from "zod";

/**
 * Schemas das telas de autenticação/onboarding (handoff-auth.md).
 * Mensagens em PT-BR — são exibidas direto sob os campos.
 */

const AuthEmailSchema = z
  .string()
  .min(1, "Informe seu e-mail.")
  .email("Informe um e-mail válido.")
  .toLowerCase();

export const LoginSchema = z.object({
  email: AuthEmailSchema,
  password: z.string().min(1, "Informe sua senha."),
  remember: z.boolean().optional(),
});
export type LoginInput = z.infer<typeof LoginSchema>;

export const SignupSchema = z.object({
  name: z.string().min(2, "Informe seu nome."),
  email: AuthEmailSchema,
  password: z.string().min(8, "Mínimo 8 caracteres."),
  // Aceite obrigatório (Épico 7 §3.2): o cadastro só existe com a caixa marcada.
  acceptedTerms: z.boolean().refine((v) => v === true, {
    message: "É preciso aceitar a Política de Privacidade e os Termos para criar a conta.",
  }),
});
export type SignupInput = z.infer<typeof SignupSchema>;

export const ForgotPasswordSchema = z.object({
  email: AuthEmailSchema,
});
export type ForgotPasswordInput = z.infer<typeof ForgotPasswordSchema>;

export const ResetPasswordSchema = z
  .object({
    password: z.string().min(8, "Mínimo 8 caracteres."),
    confirm: z.string().min(1, "Confirme a nova senha."),
  })
  .refine((d) => d.password === d.confirm, {
    path: ["confirm"],
    message: "As senhas não coincidem.",
  });
export type ResetPasswordInput = z.infer<typeof ResetPasswordSchema>;

/** Onboarding: cria a clínica (tenant). Nome até ~80 chars (handoff §edge cases). */
export const CreateClinicOnboardingSchema = z.object({
  name: z
    .string()
    .min(2, "Informe o nome da clínica.")
    .max(80, "Máximo de 80 caracteres."),
  specialty: z.string().max(80, "Máximo de 80 caracteres.").optional(),
});
export type CreateClinicOnboardingInput = z.infer<
  typeof CreateClinicOnboardingSchema
>;
