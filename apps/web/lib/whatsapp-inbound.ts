import "server-only";
import {
  decideInbound,
  toZonedParts,
  type BusySlot,
  type ConversationDecision,
} from "@repo/core";
import type { WhatsAppInboundMessage } from "@repo/contracts";
import { Prisma, prisma, withTenant } from "@repo/db";
import { buildIntent, buildWhatsApp } from "@/lib/whatsapp";
import { contextoDeConsumo } from "@/lib/ai-usage";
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
  // 1. Roteamento wa_id → tenant. Tabela fora do RLS de propósito: sob FORCE
  //    ROW LEVEL SECURITY, uma request anônima não leria nada em lugar nenhum.
  const rotas = await prisma.whatsAppThreadIndex.findMany({
    where: { waId: message.waId, expiresAt: { gt: new Date() } },
    select: { tenantId: true, threadId: true },
  });

  if (rotas.length === 0) {
    // Número sem conversa aberta. Silêncio de propósito: responder confirmaria
    // a um desconhecido que este telefone é paciente de alguma clínica.
    return { status: "sem_thread" };
  }

  if (rotas.length > 1) {
    // O número da Zyma é único para todas as clínicas: o mesmo celular pode
    // ser paciente em duas. Adivinhar qual é remarcaria a consulta errada.
    await escalarAmbiguidade(rotas, message);
    return { status: "ambiguo" };
  }

  const { tenantId, threadId } = rotas[0]!;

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
  /*
   * O contexto de consumo entra AQUI, na construção (D110). Antes desta fiação
   * a chamada de intenção acontecia e NÃO era medida: o total de custo de IA do
   * produto era PISO, não custo, e ninguém saberia — hoje piso = total só
   * porque a `DEEPSEEK_API_KEY` está desligada.
   *
   * `refId` é a THREAD, não a mensagem: é a unidade que uma pessoa reconhece ao
   * olhar o relatório ("quanto custou a conversa com este paciente").
   */
  const intent = await buildIntent(
    contextoDeConsumo({ kind: "whatsapp_intent", tenantId, refId: thread.id }),
  ).extract({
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

      // Registro de consumo de IA (Épico — ai_usage_ledger). Aditivo, sem
      // gating: o teto por plano do WhatsApp é decisão do Yan, à parte. A
      // idempotência é a mesma do wamid — o WhatsAppEvent.create acima já
      // reverteria a transação inteira numa reentrega.
      await tx.aiUsageEvent.create({
        data: {
          tenantId,
          kind: "wa_intent",
          refId: message.id,
          quantity: 1,
          period: message.timestamp.toISOString().slice(0, 7),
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
    await buildWhatsApp().send({ kind: "text", to: message.waId, body: texto });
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
