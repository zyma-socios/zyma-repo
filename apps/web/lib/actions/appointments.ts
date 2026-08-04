"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { Prisma, withTenant } from "@repo/db";
import {
  CancelAppointmentSchema,
  CreateAppointmentSchema,
  RescheduleAppointmentSchema,
  UpdateAppointmentSchema,
  can,
} from "@repo/contracts";
import { requireAppContext } from "@/lib/app-context";
import { assertTenantMember } from "@/lib/authz";
import {
  AppointmentConflictError,
  OVERBOOKING_MESSAGE,
  assertNoOverlap,
  isExclusionViolation,
} from "@/lib/agenda-conflict";
import { systemCategoryId } from "@/lib/finance";

/**
 * Server actions da Agenda. Padrão do kanban: requireAppContext (RBAC no
 * server) → Zod → withTenant (RLS) com AuditLog na mesma transação.
 * Toda mudança de status/horário audita (handoff-agenda §7).
 */

type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

/**
 * Janela de leitura em torno do candidato — superset seguro dos compromissos que
 * poderiam colidir. A decisão fina de sobreposição é da função pura; aqui só
 * garantimos que ela recebe todos os candidatos possíveis (duração << 24h).
 */
const CONFLICT_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Camada 1 do B43: lê, sob RLS, os compromissos do MESMO profissional na janela
 * do candidato e delega a decisão de sobreposição para `assertNoOverlap` (que
 * reusa a regra pura de `@repo/core`, sem reescrevê-la). Barra overbooking com
 * mensagem amigável antes de gravar. A constraint EXCLUDE no banco (camada 2) é
 * o backstop contra duas requisições concorrentes que passem as duas por aqui.
 */
async function assertSlotFree(
  tx: Prisma.TransactionClient,
  params: { doctorId: string; startsAt: Date; durationMin: number; ignoreId?: string },
): Promise<void> {
  const busy = await tx.appointment.findMany({
    where: {
      doctorId: params.doctorId,
      startsAt: {
        gte: new Date(params.startsAt.getTime() - CONFLICT_WINDOW_MS),
        lte: new Date(params.startsAt.getTime() + CONFLICT_WINDOW_MS),
      },
    },
    select: { id: true, startsAt: true, durationMin: true, status: true },
  });
  assertNoOverlap(
    busy,
    { startsAt: params.startsAt, durationMin: params.durationMin },
    params.ignoreId,
  );
}

/**
 * Traduz um conflito de slot — seja o da camada 1 (`AppointmentConflictError`),
 * seja a violação `23P01` da constraint da camada 2 — na mesma resposta
 * amigável. Devolve `null` quando não é conflito, para o chamador seguir com o
 * tratamento genérico.
 */
function overbookingErrorOrNull(e: unknown): { ok: false; error: string } | null {
  if (e instanceof AppointmentConflictError || isExclusionViolation(e)) {
    return { ok: false, error: OVERBOOKING_MESSAGE };
  }
  return null;
}

