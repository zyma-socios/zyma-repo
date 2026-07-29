import "server-only";
import { withTenant } from "@repo/db";
import { clinicDaysBetween, toZonedParts, zonedDayRangeAt } from "@/lib/date-format";
import type { AppContext } from "./app-context";

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  href: string | null;
  read: boolean;
  createdAtISO: string;
}

/** Retornos até este horizonte geram aviso "retorno em N dias". */
const RETURN_HORIZON_DAYS = 7;

/**
 * Notificações inteligentes por regra, geradas lazy uma vez por dia por
 * usuário (primeira visita do dia dispara): resumo das consultas de hoje e
 * retornos que se aproximam. Dedupe por (tipo, href, dia).
 *
 * O worker/cron real (push/WhatsApp) chega depois — a fonte é a mesma tabela.
 */
export async function ensureDailyNotifications(ctx: AppContext): Promise<void> {
  const now = new Date();
  // Janela e chave do dia NO FUSO DA CLÍNICA (B9): no servidor UTC o "dia" virava
  // 21h-antes, e o dedupeKey trocava de valor às 21h (avisos repetidos à noite).
  const today = zonedDayRangeAt(now);
  const dayStart = today.start;
  const dayKey = toZonedParts(now).date;
  const keyFor = (type: string, href: string) => `${type}|${href}|${dayKey}`;

  // Não fatal por contrato: isto roda no layout do grupo (app), então uma
  // única falha aqui (ex.: Appointment com Patient de outra clínica fazendo a
  // relação obrigatória voltar null) NÃO pode derrubar todas as páginas
  // autenticadas. Notificação é acessório — falhou, loga e segue.
  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const existingToday = await tx.notification.findMany({
        where: { userId: ctx.userId, createdAt: { gte: dayStart } },
        select: { dedupeKey: true },
      });
      const seen = new Set(existingToday.map((n) => n.dedupeKey));
      const toCreate: {
        type: string;
        title: string;
        body: string;
        href: string | null;
        dedupeKey: string;
      }[] = [];

      // 1) Bom dia: consultas de hoje.
      if (!seen.has(keyFor("consultas_hoje", "/"))) {
        const todayCount = await tx.appointment.count({
          where: {
            startsAt: { gte: dayStart, lt: today.end },
            status: { not: "CANCELADO" },
          },
        });
        if (todayCount > 0) {
          toCreate.push({
            type: "consultas_hoje",
            title: `Você tem ${todayCount} consulta${todayCount > 1 ? "s" : ""} hoje`,
            body: "Confira a agenda do dia no Início e prepare-se com um clique.",
            href: "/",
            dedupeKey: keyFor("consultas_hoje", "/"),
          });
        }
      }

      // 2) Retornos se aproximando (próximos 7 dias), um aviso por paciente.
      const upcoming = await tx.appointment.findMany({
        where: {
          startsAt: {
            gte: today.end,
            lte: new Date(now.getTime() + RETURN_HORIZON_DAYS * 86_400_000),
          },
          status: { not: "CANCELADO" },
        },
        include: { patient: { select: { id: true, name: true } } },
        orderBy: { startsAt: "asc" },
      });
      const perPatient = new Map<string, (typeof upcoming)[number]>();
      for (const a of upcoming) {
        if (!perPatient.has(a.patient.id)) perPatient.set(a.patient.id, a);
      }
      for (const a of perPatient.values()) {
        const href = `/pacientes/${a.patient.id}`;
        if (seen.has(keyFor("retorno_proximo", href))) continue;
        const days = clinicDaysBetween(a.startsAt, now);
        toCreate.push({
          type: "retorno_proximo",
          title: `Consulta de ${a.patient.name} em ${days} dia${days > 1 ? "s" : ""}`,
          body: "O briefing do paciente já está pronto na ficha: histórico, pendências e último atendimento.",
          href,
          dedupeKey: keyFor("retorno_proximo", href),
        });
      }

      if (toCreate.length > 0) {
        // skipDuplicates + unique(dedupeKey): renders concorrentes não duplicam.
        await tx.notification.createMany({
          data: toCreate.map((n) => ({
            tenantId: ctx.tenantId,
            userId: ctx.userId,
            ...n,
          })),
          skipDuplicates: true,
        });
      }
    });
  } catch (e) {
    console.error("[notifications] geração diária falhou (não fatal):", e);
  }
}

/** Últimas notificações do usuário + contagem de não lidas (para o sino). */
export async function getNotifications(
  ctx: AppContext,
): Promise<{ items: AppNotification[]; unread: number }> {
  return withTenant(ctx.tenantId, async (tx) => {
    const [rows, unread] = await Promise.all([
      tx.notification.findMany({
        where: { userId: ctx.userId },
        orderBy: { createdAt: "desc" },
        take: 15,
      }),
      tx.notification.count({ where: { userId: ctx.userId, readAt: null } }),
    ]);
    return {
      items: rows.map((n) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        body: n.body,
        href: n.href,
        read: n.readAt !== null,
        createdAtISO: n.createdAt.toISOString(),
      })),
      unread,
    };
  });
}
