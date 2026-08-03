import { RoleSchema, type Role } from "./enums";

/**
 * Matriz oficial de permissões (docs/overnight/02-regras-de-negocio.md §3.1).
 * FONTE ÚNICA DE VERDADE: o `can()` (server actions/rotas) e os papéis do
 * Better Auth (apps/web/lib/permissions.ts) derivam DAQUI — nunca duplicar.
 *
 * Notas de produto:
 * - ADMIN puro é gestor: lê METADADOS de prontuário (existe, quando), nunca o
 *   conteúdo clínico; não conduz consulta, não emite/assina/baixa documento.
 *   Isso agora é APLICÁVEL POR CÓDIGO (Épico 14): `read_metadata` vs
 *   `read_content`. Antes existia só `read`, e a regra acima era só comentário
 *   — o gestor abria a revisão e via transcrição e prontuário estruturado.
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
 *
 * Suporte (SPEC-WEB-SITE Sprint 4, D45): mesma ideia de leitura em dois níveis.
 * MEDICO e SECRETARIA leem só os chamados que abriram (`read_own`); a gestão lê
 * todos os do tenant (`read_all`). O composto "ADMIN,MEDICO" herda `read_all`
 * pela união do `can()` — não existe (nem deve existir) caso especial para ele.
 */
export const PERMISSION_RESOURCES = {
  patient: ["create", "read", "update", "delete"],
  appointment: ["create", "read", "update", "delete"],
  /**
   * read_metadata: a consulta existe, quando, de quem, em que estado.
   * read_content: transcrição, prontuário estruturado, nota assinada.
   */
  prontuario: ["create", "read_metadata", "read_content", "update", "approve"],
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
  /**
   * Chamado de suporte (D45). Leitura em dois níveis, no mesmo espírito de
   * `prontuario`:
   * - read_own: os chamados que a própria pessoa abriu;
   * - read_all: todos os do tenant (só a gestão).
   * Todo papel abre chamado — `create` não tem exceção.
   */
  support: ["create", "read_own", "read_all"],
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
    // Só metadado: o gestor sabe que a consulta existe, não lê o que foi dito.
    prontuario: ["read_metadata"],
    consent: ["create", "read"],
    // Sem `document` de propósito (decisão 21/07): atestado e receita são
    // conteúdo clínico — baixar o PDF contradizia o read_metadata acima.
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
    // D45: a gestão vê todos os chamados da clínica. Um chamado SOBRE a gestão
    // não pode ser privado da gestão — quem abre sabe que o gestor lê.
    support: ["create", "read_own", "read_all"],
  },
  MEDICO: {
    patient: ["create", "read", "update"],
    // `delete` = cancelar a consulta (decisão 21/07): é fluxo clínico normal,
    // o médico cancela a própria agenda sem depender da recepção.
    appointment: ["create", "read", "update", "delete"],
    prontuario: ["create", "read_metadata", "read_content", "update", "approve"],
    consent: ["create", "read"],
    document: ["create", "read"],
    signature: ["create"],
    share: ["create", "read", "revoke"],
    financeiro: ["read_own"],
    // D45: erra para o lado da privacidade — o médico não vê o que a secretária
    // perguntou, nem o contrário. "ADMIN,MEDICO" ganha read_all pela UNIÃO do
    // can(), sem caso especial aqui.
    support: ["create", "read_own"],
  },
  SECRETARIA: {
    patient: ["create", "read", "update"],
    appointment: ["create", "read", "update", "delete"],
    consent: ["create", "read"],
    financeiro: ["record_income"],
    support: ["create", "read_own"],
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
 * O alvo de uma ação de equipe é o DONO da clínica e quem age NÃO é ele? (B23)
 *
 * Protege o fundador/pagante de outros ADMINs: sem isto, um ADMIN convidado
 * remove ou rebaixa quem criou a clínica. Puro para ser testável e usado igual
 * na remoção e na troca de papel. `ownerUserId` nulo (clínica antiga sem dono
 * carimbado) desliga a proteção — o backfill da migration cobre as existentes.
 */
export function isOwnerProtectedFrom(
  targetUserId: string,
  ownerUserId: string | null | undefined,
  actorUserId: string,
): boolean {
  return !!ownerUserId && targetUserId === ownerUserId && actorUserId !== ownerUserId;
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
