import { createAccessControl } from "better-auth/plugins/access";
import { adminAc, defaultStatements } from "better-auth/plugins/organization/access";

/**
 * Controle de acesso (RBAC) da clínica. Espalhamos `defaultStatements` para
 * manter as permissões nativas de organização (membros/convites) e somamos os
 * recursos do domínio. Estes mesmos `ac`/`roles` vão no servidor (lib/auth.ts)
 * E no cliente (lib/auth-client.ts) — precisam ser idênticos.
 */
export const statement = {
  ...defaultStatements,
  patient: ["create", "read", "update", "delete"],
  appointment: ["create", "read", "update", "delete"],
  prontuario: ["create", "read", "update", "approve"],
  consent: ["create", "read"],
} as const;

export const ac = createAccessControl(statement);

/** ADMIN: controle total da clínica + poderes nativos de admin de organização. */
export const ADMIN = ac.newRole({
  ...adminAc.statements,
  patient: ["create", "read", "update", "delete"],
  appointment: ["create", "read", "update", "delete"],
  prontuario: ["create", "read", "update", "approve"],
  consent: ["create", "read"],
});

/** MEDICO: dados clínicos e aprovação do prontuário. Sem gestão administrativa. */
export const MEDICO = ac.newRole({
  patient: ["read", "update"],
  appointment: ["create", "read", "update"],
  prontuario: ["create", "read", "update", "approve"],
  consent: ["create", "read"],
});

/** SECRETARIA: agenda e cadastro de pacientes. Não acessa/aprova prontuário. */
export const SECRETARIA = ac.newRole({
  patient: ["create", "read", "update"],
  appointment: ["create", "read", "update", "delete"],
  consent: ["create", "read"],
});

export const roles = { ADMIN, MEDICO, SECRETARIA };
