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
 *
 * Financeiro v2 (Épico 12, §5.2): ações granulares do ledger.
 * - read_all: vê tudo (agregados, despesas, repasses de todos).
 * - read_own: profissional vê as próprias receitas + o próprio repasse.
 * - record_income: lança/edita/baixa recebimentos (recepção).
 * - manage_expenses: contas a pagar, transferências, fechamento de repasse.
 * - manage_settings: contas, categorias, regras de repasse, taxas, preços.
 * As ações v1 (read/record/manage) foram REMOVIDAS no Épico 14 — nenhum código
 * de produção as usava (dívida do Épico 12).
 */
export const PERMISSION_RESOURCES = {
  patient: ["create", "read", "update", "delete"],
  appointment: ["create", "read", "update", "delete"],
  prontuario: ["create", "read", "update", "approve"],
  consent: ["create", "read"],
  document: ["create", "read"],
  signature: ["create"],
  share: ["create", "read", "revoke"],
  team: ["create", "read", "update", "delete"],
  billing: ["manage"],
  financeiro: [
    "read_all",
    "read_own",
    "record_income",
    "manage_expenses",
    "manage_settings",
  ],
  patientStage: ["manage"],
  /** Trilha de auditoria — quem pode LER o log (não existe escrita por papel). */
  auditLog: ["read"],
  /** Dados da clínica (nome, perfil/metadata). Antes era `role.includes("ADMIN")` ad-hoc. */
  organization: ["update"],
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
    financeiro: [
      "read_all",
      "read_own",
      "record_income",
      "manage_expenses",
      "manage_settings",
    ],
    patientStage: ["manage"],
    auditLog: ["read"],
    organization: ["update"],
  },
  MEDICO: {
    patient: ["create", "read", "update"],
    appointment: ["create", "read", "update"],
    prontuario: ["create", "read", "update", "approve"],
    consent: ["create", "read"],
    document: ["create", "read"],
    signature: ["create"],
    share: ["create", "read", "revoke"],
    financeiro: ["read_own"],
  },
  SECRETARIA: {
    patient: ["create", "read", "update"],
    appointment: ["create", "read", "update", "delete"],
    consent: ["create", "read"],
    financeiro: ["record_income"],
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
 * O rebaixamento deixaria a clínica SEM ninguém na gestão? (Épico 14, Bloco 3.)
 *
 * Pura de propósito: a regra vive aqui para ser testável e para usar o MESMO
 * parser do `can()`. O guard do Better Auth faz `role.split(",").includes(...)`
 * sem `.trim()`, então um papel gravado como "MEDICO, ADMIN" não conta como
 * ADMIN para ele — mas conta para nós. Sem esta checagem própria, esse
 * descompasso vira lockout real da clínica.
 */
export function removesLastAdmin(
  currentRole: string,
  nextRole: string,
  adminCount: number,
): boolean {
  const wasAdmin = parseMemberRoles(currentRole).includes("ADMIN");
  const willBeAdmin = parseMemberRoles(nextRole).includes("ADMIN");
  return wasAdmin && !willBeAdmin && adminCount <= 1;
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
