import "server-only";
import { prisma } from "@repo/db";

/**
 * Guardas de propriedade para ids que chegam DO CLIENTE (Épico 14, Bloco 5.2).
 *
 * Server action é endpoint público: aceita qualquer id que o cliente mandar. O
 * RLS protege as tabelas de domínio, mas `member`/`user` são da camada de auth
 * (sem RLS) — e um `doctorId`/`professionalId` de outra clínica passaria batido,
 * virando consulta agendada em nome de terceiro, `professionalId` no ledger e
 * base de cálculo de repasse.
 */

/** Erro padrão — as actions convertem em ActionResult pelo catch. */
export const NOT_TENANT_MEMBER = "Profissional não pertence a esta clínica.";

/**
 * Garante que o usuário é membro da clínica. Use em TODO id de pessoa vindo do
 * cliente (doctorId, professionalId), antes de gravar.
 */
export async function assertTenantMember(
  tenantId: string,
  userId: string,
): Promise<void> {
  const member = await prisma.member.findFirst({
    where: { organizationId: tenantId, userId },
    select: { id: true },
  });
  if (!member) throw new Error(NOT_TENANT_MEMBER);
}
