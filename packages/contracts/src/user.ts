import { z } from "zod";
import { IdSchema, TenantIdSchema, EmailSchema } from "./common";
import { RoleSchema } from "./enums";

export const UserSchema = z.object({
  id: IdSchema,
  tenantId: TenantIdSchema,
  email: EmailSchema,
  name: z.string().min(1).nullable(),
  role: RoleSchema,
  createdAt: z.date(),
});
export type User = z.infer<typeof UserSchema>;

/** Convite de um usuário para a clínica com um papel. */
export const InviteUserSchema = z.object({
  email: EmailSchema,
  role: RoleSchema,
});
export type InviteUserInput = z.infer<typeof InviteUserSchema>;

/* ── Perfil da própria conta (Épico 20, Bloco 2) ───────────────────────── */

/**
 * Estes schemas descrevem o que a pessoa muda EM SI MESMA. Nenhum deles tem
 * `userId`: o alvo sai sempre da sessão no servidor. Aceitar um id do cliente
 * aqui seria entregar edição de conta alheia de bandeja — mesma régua do
 * Épico 14.
 */

export const UpdateMyNameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Informe o seu nome.")
    .max(120, "Nome até 120 caracteres."),
});
export type UpdateMyNameInput = z.infer<typeof UpdateMyNameSchema>;

/** CRM: pré-requisito para assinar documento. Ex.: "CRM/SP 123456". */
export const UpdateMyCrmSchema = z.object({
  crm: z
    .string()
    .trim()
    .min(4, "Informe o CRM completo (ex.: CRM/SP 123456).")
    .max(20, "CRM até 20 caracteres."),
});
export type UpdateMyCrmInput = z.infer<typeof UpdateMyCrmSchema>;

/**
 * Troca de senha. A senha atual é OBRIGATÓRIA: sem ela, quem pegasse uma
 * sessão aberta trocaria a senha e tomaria a conta. Quem valida o hash é o
 * Better Auth (`auth.api.changePassword`); nada de comparação à mão.
 * Mínimo de 8 alinhado ao padrão do Better Auth.
 */
export const ChangeMyPasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Informe a senha atual."),
    newPassword: z
      .string()
      .min(8, "A nova senha precisa de pelo menos 8 caracteres.")
      .max(128, "Senha até 128 caracteres."),
    confirmPassword: z.string(),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    message: "As senhas não coincidem.",
    path: ["confirmPassword"],
  })
  .refine((v) => v.newPassword !== v.currentPassword, {
    message: "A nova senha precisa ser diferente da atual.",
    path: ["newPassword"],
  });
export type ChangeMyPasswordInput = z.infer<typeof ChangeMyPasswordSchema>;

/**
 * Pedido de troca de e-mail. É PEDIDO, não troca: o e-mail é identidade de
 * login e está ligado a verificação e a convites, então nada muda antes de
 * alguém clicar no link de confirmação enviado ao e-mail ATUAL.
 */
export const RequestEmailChangeSchema = z.object({
  newEmail: z
    .string()
    .trim()
    .min(1, "Informe o novo e-mail.")
    .email("Informe um e-mail válido.")
    .max(160, "E-mail até 160 caracteres.")
    .toLowerCase(),
});
export type RequestEmailChangeInput = z.infer<typeof RequestEmailChangeSchema>;

/**
 * Contexto de tenant resolvido a partir da sessão do Better Auth e injetado
 * em toda chamada de domínio. É o que alimenta o `app.current_tenant` do RLS.
 */
export const TenantContextSchema = z.object({
  tenantId: TenantIdSchema,
  userId: IdSchema,
  role: RoleSchema,
});
export type TenantContext = z.infer<typeof TenantContextSchema>;
