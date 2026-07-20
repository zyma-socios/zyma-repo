import { createAccessControl } from "better-auth/plugins/access";
import { adminAc, defaultStatements } from "better-auth/plugins/organization/access";
import { PERMISSION_RESOURCES, ROLE_GRANTS } from "@repo/contracts";

/**
 * Controle de acesso (RBAC) da clínica. A matriz de domínio vive em
 * `@repo/contracts` (permissions.ts — fonte única, testada); aqui só somamos
 * os `defaultStatements` do organization plugin (membros/convites) e montamos
 * os papéis do Better Auth. Estes mesmos `ac`/`roles` vão no servidor
 * (lib/auth.ts) E no cliente (lib/auth-client.ts) — precisam ser idênticos.
 *
 * Enforcement de domínio nas actions/rotas: `can(ctx.memberRole, recurso,
 * ação)` de `@repo/contracts` — nunca checagem ad-hoc de papel.
 */
export const statement = {
  ...defaultStatements,
  ...PERMISSION_RESOURCES,
} as const;

export const ac = createAccessControl(statement);

/** ADMIN: gestão da clínica (equipe, billing) + poderes nativos de organização. */
export const ADMIN = ac.newRole({
  ...adminAc.statements,
  ...ROLE_GRANTS.ADMIN,
});

/** MEDICO: dados clínicos, aprovação, documentos, assinatura e compartilhamento. */
export const MEDICO = ac.newRole({ ...ROLE_GRANTS.MEDICO });

/** SECRETARIA: agenda, cadastro de pacientes e lançamento de pagamento. */
export const SECRETARIA = ac.newRole({ ...ROLE_GRANTS.SECRETARIA });

export const roles = { ADMIN, MEDICO, SECRETARIA };
