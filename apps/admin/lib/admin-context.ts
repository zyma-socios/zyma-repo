import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { adminAuth } from "./admin-auth";

/**
 * Fonte da identidade do Admin — o `requireAppContext` equivalente do Admin
 * (Feature 3.1 / apoio à 3.3).
 *
 * Resolve a sessão da instância Better Auth do Admin (`adminAuth`) no servidor,
 * a partir dos headers da request. É daqui que sai o `adminUserId` que toda
 * gravação de auditoria (`recordAdminAudit`) precisa carregar — sem identidade
 * resolvida, não há como auditar, e sem auditoria não há leitura (US4).
 *
 * Não importa `@repo/db`: lê a sessão via `adminAuth.api.getSession`, não pelo
 * Prisma direto — por isso fica FORA da allowlist do guard sem precisar de
 * exceção.
 *
 * Fail-closed em duas frentes:
 *   1. Sem sessão válida → `redirect("/login")` (nunca segue sem sessão).
 *   2. F1-gate (abaixo) → sessão de conta SEM 2FA é barrada.
 */

export interface AdminContext {
  adminUserId: string;
  adminUser: {
    id: string;
    email: string;
    name: string | null;
    twoFactorEnabled: boolean;
  };
}

/**
 * Exige uma sessão de Admin válida e com segundo fator, e devolve a identidade.
 *
 * ── F1-gate (docs/specs/SEGURANCA-ADMIN.md, condição de DoD do Sprint 3) ──
 *
 * O provisionamento de conta pode, num caminho de falha (F1), deixar um
 * `AdminUser` SEM 2FA; e o catch-all do Better Auth expõe `/two-factor/disable`
 * (F4). Em ambos, uma conta sem `twoFactorEnabled` logaria só com senha — o
 * segundo fator viraria opcional na prática. Este gate fecha isso NO SERVIDOR:
 * `twoFactorEnabled !== true` é barrado, fail-closed (`if (!has2FA) barra`),
 * sem confiar em o login ter exigido o TOTP.
 *
 * O destino é `/login`: a conta sem 2FA não avança para nenhuma tela/action do
 * Admin. Regularizar o 2FA é um passo de provisionamento (fora do runtime),
 * não um fluxo exposto aqui.
 */
export async function requireAdminContext(): Promise<AdminContext> {
  const session = await adminAuth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");

  const user = session.user;

  // F1-gate: reexige o segundo fator no servidor. `=== true` trata boolean,
  // null e undefined de uma vez — qualquer coisa que não seja `true` é barrada.
  const has2FA = user.twoFactorEnabled === true;
  if (!has2FA) redirect("/login");

  return {
    adminUserId: user.id,
    adminUser: {
      id: user.id,
      email: user.email,
      name: user.name ?? null,
      twoFactorEnabled: true,
    },
  };
}