export async function createAppointment(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireAppContext();
  // requireAppContext RESOLVE o papel; quem APLICA é o can() (Épico 14, 5.1).
  if (!can(ctx.memberRole, "appointment", "create")) {
    return { ok: false, error: "Você não tem permissão para agendar." };
  }
  const parsed = CreateAppointmentSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  try {
    // doctorId vem do cliente: sem esta guarda dá para agendar em nome de um
    // usuário de OUTRA clínica (5.2) — e isso vira professionalId no ledger.
    await assertTenantMember(ctx.tenantId, parsed.data.doctorId);
    const created = await withTenant(ctx.tenantId, async (tx) => {
      const patient = await tx.patient.findUnique({
        where: { id: parsed.data.patientId },
        select: { id: true, name: true },
      });
      if (!patient) throw new Error("Paciente não encontrado.");
      // Camada 1 (B43): nenhum outro compromisso do mesmo profissional pode
      // sobrepor este horário. Antes só o fluxo de WhatsApp checava; o caminho
      // da agenda humana gravava direto e permitia overbooking.
      await assertSlotFree(tx, {
        doctorId: parsed.data.doctorId,
        startsAt: parsed.data.startsAt,
        durationMin: parsed.data.durationMin,
      });
      const appt = await tx.appointment.create({
        data: {
          tenantId: ctx.tenantId,
          patientId: parsed.data.patientId,
          doctorId: parsed.data.doctorId,
          startsAt: parsed.data.startsAt,
          durationMin: parsed.data.durationMin,
          type: parsed.data.type,
          notes: parsed.data.notes || null,
          ...(parsed.data.status ? { status: parsed.data.status } : {}),
        },
      });
      // Financeiro v2 (Épico 12): snapshot do preço default do tipo vira
      // RECEITA PREVISTA no ledger (categoria Consultas, vencimento = data da
      // consulta). Sem pricing configurado, sem lançamento (financeiro
      // "desligado" para o tipo).
      const pricing = await tx.clinicPricing.findUnique({
        where: {
          tenantId_apptType: { tenantId: ctx.tenantId, apptType: appt.type },
        },
      });
      if (pricing) {
        const consultas = await systemCategoryId(tx, ctx.tenantId, "RECEITA", "Consultas");
        await tx.financeTransaction.create({
          data: {
            tenantId: ctx.tenantId,
            type: "RECEITA",
            status: "PREVISTO",
            description: `Consulta: ${patient.name}`,
            amountCents: pricing.priceCents,
            categoryId: consultas,
            competenceAt: appt.startsAt,
            dueDate: appt.startsAt,
            appointmentId: appt.id,
            professionalId: appt.doctorId,
            patientId: patient.id,
            createdBy: ctx.userId,
          },
        });
      }
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "appointment.created",
          metadata: { appointmentId: appt.id, startsAt: appt.startsAt.toISOString() },
        },
      });
      return appt;
    });
    revalidatePath("/agenda");
    revalidatePath("/");
    return { ok: true, data: { id: created.id } };
  } catch (e) {
    return (
      overbookingErrorOrNull(e) ?? {
        ok: false,
        error: e instanceof Error ? e.message : "Não foi possível agendar.",
      }
    );
  }
}

export async function updateAppointment(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "appointment", "update")) {
    return { ok: false, error: "Você não tem permissão para editar agendamentos." };
  }
  const parsed = UpdateAppointmentSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const { appointmentId, ...data } = parsed.data;

  try {
    await assertTenantMember(ctx.tenantId, data.doctorId);
    await withTenant(ctx.tenantId, async (tx) => {
      // Guarda de tenant: a FK de Appointment→Patient é simples, então o banco
      // aceitaria um patientId de outra clínica (a checagem de FK ignora RLS
      // por design). Como toda edição reescreve patientId, validamos aqui —
      // espelhando createAppointment. Sem isso, uma linha cross-tenant volta
      // com patient=null na relação obrigatória e derruba /, /agenda etc.
      const patient = await tx.patient.findUnique({
        where: { id: data.patientId },
        select: { id: true },
      });
      if (!patient) throw new Error("Paciente não encontrado.");
      // Camada 1 (B43): ignoreId = a própria consulta não conflita consigo mesma.
      await assertSlotFree(tx, {
        doctorId: data.doctorId,
        startsAt: data.startsAt,
        durationMin: data.durationMin,
        ignoreId: appointmentId,
      });
      await tx.appointment.update({
        where: { id: appointmentId },
        data: {
          patientId: data.patientId,
          doctorId: data.doctorId,
          startsAt: data.startsAt,
          durationMin: data.durationMin,
          type: data.type,
          notes: data.notes || null,
          ...(data.status ? { status: data.status } : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "appointment.updated",
          metadata: { appointmentId, startsAt: data.startsAt.toISOString() },
        },
      });
    });
  } catch (e) {
    return (
      overbookingErrorOrNull(e) ?? {
        ok: false,
        error: e instanceof Error ? e.message : "Não foi possível salvar o agendamento.",
      }
    );
  }
  revalidatePath("/agenda");
  revalidatePath("/");
  return { ok: true };
}

