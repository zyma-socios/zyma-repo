import { NextResponse, type NextRequest } from "next/server";
import { Receiver } from "@upstash/qstash";
import {
  FOLLOWUP_LEAD_HOURS,
  REMINDER_LEAD_HOURS,
  REMINDER_WINDOW_MIN,
  dueReminders,
} from "@repo/core";
import { prisma, withTenant } from "@repo/db";
import { getSubscription } from "@/lib/billing";
import { log } from "@/lib/observability";
import { internalWorkerSecret } from "@/lib/scribe-services";
import { buildReminderQueue, whatsappRemindersEnabled } from "@/lib/whatsapp";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Varredura periódica que dispara os lembretes.
 *
 * Por que sweeper e não `notBefore` no momento em que a consulta é criada: as
 * consultas nascem em vários caminhos (dialog da agenda, drag, importação,
 * código do Yan) e um agendamento amarrado à criação perderia todos eles.
 * Além disso, remarcação e cancelamento passam a não exigir cancelar mensagem
 * já agendada — a varredura simplesmente relê o estado atual.
 *
 * Fica sob /api/worker/ (o proxy já libera /api/worker por prefixo). O
 * agendamento é um QStash Schedule que chama este endpoint (POST assinado) a
 * cada 30 min. O schedule é VERSIONADO (B25): criado/atualizado pelo script
 * `apps/web/scripts/setup-qstash-schedule.ts` (`pnpm --filter web
 * whatsapp:schedule`), não mais só num comentário.
 *
 * Custo: enquanto whatsappRemindersEnabled for falso, cada passada retorna ANTES
 * de qualquer query — o cron não toca o banco. O intervalo precisa ser MENOR que
 * REMINDER_WINDOW_MIN, senão um lembrete cai entre duas passadas e nunca sai.
 */

/** Teto por passada. Evita cron eterno; o que sobrar entra na próxima. */
const MAX_POR_PASSADA = 200;

const ATIVA = new Set(["TRIALING", "ACTIVE"]);

async function isTrusted(req: NextRequest, rawBody: string): Promise<boolean> {
  const signature = req.headers.get("upstash-signature");
  if (signature && process.env.QSTASH_CURRENT_SIGNING_KEY) {
    const receiver = new Receiver({
      currentSigningKey: process.env.QSTASH_CURRENT_SIGNING_KEY,
      nextSigningKey: process.env.QSTASH_NEXT_SIGNING_KEY ?? "",
    });
    try {
      const expectedUrl = `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/api/worker/whatsapp-sweep`;
      return await receiver.verify({ signature, body: rawBody, url: expectedUrl });
    } catch {
      return false;
    }
  }
  if (process.env.NODE_ENV !== "production") {
    return req.headers.get("x-zyma-internal") === internalWorkerSecret();
  }
  return false;
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  if (!(await isTrusted(req, rawBody))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  if (!whatsappRemindersEnabled) {
    return NextResponse.json({ ok: true, disabled: true });
  }

  const agora = new Date();
  const maiorLead = Math.max(...REMINDER_LEAD_HOURS);
  const ate = new Date(agora.getTime() + (maiorLead * 60 + REMINDER_WINDOW_MIN) * 60_000);
  // Para trás: o acompanhamento acontece FOLLOWUP_LEAD_HOURS depois da consulta
  // (valor negativo), então a janela de busca é simétrica.
  const desde = new Date(
    agora.getTime() + (FOLLOWUP_LEAD_HOURS * 60 - REMINDER_WINDOW_MIN) * 60_000,
  );

  // `organization` é do Better Auth e não tem RLS — é o único caminho legítimo
  // para iterar tenants. Cada clínica é lida depois sob withTenant.
  const clinicas = await prisma.organization.findMany({ select: { id: true } });

  const fila = buildReminderQueue();
  let enfileirados = 0;
  let truncado = false;

  for (const { id: tenantId } of clinicas) {
    if (enfileirados >= MAX_POR_PASSADA) {
      truncado = true;
      break;
    }

    // Clínica inadimplente não dispara mensagem paga. requireAppContext não
    // serve aqui: ele faz redirect(), que é inútil fora de uma request de UI.
    const assinatura = await getSubscription(tenantId);
    if (assinatura && !ATIVA.has(assinatura.status)) continue;

    const selecao = {
      id: true,
      startsAt: true,
      status: true,
      patient: {
        select: {
          phone: true,
          // Opt-in de contato ATIVO. Sem ele não se enfileira lembrete —
          // mandar mensagem a quem não autorizou é o furo de LGPD que este
          // gate fecha. O opt-out (paciente responde "parar") grava revokedAt.
          consents: {
            where: { scope: "CONTATO_WHATSAPP", revokedAt: null },
            select: { id: true },
            take: 1,
          },
        },
      },
      whatsappThread: { select: { state: true, sentLeads: true } },
    } as const;

    const candidatos = await withTenant(tenantId, async (tx) => {
      // Lembretes: consultas à frente, ainda ativas.
      const futuras = await tx.appointment.findMany({
        where: {
          startsAt: { gt: agora, lte: ate },
          status: { in: ["AGENDADO", "CONFIRMADO"] },
        },
        select: selecao,
        take: MAX_POR_PASSADA,
      });

      // Acompanhamento: consultas já REALIZADAS, na janela pós-consulta.
      const concluidas = await tx.appointment.findMany({
        where: {
          startsAt: { gte: desde, lt: agora },
          status: "CONCLUIDO",
        },
        select: selecao,
        take: MAX_POR_PASSADA,
      });

      return [...futuras, ...concluidas];
    });

    for (const appt of candidatos) {
      // Sem telefone não há para onde mandar. (O gate de "é celular?" fica no
      // worker, junto do envio.)
      if (!appt.patient.phone) continue;
      // Sem opt-in de contato, não enfileira: LGPD. É o gate que faltava.
      if (appt.patient.consents.length === 0) continue;

      const devidos = dueReminders(
        {
          appointment: { startsAt: appt.startsAt, status: appt.status },
          thread: appt.whatsappThread
            ? { state: appt.whatsappThread.state, sentLeads: appt.whatsappThread.sentLeads }
            : null,
          now: agora,
        },
        [...REMINDER_LEAD_HOURS, FOLLOWUP_LEAD_HOURS],
      );

      // Um disparo por passada, mesmo que dois leads caiam juntos: o de maior
      // antecedência vem primeiro (dueReminders já ordena).
      const proximo = devidos[0];
      if (!proximo) continue;

      await fila.enqueueReminderJob({
        tenantId,
        appointmentId: appt.id,
        leadHours: proximo.leadHours,
        template: proximo.template,
      });
      enfileirados += 1;

      if (enfileirados >= MAX_POR_PASSADA) {
        truncado = true;
        break;
      }
    }
  }

  // Truncar em silêncio faria a varredura parecer completa quando não foi.
  if (truncado) {
    log.whatsapp.warn("teto da varredura atingido — o restante entra na próxima passada", {
      max: MAX_POR_PASSADA,
      enfileirados,
    });
  }

  return NextResponse.json({ ok: true, enfileirados, truncado });
}
