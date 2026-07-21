import "server-only";
import {
  decideInbound,
  toZonedParts,
  waIdCandidates,
  type BusySlot,
  type ConversationDecision,
} from "@repo/core";
import type { WhatsAppInboundMessage } from "@repo/contracts";
import { Prisma, prisma, withTenant } from "@repo/db";
import { buildIntent, buildWhatsAppFor } from "@/lib/whatsapp";
import { escalateToClinic } from "@/lib/whatsapp-escalation";
import * as copy from "@/lib/whatsapp-copy";

/**
 * Executa uma mensagem recebida do paciente.
 *
 * A DECISÃO é pura e mora em `@repo/core` (`decideInbound`). Aqui só acontecem
 * os efeitos: ler a agenda sob RLS, chamar o modelo, gravar e responder.
 *
 * Ordem deliberada: a chamada ao LLM fica FORA da transação — segurar uma
 * transação do Postgres aberta durante uma request de rede a um provedor
 * externo é como se perde o pool de conexões.
 *
 * Idempotência: `WhatsAppEvent` (PK = wamid) é criado na MESMA transação do
 * efeito, molde do StripeEvent. Reentrega da Meta cai no unique e não duplica
 * nem a resposta nem a remarcação. O registro fica para o fim de propósito: se
 * algo falhar no meio, a transação inteira volta e a Meta reentrega — perder a
 * mensagem seria pior que gastar uma chamada de LLM duas vezes.
 */

export type InboundOutcome =
  | { status: "duplicate" }
  | { status: "sem_thread" }
  | { status: "ambiguo" }
  | { status: "processado"; decision: ConversationDecision["kind"] };

/** Janela em que o mesmo número continua roteado para a conversa. */
const THREAD_TTL_HOURS = 72;