export async function rescheduleAppointment(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "appointment", "update")) {
    return { ok: false, error: "Você não tem permissão para reagendar." };
  }
  const parsed = RescheduleAppointmentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Entrada inválida." };

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      // Reschedule só traz o novo início: doctorId e durationMin (a janela do
      // slot) vêm da consulta atual, sob RLS. Camada 1 (B43) com ignoreId, para
      // a própria consulta não conflitar consigo mesma ao só mudar de horário.
      const current = await tx.appointment.findUnique({
        where: { id: parsed.data.appointmentId },
        select: { doctorId: true, durationMin: true },
      });
      if (!current) throw new Error("Agendamento não encontrado.");
      await assertSlotFree(tx, {
        doctorId: current.doctorId,
        startsAt: parsed.data.startsAt,
        durationMin: current.durationMin,
        ignoreId: parsed.data.appointmentId,
      });
      const appt = await tx.appointment.update({
        where: { id: parsed.data.appointmentId },
        data: { startsAt: parsed.data.startsAt },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "appointment.rescheduled",
          metadata: {
            appointmentId: appt.id,
            startsAt: parsed.data.startsAt.toISOString(),
          },
        },
      });
    });
  } catch (e) {
    return overbookingErrorOrNull(e) ?? { ok: false, error: "Não foi possível reagendar." };
  }
  revalidatePath("/agenda");
  revalidatePath("/");
  return { ok: true };
}

export async function cancelAppointment(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  // Cancelar é `appointment:delete` na matriz — que MEDICO não possui (gestão e
  // recepção administram a agenda). Ver "decisões de produto pendentes" no
  // relatório: se o médico DEVE poder cancelar, a matriz é que muda, não o gate.
  if (!can(ctx.memberRole, "appointment", "delete")) {
    return { ok: false, error: "Você não tem permissão para cancelar agendamentos." };
  }
  const parsed = CancelAppointmentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Entrada inválida." };

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      await tx.appointment.update({
        where: { id: parsed.data.appointmentId },
        data: { status: "CANCELADO" },
      });
      // Financeiro v2: consulta cancelada não deve mais cobrar — remove a
      // receita PREVISTA do ledger (receita já REALIZADA fica; estorno é
      // decisão manual no financeiro).
      await tx.financeTransaction.deleteMany({
        where: {
          appointmentId: parsed.data.appointmentId,
          type: "RECEITA",
          status: "PREVISTO",
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "appointment.cancelled",
          metadata: { appointmentId: parsed.data.appointmentId },
        },
      });
    });
  } catch {
    return { ok: false, error: "Não foi possível cancelar." };
  }
  revalidatePath("/agenda");
  revalidatePath("/");
  return { ok: true };
}

/* ── Conectar calendário (feed ICS) ───────────────────────────────────── */

function newToken(): string {
  return randomBytes(24).toString("base64url");
}

/**
 * Gera um novo token do feed (rotacionar) — o link antigo para de funcionar.
 * CalendarFeed está sob RLS: a política tenant_isolation cobre as operações da
 * clínica (por isso o withTenant), enquanto o lookup anônimo da rota ICS passa
 * pela public_token_lookup (ver withFeedToken). O escopo por usuário vem do
 * unique (tenantId, userId).
 */
export async function rotateCalendarFeed(): Promise<ActionResult<{ token: string }>> {
  const ctx = await requireAppContext();
  const token = newToken();
  await withTenant(ctx.tenantId, (tx) =>
    tx.calendarFeed.upsert({
      where: { tenantId_userId: { tenantId: ctx.tenantId, userId: ctx.userId } },
      create: { tenantId: ctx.tenantId, userId: ctx.userId, token },
      update: { token },
    }),
  );
  revalidatePath("/agenda");
  return { ok: true, data: { token } };
}
