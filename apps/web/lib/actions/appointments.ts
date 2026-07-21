"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { withTenant } from "@repo/db";
import {
  CancelAppointmentSchema,
  CreateAppointmentSchema,
  RescheduleAppointmentSchema,
  UpdateAppointmentSchema,
  can,
} from "@repo/contracts";
import { requireAppContext } from "@/lib/app-context";
import { assertTenantMember } from "@/lib/authz";
import { systemCategoryId } from "@/lib/finance";

/**
 * Server actions da Agenda. Padrão do kanban: requireAppContext (RBAC no
 * server) → Zod → withTenant (RLS) com AuditLog na mesma transação.
 * Toda mudança de status/horário audita (handoff-agenda §7).
 */

type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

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
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Não foi possível agendar.",
    };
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
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Não foi possível salvar o agendamento.",
    };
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
  } catch {
    return { ok: false, error: "Não foi possível reagendar." };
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
