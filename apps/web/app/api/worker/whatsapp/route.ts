import { NextResponse, type NextRequest } from "next/server";
import { Receiver } from "@upstash/qstash";
import { ReminderJobSchema } from "@repo/contracts";
import { isMobileBR, shouldSendReminder, toE164BR, toZonedParts } from "@repo/core";
import { Prisma, prisma, withTenant } from "@repo/db";
import { internalWorkerSecret } from "@/lib/scribe-services";
import { buildWhatsApp } from "@/lib/whatsapp";
import { threadExpiresAt } from "@/lib/whatsapp-inbound";
import * as copy from "@/lib/whatsapp-copy";

export const runtime = "nodejs";

/**
 * Worker de disparo: envia UM lembrete e abre (ou reusa) a conversa.
 *
 * Política de status — copiada de `app/api/scribe/route.ts`, NÃO do
 * `worker/scribe`: o QStash retenta qualquer não-2xx, então erro permanente
 * precisa responder **489 + Upstash-NonRetryable-Error** para ir à DLQ em vez
 * de virar retry infinito. O `worker/scribe` responde 200 mesmo em falha
 * porque lá o retry é decisão do médico na UI; aqui não há UI nenhuma.
 */

async function isTrusted(req: NextRequest, rawBody: string): Promise<boolean> {
  const signature = req.headers.get("upstash-signature");
  if (signature && process.env.QSTASH_CURRENT_SIGNING_KEY) {
    const receiver = new Receiver({
      currentSigningKey: process.env.QSTASH_CURRENT_SIGNING_KEY,
      nextSigningKey: process.env.QSTASH_NEXT_SIGNING_KEY ?? "",
    });
    try {
      // A URL entra na verificação (padrão do worker/scribe): o QStash assina
      // contra a URL de destino, então isto amarra a assinatura a ESTE worker.
      const expectedUrl = `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/api/worker/whatsapp`;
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

/** Erro permanente: não adianta retentar. */
function naoRetentavel(reason: string) {
  return NextResponse.json(
    { error: reason },
    { status: 489, headers: { "Upstash-NonRetryable-Error": "true" } },
  );
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  if (!(await isTrusted(req, rawBody))) {
    // 401 é retentável de propósito (rotação de signing key).
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const parsed = ReminderJobSchema.safeParse(JSON.parse(rawBody));
  if (!parsed.success) return naoRetentavel("invalid_job");

  const { tenantId, appointmentId, leadHours, template } = parsed.data;

  const contexto = await withTenant(tenantId, (tx) =>
    tx.appointment.findUnique({
      where: { id: appointmentId },
      select: {
        id: true,
        startsAt: true,
        status: true,
        patientId: true,
        patient: { select: { phone: true } },
        whatsappThread: { select: { id: true, state: true, sentLeads: true } },
      },
    }),
  );

  if (!contexto) return naoRetentavel("appointment_not_found");

  const phone = contexto.patient.phone;
  if (!phone || !isMobileBR(phone)) {
    // Fixo não recebe WhatsApp; retentar não faz o número virar celular.
    return naoRetentavel("sem_celular");
  }

  // Reavalia na hora do envio: entre a varredura e agora a consulta pode ter
  // sido cancelada, ou o paciente pode ter aberto uma negociação.
  const veredito = shouldSendReminder({
    appointment: { startsAt: contexto.startsAt, status: contexto.status },
    thread: contexto.whatsappThread
      ? { state: contexto.whatsappThread.state, sentLeads: contexto.whatsappThread.sentLeads }
      : null,
    leadHours,
    now: new Date(),
  });

  if (!veredito.send) {
    return NextResponse.json({ ok: true, skipped: veredito.reason });
  }

  const waId = toE164BR(phone)!.replace(/\D/g, "");
  const partes = toZonedParts(contexto.startsAt);
  const nomeTemplate =
    template === "FOLLOWUP"
      ? copy.TEMPLATE_FOLLOWUP
      : template === "LEMBRETE_CONFIRMADO"
        ? copy.TEMPLATE_LEMBRETE_2H
        : copy.TEMPLATE_LEMBRETE_24H;

  // Guardrail: o acompanhamento leva SÓ o nome da clínica. Data e hora de uma
  // consulta que já aconteceu não acrescentam nada e ampliam a superfície.
  const params =
    template === "FOLLOWUP"
      ? copy.followUpParams({ clinicName: "Zyma" })
      : copy.lembreteParams({
          clinicName: "Zyma",
          date: `${partes.day}/${partes.month}`,
          time: partes.time,
        });

  // MARCA ANTES DE ENVIAR. Se a ordem fosse inversa e a gravação falhasse
  // depois de a Meta aceitar, o QStash retentaria e o paciente receberia a
  // mesma mensagem de novo. Preferimos o risco oposto (não enviar) ao de
  // duplicar — o próximo lembrete cobre.
  let threadId: string;
  try {
    threadId = await withTenant(tenantId, async (tx) => {
      const thread = await tx.whatsAppThread.upsert({
        where: { tenantId_appointmentId: { tenantId, appointmentId } },
        create: {
          tenantId,
          appointmentId,
          patientId: contexto.patientId,
          waId,
          sentLeads: [leadHours],
        },
        update: { waId, sentLeads: { push: leadHours } },
      });

      await tx.auditLog.create({
        data: {
          tenantId,
          action: "reminder.sent",
          metadata: { appointmentId, leadHours, template: nomeTemplate },
        },
      });

      return thread.id;
    });

    // Roteamento da resposta. Fora do RLS de propósito (ver schema.prisma).
    await prisma.whatsAppThreadIndex.upsert({
      where: { waId_tenantId: { waId, tenantId } },
      create: { waId, tenantId, threadId, expiresAt: threadExpiresAt() },
      update: { threadId, expiresAt: threadExpiresAt() },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ ok: true, duplicate: true });
    }
    throw error;
  }

  await buildWhatsApp().send({
    kind: "template",
    to: waId,
    templateName: nomeTemplate,
    languageCode: copy.TEMPLATE_LANGUAGE,
    // Nada clínico atravessa o canal — nunca motivo, especialidade ou queixa.
    params,
  });

  return NextResponse.json({ ok: true, threadId });
}
