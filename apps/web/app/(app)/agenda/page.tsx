import { randomBytes } from "node:crypto";
import { addDays } from "date-fns";
import { can } from "@repo/contracts";
import { prisma, withTenant } from "@repo/db";
import { requireAppContext } from "@/lib/app-context";
import { tenantDb } from "@/lib/tenant";
import { AgendaClient } from "@/components/agenda/agenda-client";
import type { AgendaAppointment, AgendaDoctor } from "@/components/agenda/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Agenda" };

export default async function AgendaPage() {
  const ctx = await requireAppContext();
  const db = await tenantDb();

  const now = new Date();
  const [appointments, patients, members, feed] = await Promise.all([
    // Janela de ±120 dias — navegação típica; períodos além recarregam vazio.
    db.appointment.findMany({
      // patient: { is: {} } exclui agendamentos com paciente invisível sob RLS
      // (dado cross-tenant legado) — evita que a relação obrigatória volte null
      // e estoure a Agenda inteira.
      where: {
        startsAt: { gte: addDays(now, -120), lte: addDays(now, 120) },
        patient: { is: {} },
      },
      include: { patient: { select: { id: true, name: true } } },
      orderBy: { startsAt: "asc" },
    }),
    db.patient.findMany({
      select: { id: true, name: true },
      orderBy: { name: "asc" },
      take: 1000,
    }),
    prisma.member.findMany({
      where: { organizationId: ctx.tenantId },
      select: { userId: true, role: true, user: { select: { name: true } } },
    }),
    // CalendarFeed está sob RLS (tenant_isolation): precisa de contexto de
    // tenant. Com o client base a leitura vinha vazia e o upsert seguinte
    // estourava — era o que derrubava a Agenda.
    withTenant(ctx.tenantId, (tx) =>
      tx.calendarFeed.findUnique({
        where: { tenantId_userId: { tenantId: ctx.tenantId, userId: ctx.userId } },
      }),
    ),
  ]);

  // Feed ICS: cria o token na primeira visita (rotacionável no dialog).
  const feedToken =
    feed?.token ??
    (
      await withTenant(ctx.tenantId, (tx) =>
        tx.calendarFeed.upsert({
          where: { tenantId_userId: { tenantId: ctx.tenantId, userId: ctx.userId } },
          create: {
            tenantId: ctx.tenantId,
            userId: ctx.userId,
            token: randomBytes(24).toString("base64url"),
          },
          update: {},
        }),
      )
    ).token;

  // Profissionais que atendem (MEDICO/ADMIN) — filtro e campo do dialog.
  const doctors: AgendaDoctor[] = members
    .filter((m) => m.role.includes("MEDICO") || m.role.includes("ADMIN"))
    .map((m) => ({ id: m.userId, name: m.user.name }));
  const doctorName = new Map(members.map((m) => [m.userId, m.user.name]));

  const serialized: AgendaAppointment[] = appointments.map((a) => ({
    id: a.id,
    patientId: a.patient.id,
    patientName: a.patient.name,
    doctorId: a.doctorId,
    doctorName: doctorName.get(a.doctorId) ?? "—",
    startsAtISO: a.startsAt.toISOString(),
    durationMin: a.durationMin,
    type: a.type,
    status: a.status,
    notes: a.notes,
  }));

  return (
    <AgendaClient
      appointments={serialized}
      patients={patients}
      doctors={doctors}
      currentUserId={ctx.userId}
      canStart={can(ctx.memberRole, "prontuario", "create")}
      feedToken={feedToken}
    />
  );
}
