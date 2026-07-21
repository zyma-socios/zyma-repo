import { prisma } from "@repo/db";
import { can } from "@repo/contracts";
import { requireAppContext } from "@/lib/app-context";
import { ProfileClient } from "@/components/ajustes/profile-client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Meu perfil" };

/**
 * Meu perfil (Épico 20, Bloco 2). Diferente do resto de /ajustes, esta página
 * NÃO é só de ADMIN: qualquer pessoa mexe na própria conta. Por isso não há
 * `can(..., "team", "read")` aqui — o gate é a sessão.
 *
 * `skipBillingGate`: com a assinatura vencida a clínica inteira cai em
 * /ajustes/cobranca, e quem precisa trocar a própria senha nesse momento
 * ficaria sem caminho.
 */
export default async function PerfilPage() {
  const ctx = await requireAppContext({ skipBillingGate: true });

  // `crm` é campo extra do usuário (Better Auth additionalFields) e não vem
  // no AppContext; `accounts` diz se existe senha para trocar (conta só de
  // Google não tem).
  const [user, credentialAccount] = await Promise.all([
    prisma.user.findUnique({
      where: { id: ctx.userId },
      select: { crm: true, emailVerified: true },
    }),
    prisma.account.findFirst({
      where: { userId: ctx.userId, providerId: "credential" },
      select: { id: true },
    }),
  ]);

  return (
    <ProfileClient
      name={ctx.userName}
      email={ctx.userEmail}
      emailVerified={user?.emailVerified ?? false}
      crm={user?.crm ?? null}
      clinicName={ctx.clinicName}
      memberRole={ctx.memberRole}
      canEditCrm={can(ctx.memberRole, "signature", "create")}
      hasPassword={!!credentialAccount}
    />
  );
}
