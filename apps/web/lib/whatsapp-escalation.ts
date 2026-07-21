import "server-only";
import type { Prisma } from "@repo/db";

/**
 * Entrega uma conversa travada para alguém da clínica.
 *
 * Reusa a `Notification` (o sino do topbar) em vez de criar uma caixa de
 * entrada nova: o modelo, o dedupe por `@@unique([tenantId, userId, dedupeKey])`
 * e a UI já existem, e o objetivo aqui é que um humano veja — não construir um
 * produto de atendimento.
 *
 * Uma linha por membro, porque `Notification` é por `userId` e não tem
 * broadcast. Destinatários são SECRETARIA e ADMIN: quem mexe em agenda
 * (handoff da Agenda §RBAC). O médico não é notificado de propósito — remarcar
 * não é tarefa dele.
 */

/** `role` do Better Auth é multi-valor ("admin,secretaria"): comparar por igualdade erraria. */
const ROLES_QUE_MEXEM_NA_AGENDA = ["secretaria", "admin", "owner"];

function cuidaDaAgenda(role: string | null): boolean {
  if (!role) return false;
  const normalized = role.toLowerCase();
  return ROLES_QUE_MEXEM_NA_AGENDA.some((r) => normalized.includes(r));
}

export interface EscalationInput {
  tenantId: string;
  appointmentId: string;
  patientName: string;
  /** Motivo curto, sem conteúdo clínico — vira o corpo da notificação. */
  reason: string;
}

/**
 * Cria as notificações **dentro da transação que já está aberta**, para que a
 * escalação e a mudança de estado da conversa sejam atômicas: uma conversa
 * marcada como ESCALADA sem ninguém avisado seria pior do que não escalar.
 */
export async function escalateToClinic(
  tx: Prisma.TransactionClient,
  input: EscalationInput,
): Promise<number> {
  // `member` é tabela do Better Auth: sem RLS, filtrada explicitamente por
  // organizationId (que é o nosso tenantId).
  const members = await tx.member.findMany({
    where: { organizationId: input.tenantId },
    select: { userId: true, role: true },
  });

  const alvos = members.filter((m) => cuidaDaAgenda(m.role));
  if (alvos.length === 0) return 0;

  const href = "/agenda";
  // Sem a data no dedupeKey (ao contrário das notificações diárias): escalar a
  // mesma consulta duas vezes é ruído, não novidade.
  const dedupeKey = `whatsapp_escalado|${input.appointmentId}`;

  const { count } = await tx.notification.createMany({
    data: alvos.map((m) => ({
      tenantId: input.tenantId,
      userId: m.userId,
      type: "whatsapp_escalado",
      title: `Conversa de ${input.patientName} precisa de você`,
      body: input.reason,
      href,
      dedupeKey,
    })),
    skipDuplicates: true,
  });

  return count;
}