export async function handleInboundMessage(
  message: WhatsAppInboundMessage,
): Promise<InboundOutcome> {
  const rota = await resolveRoute(message);

  if (rota.kind === "nenhuma") {
    // Número sem conversa aberta. Silêncio de propósito: responder confirmaria
    // a um desconhecido que este telefone é paciente de alguma clínica.
    return { status: "sem_thread" };
  }

  if (rota.kind === "ambigua") {
    await escalarAmbiguidade(rota.rotas, message);
    return { status: "ambiguo" };
  }

  const { tenantId, threadId } = rota;

  // 2. Estado atual, sob RLS.
  const contexto = await withTenant(tenantId, async (tx) => {
    const thread = await tx.whatsAppThread.findUnique({
      where: { id: threadId },
      include: { appointment: { include: { patient: { select: { name: true } } } } },
    });
    if (!thread) return null;

    const { appointment } = thread;
    const dia = toZonedParts(appointment.startsAt);

    // Agenda do MESMO profissional na janela em que a remarcação pode cair.
    const busy = await tx.appointment.findMany({
      where: {
        doctorId: appointment.doctorId,
        startsAt: {
          gte: new Date(Date.now() - 24 * 3600_000),
          lte: new Date(Date.now() + 30 * 24 * 3600_000),
        },
      },
      select: { id: true, startsAt: true, durationMin: true, status: true },
    });

    return { thread, appointment, busy: busy as BusySlot[], hoje: dia };
  });

  if (!contexto) return { status: "sem_thread" };

  const { thread, appointment, busy } = contexto;
  const agora = new Date();
  const agoraParts = toZonedParts(agora);
  const apptParts = toZonedParts(appointment.startsAt);

  // 3. Intenção — fora de qualquer transação. SÓ o texto do paciente e o
  //    contexto de calendário viajam; nada de nome, id ou dado clínico.
  const intent = await buildIntent().extract({
    message: message.text,
    today: agoraParts.date,
    now: agoraParts.time,
    appointmentDate: apptParts.date,
    appointmentTime: apptParts.time,
  });

  // 4. Decisão pura.
  const decision = decideInbound({
    message: message.text,
    intent,
    thread: { state: thread.state, attempts: thread.attempts },
    proposedStartsAt: thread.proposedStartsAt,
    baseStartsAt: thread.baseStartsAt,
    appointment: {
      id: appointment.id,
      startsAt: appointment.startsAt,
      durationMin: appointment.durationMin,
      status: appointment.status,
    },
    busy,
    now: agora,
  });

  if (decision.kind === "IGNORAR") {
    return { status: "processado", decision: decision.kind };
  }

  // 5. Efeitos, tudo numa transação só.
  const patientName = appointment.patient.name;
  let duplicate = false;

  try {
    await withTenant(tenantId, async (tx) => {
      await tx.whatsAppEvent.create({ data: { id: message.id } });

      await tx.auditLog.create({
        data: {
          tenantId,
          action: "reminder.replied",
          metadata: { appointmentId: appointment.id, wamid: message.id, actor: "patient" },
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId,
          action: "intent.extracted",
          metadata: {
            appointmentId: appointment.id,
            intent: intent.intent,
            ambiguous: intent.ambiguous,
            decision: decision.kind,
          },
        },
      });

      await aplicarDecisao(tx, {
        tenantId,
        threadId: thread.id,
        appointment,
        decision,
        patientName,
        lastInboundAt: message.timestamp,
      });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      duplicate = true;
    } else {
      throw error;
    }
  }

  if (duplicate) return { status: "duplicate" };

  // 6. Resposta ao paciente, depois do commit. Texto livre é válido aqui: o
  //    paciente acabou de escrever, então estamos dentro da janela de 24h.
  const texto = respostaPara(decision, appointment.startsAt);
  if (texto) {
    // Responde pela MESMA conta que mandou o lembrete — se a clínica conectou
    // a própria, a conversa inteira acontece no número dela.
    const canal = await buildWhatsAppFor(tenantId);
    await canal.send({ kind: "text", to: message.waId, body: texto });
  }

  return { status: "processado", decision: decision.kind };
}

async function aplicarDecisao(
  tx: Prisma.TransactionClient,
  args: {
    tenantId: string;
    threadId: string;
    appointment: { id: string; startsAt: Date };
    decision: ConversationDecision;
    patientName: string;
    lastInboundAt: Date;
  },
): Promise<void> {
  const { tenantId, threadId, appointment, decision, patientName, lastInboundAt } = args;

  const base = {
    state: "thread" in decision ? decision.thread.state : undefined,
    attempts: "thread" in decision ? decision.thread.attempts : undefined,
    lastInboundAt,
  };

  const audit = (action: string, metadata: Record<string, unknown>) =>
    tx.auditLog.create({
      // Mesmo cast que o repo já usa para gravar Json no Prisma.
      data: { tenantId, action, metadata: metadata as unknown as Prisma.InputJsonValue },
    });

  switch (decision.kind) {
    case "CONFIRMAR":
      await tx.appointment.update({
        where: { id: appointment.id },
        data: { status: "CONFIRMADO" },
      });
      await audit("appointment.confirmed_by_patient", {
        appointmentId: appointment.id,
        actor: "patient",
      });
      break;

    case "CANCELAR":
      await tx.appointment.update({
        where: { id: appointment.id },
        data: { status: "CANCELADO" },
      });
      await audit("appointment.cancelled_by_patient", {
        appointmentId: appointment.id,
        actor: "patient",
      });
      break;

    case "PROPOR":
      await tx.whatsAppThread.update({
        where: { id: threadId },
        data: {
          ...base,
          proposedStartsAt: decision.startsAt,
          // Guarda o horário vigente: se o médico mexer, o "sim" caduca.
          baseStartsAt: appointment.startsAt,
        },
      });
      await audit("reschedule.proposed", {
        appointmentId: appointment.id,
        proposedStartsAt: decision.startsAt.toISOString(),
      });
      return;

    case "REMARCAR":
      await tx.appointment.update({
        where: { id: appointment.id },
        data: { startsAt: decision.startsAt },
      });
      await audit("reschedule.confirmed", {
        appointmentId: appointment.id,
        from: appointment.startsAt.toISOString(),
        to: decision.startsAt.toISOString(),
        actor: "patient",
      });
      await tx.whatsAppThread.update({
        where: { id: threadId },
        data: { ...base, proposedStartsAt: null, baseStartsAt: null },
      });
      return;

    case "OPT_OUT": {
      const thread = await tx.whatsAppThread.findUnique({
        where: { id: threadId },
        select: { patientId: true },
      });
      if (thread) {
        await tx.consent.updateMany({
          where: { patientId: thread.patientId, scope: "CONTATO_WHATSAPP", revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      await audit("consent.revoked", { appointmentId: appointment.id, scope: "CONTATO_WHATSAPP" });
      break;
    }

    case "ESCALAR":
      await escalateToClinic(tx, {
        tenantId,
        appointmentId: appointment.id,
        patientName,
        reason: "O paciente respondeu ao lembrete e não conseguimos resolver por mensagem.",
      });
      await audit("reminder.escalated", { appointmentId: appointment.id });
      break;

    default:
      // INDISPONIVEL, FORA_DO_EXPEDIENTE, PERGUNTAR, PROPOSTA_OBSOLETA: só
      // mudam o estado da conversa (e o contador de tentativas).
      break;
  }

  await tx.whatsAppThread.update({ where: { id: threadId }, data: base });
}

type Rota =
  | { kind: "direta"; tenantId: string; threadId: string }
  | { kind: "ambigua"; rotas: { tenantId: string; threadId: string }[] }
  | { kind: "nenhuma" };

/**
 * De quem é esta mensagem?
 *
 * Dois caminhos, nesta ordem:
 *
 * 1. **Conta própria da clínica.** O `phone_number_id` do payload é o número
 *    DA CLÍNICA e identifica o tenant sozinho — sem ambiguidade possível,
 *    mesmo que o paciente seja atendido em duas clínicas. É o ganho de
 *    desenho da Fase 2.2.
 * 2. **Número único da Zyma.** Aí o número que recebeu é o mesmo para todo
 *    mundo e não diz nada; sobra rotear pelo telefone do paciente, com a
 *    ambiguidade que a Fase 2.1 já tratava escalando.
 *
 * As duas leituras acontecem fora do RLS de propósito: o webhook chega anônimo
 * e, sob FORCE ROW LEVEL SECURITY, nenhuma query sem contexto de tenant
 * retornaria linha.
 */
async function resolveRoute(message: WhatsAppInboundMessage): Promise<Rota> {
  const agora = new Date();

  if (message.businessPhoneNumberId) {
    const conexao = await prisma.whatsAppConnection.findUnique({
      where: { phoneNumberId: message.businessPhoneNumberId },
      select: { tenantId: true, status: true },
    });

    if (conexao && conexao.status === "ATIVA") {
      // Tenant conhecido: a thread é procurada já sob RLS. waIdCandidates
      // cobre o 9º dígito que a Meta às vezes omite.
      const threadId = await withTenant(conexao.tenantId, async (tx) => {
        const thread = await tx.whatsAppThread.findFirst({
          where: { waId: { in: waIdCandidates(message.waId) } },
          orderBy: { updatedAt: "desc" },
          select: { id: true },
        });
        return thread?.id ?? null;
      });

      return threadId
        ? { kind: "direta", tenantId: conexao.tenantId, threadId }
        : { kind: "nenhuma" };
    }
  }

  const rotas = await prisma.whatsAppThreadIndex.findMany({
    where: { waId: message.waId, expiresAt: { gt: agora } },
    select: { tenantId: true, threadId: true },
  });

  if (rotas.length === 0) return { kind: "nenhuma" };

  // Mesmo celular com conversa aberta em duas clínicas pelo número único:
  // adivinhar remarcaria a consulta errada.
  if (rotas.length > 1) return { kind: "ambigua", rotas };

  return { kind: "direta", tenantId: rotas[0]!.tenantId, threadId: rotas[0]!.threadId };
}

/** Decisão → texto. A redação é do Dudu; aqui só se escolhe qual. */
function respostaPara(decision: ConversationDecision, startsAtAtual: Date): string | null {
  switch (decision.kind) {
    case "PROPOR": {
      const p = toZonedParts(decision.startsAt);
      return copy.propostaDeHorario(`${p.day}/${p.month}`, p.time);
    }
    case "REMARCAR": {
      const p = toZonedParts(decision.startsAt);
      return copy.remarcada(`${p.day}/${p.month}`, p.time);
    }
    case "CONFIRMAR": {
      const p = toZonedParts(startsAtAtual);
      return copy.confirmada(`${p.day}/${p.month}`, p.time);
    }
    case "CANCELAR":
      return copy.cancelada();
    case "INDISPONIVEL":
    case "FORA_DO_EXPEDIENTE":
      return copy.horarioIndisponivel();
    case "PERGUNTAR":
    case "PROPOSTA_OBSOLETA":
      return copy.naoEntendi();
    case "ESCALAR":
      return copy.escalada();
    case "OPT_OUT":
      return copy.optOutConfirmado();
    default:
      return null;
  }
}

/** Duas clínicas com o mesmo número: ninguém decide por adivinhação. */
async function escalarAmbiguidade(
  rotas: { tenantId: string; threadId: string }[],
  message: WhatsAppInboundMessage,
): Promise<void> {
  for (const rota of rotas) {
    await withTenant(rota.tenantId, async (tx) => {
      const thread = await tx.whatsAppThread.findUnique({
        where: { id: rota.threadId },
        include: { appointment: { include: { patient: { select: { name: true } } } } },
      });
      if (!thread) return;

      await tx.whatsAppThread.update({
        where: { id: rota.threadId },
        data: { state: "ESCALADO", lastInboundAt: message.timestamp },
      });
      await escalateToClinic(tx, {
        tenantId: rota.tenantId,
        appointmentId: thread.appointmentId,
        patientName: thread.appointment.patient.name,
        reason: "Este número tem conversa aberta em mais de uma clínica — responda por aqui.",
      });
      await tx.auditLog.create({
        data: {
          tenantId: rota.tenantId,
          action: "reminder.escalated",
          metadata: { appointmentId: thread.appointmentId, motivo: "wa_id ambíguo" },
        },
      });
    });
  }
}

/** TTL da rota de entrada, usado quando o lembrete é enviado. */
export function threadExpiresAt(from: Date = new Date()): Date {
  return new Date(from.getTime() + THREAD_TTL_HOURS * 3600_000);
}
