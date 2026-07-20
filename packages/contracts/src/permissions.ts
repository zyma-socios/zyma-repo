import { RoleSchema, type Role } from "./enums";

/**
 * Matriz oficial de permissões (docs/overnight/02-regras-de-negocio.md §3.1).
 * FONTE ÚNICA DE VERDADE: o `can()` (server actions/rotas) e os papéis do
 * Better Auth (apps/web/lib/permissions.ts) derivam DAQUI — nunca duplicar.
 *
 * Notas de produto:
 * - ADMIN puro é gestor: lê METADADOS de prontuário (existe, quando), nunca o
 *   conteúdo clínico; não conduz consulta, não emite/assina documento.
 * - Papel composto "ADMIN,MEDICO" (fundador médico) une as permissões.
 * - SECRETARIA lança pagamento no financeiro (decisão 20/07), sem agregados.
 */
export const PERMISSION_RESOURCES = {
  patient: ["create", "read", "update", "delete"],
  appointment: ["create", "read", "update", "delete"],
  prontuario: ["create", "read", "update", "approve"],
  consent: ["create", "read"],
  document: ["create", "read"],
  signature: ["create"],
  share: ["create", "revoke"],
  team: ["create", "read", "update", "delete"],
  billing: ["manage"],
  financeiro: ["read", "record", "manage"],
  patientStage: ["manage"],
} as const;

export type Resource = keyof typeof PERMISSION_RESOURCES;
export type ActionOf<R extends Resource> =
  (typeof PERMISSION_RESOURCES)[R][number];

export const ROLE_GRANTS: {
  [K in Role]: { [R in Resource]?: readonly ActionOf<R>[] };
} = {
  ADMIN: {
    patient: ["create", "read", "update", "delete"],
    appointment: ["create", "read", "update", "delete"],
    prontuario: ["read"],
    consent: ["create", "read"],
    document: ["read"],
    team: ["create", "read", "update", "delete"],
    billing: ["manage"],
    financeiro: ["read", "record", "manage"],
    patientStage: ["manage"],
  },
  MEDICO: {
    patient: ["create", "read", "update"],
    appointment: ["create", "read", "update"],
    prontuario: ["create", "read", "update", "approve"],
    consent: ["create", "read"],
    document: ["create", "read"],
    signature: ["create"],
    share: ["create", "revoke"],
    financeiro: ["read"],
  },
  SECRETARIA: {
    patient: ["create", "read", "update"],
    appointment: ["create", "read", "update", "delete"],
    consent: ["create", "read"],
    financeiro: ["record"],
  },
};

/**
 * Papéis válidos de um `member.role` cru (CSV do Better Auth, ex.
 * "ADMIN,MEDICO"). Segmentos desconhecidos são ignorados (menor privilégio).
 */
export function parseMemberRoles(memberRole: string): Role[] {
  return memberRole
    .split(",")
    .map((r) => RoleSchema.safeParse(r.trim()))
    .filter((r) => r.success)
    .map((r) => r.data);
}

/**
 * Checagem central de permissão. Considera TODOS os segmentos do papel
 * composto — basta um papel conceder. String vazia/desconhecida nega tudo.
 */
export function can<R extends Resource>(
  memberRole: string,
  resource: R,
  action: ActionOf<R>,
): boolean {
  return parseMemberRoles(memberRole).some((role) => {
    const granted = ROLE_GRANTS[role][resource] as
      | readonly string[]
      | undefined;
    return granted?.includes(action) ?? false;
  });
}
