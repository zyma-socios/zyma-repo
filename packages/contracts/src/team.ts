import { z } from "zod";

/**
 * Equipe da clínica (convites e papéis) — Épico 1.
 * O papel de um membro pode ser composto ("ADMIN,MEDICO" — fundador médico);
 * os valores aqui são as combinações OFERECIDAS na UI, não tudo que o banco
 * aceita (o Better Auth guarda CSV livre de papéis válidos).
 */
export const TeamRoleSchema = z.enum([
  "MEDICO",
  "SECRETARIA",
  "ADMIN",
  "ADMIN,MEDICO",
]);
export type TeamRole = z.infer<typeof TeamRoleSchema>;

// Labels OFICIAIS por função, sem gênero (02-regras §6-bis, decisão 20/07).
// Os códigos internos (enums/banco) não mudam.
export const TEAM_ROLE_LABEL: Record<TeamRole, string> = {
  MEDICO: "Profissional de saúde",
  SECRETARIA: "Recepção",
  ADMIN: "Gestão",
  "ADMIN,MEDICO": "Gestão + Profissional de saúde",
};

/** Rótulo amigável de um `member.role` cru (qualquer combinação CSV). */
export function memberRoleLabel(memberRole: string): string {
  const parsed = TeamRoleSchema.safeParse(memberRole);
  if (parsed.success) return TEAM_ROLE_LABEL[parsed.data];
  return memberRole
    .split(",")
    .map((r) => TEAM_ROLE_LABEL[r.trim() as TeamRole] ?? r.trim())
    .join(" + ");
}

export const InviteMemberSchema = z.object({
  email: z
    .string()
    .min(1, "Informe o e-mail.")
    .email("Informe um e-mail válido.")
    .toLowerCase(),
  role: TeamRoleSchema,
});
export type InviteMemberInput = z.infer<typeof InviteMemberSchema>;

export const UpdateMemberRoleSchema = z.object({
  memberId: z.string().min(1),
  role: TeamRoleSchema,
});
export type UpdateMemberRoleInput = z.infer<typeof UpdateMemberRoleSchema>;

/* ── Onboarding: perfil da conta (§3.0 das regras de negócio) ──────────── */

export const ClinicProfileSchema = z.enum(["CONSULTORIO", "CLINICA"]);
export type ClinicProfile = z.infer<typeof ClinicProfileSchema>;

export const CLINIC_PROFILE_LABEL: Record<ClinicProfile, string> = {
  CONSULTORIO: "Consultório próprio",
  CLINICA: "Clínica com equipe",
};

/**
 * Conclui o onboarding definindo perfil + papel do criador. `atende` = o
 * criador também atende como médico(a) (sempre true para CONSULTORIO).
 * CRM: obrigatório quando o criador recebe MEDICO e ainda não tem um salvo —
 * a action valida contra o banco (aqui é opcional para permitir o pré-salvo).
 */
export const CompleteOnboardingProfileSchema = z.object({
  organizationId: z.string().min(1),
  perfil: ClinicProfileSchema,
  atende: z.boolean(),
  crm: z
    .string()
    .trim()
    .max(20, "CRM até 20 caracteres.")
    .optional()
    .or(z.literal("").transform(() => undefined)),
});
export type CompleteOnboardingProfileInput = z.infer<
  typeof CompleteOnboardingProfileSchema
>;
