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
