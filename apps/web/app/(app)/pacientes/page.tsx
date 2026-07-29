import { can } from "@repo/contracts";
import { prisma } from "@repo/db";
import { requireAppContext } from "@/lib/app-context";
import { tenantDb } from "@/lib/tenant";
import { ensurePatientStages } from "@/lib/actions/patients";
import {
  PatientsPageClient,
} from "@/components/dashboard/patients/patients-page-client";
import type {
  BoardPatient,
  BoardStage,
} from "@/components/dashboard/patients/board";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pacientes" };

export default async function PacientesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; novo?: string }>;
}) {
  const ctx = await requireAppContext();
  // `draftReady` é metadado (tem rascunho pendente?), não conteúdo.
  const canSeeProntuario = can(ctx.memberRole, "prontuario", "read_metadata");
  const { q, novo } = await searchParams;

  // Seed lazy das colunas default no primeiro acesso da clínica.
  await ensurePatientStages();

  const db = await tenantDb();
  const [stages, patients, appointments, memberCount] = await Promise.all([
    db.patientStage.findMany({ orderBy: { order: "asc" } }),
    db.patient.findMany({ orderBy: { createdAt: "desc" }, take: 1000 }),
    /*
     * Épico 20, Bloco 3: esta consulta não tinha `where` NEM `take` — trazia
     * todo agendamento histórico da clínica só para montar "última consulta,
     * próximo retorno, rascunho pronto". Era a maior leitura do app e
     * crescia para sempre.
     *
     * Janela de ±1 ano cobre exatamente o que o mapa usa: "última" só olha
     * para trás e "próximo retorno" só para a frente, e nenhuma das duas
     * informações é útil fora desse alcance na tela de pacientes. Com o teto,
     * o pior caso deixa de ser ilimitado.
     */
    db.appointment.findMany({
      where: {
        startsAt: {
          gte: new Date(Date.now() - 365 * 24 * 60 * 60_000),
          lte: new Date(Date.now() + 365 * 24 * 60 * 60_000),
        },
      },
      select: {
        patientId: true,
        doctorId: true,
        startsAt: true,
        status: true,
        draft: { select: { state: true } },
      },
      orderBy: { startsAt: "desc" },
      take: 5000,
    }),
    // member é camada auth (sem RLS) — filtra pelo tenant explicitamente.
    prisma.member.count({ where: { organizationId: ctx.tenantId } }),
  ]);

  // Meta por paciente: última consulta, próximo retorno, rascunho pronto, "meu".
  const now = Date.now();
  const meta = new Map<
    string,
    { last: Date | null; next: Date | null; draftReady: boolean; isMine: boolean }
  >();
  for (const a of appointments) {
    const m =
      meta.get(a.patientId) ??
      { last: null, next: null, draftReady: false, isMine: false };
    if (a.status !== "CANCELADO") {
      const t = a.startsAt.getTime();
      if (t <= now && (!m.last || t > m.last.getTime())) m.last = a.startsAt;
      if (t > now && (!m.next || t < m.next.getTime())) m.next = a.startsAt;
    }
    // Rascunho pendente é metadado de prontuário: só para quem tem o papel
    // (Épico 14, Bloco 1.3) — senão vai no payload RSC da SECRETARIA.
    if (canSeeProntuario && a.draft?.state === "AGUARDANDO_REVISAO") m.draftReady = true;
    if (a.doctorId === ctx.userId) m.isMine = true;
    meta.set(a.patientId, m);
  }

  // Leitura rápida da IA: o que o médico quer saber ao abrir esta página.
  const now2 = new Date();
  const withPendingDraft = [...meta.values()].filter((m) => m.draftReady).length;
  const nextReturnEntry = [...meta.entries()]
    .filter(([, m]) => m.next)
    .sort((a, b) => a[1].next!.getTime() - b[1].next!.getTime())[0];
  const nextReturnPatient = nextReturnEntry
    ? patients.find((p) => p.id === nextReturnEntry[0])
    : null;
  const inactive90 = patients.filter((p) => {
    const m = meta.get(p.id);
    const ref = m?.last ?? p.createdAt;
    return now2.getTime() - ref.getTime() > 90 * 86_400_000 && !m?.next;
  }).length;
  const newThisWeek = patients.filter(
    (p) => now2.getTime() - p.createdAt.getTime() <= 7 * 86_400_000,
  ).length;

  const insights = [
    withPendingDraft > 0
      ? {
          text: `${withPendingDraft} paciente${withPendingDraft > 1 ? "s" : ""} com rascunho aguardando revisão`,
        }
      : null,
    nextReturnPatient && nextReturnEntry
      ? {
          text: `Próxima consulta: ${nextReturnPatient.name} em ${Math.max(1, Math.ceil((nextReturnEntry[1].next!.getTime() - now2.getTime()) / 86_400_000))} dia(s)`,
          href: `/pacientes/${nextReturnPatient.id}`,
        }
      : null,
    inactive90 > 0
      ? {
          text: `${inactive90} paciente${inactive90 > 1 ? "s" : ""} sem consulta há mais de 90 dias`,
        }
      : null,
    newThisWeek > 0
      ? { text: `${newThisWeek} novo${newThisWeek > 1 ? "s" : ""} cadastro${newThisWeek > 1 ? "s" : ""} nesta semana` }
      : null,
  ].filter((i): i is NonNullable<typeof i> => i !== null);

  const boardStages: BoardStage[] = stages.map((s) => ({
    id: s.id,
    name: s.name,
    order: s.order,
  }));
  const boardPatients: BoardPatient[] = patients.map((p) => {
    const m = meta.get(p.id);
    return {
      id: p.id,
      name: p.name,
      phone: p.phone,
      cpf: p.cpf,
      stageId: p.stageId,
      createdAtISO: p.createdAt.toISOString(),
      lastAppointmentISO: m?.last?.toISOString() ?? null,
      nextReturnISO: m?.next?.toISOString() ?? null,
      draftReady: m?.draftReady ?? false,
      isMine: m?.isMine ?? false,
      archived: p.archived,
    };
  });

  return (
    <PatientsPageClient
      stages={boardStages}
      patients={boardPatients}
      canManage={can(ctx.memberRole, "patientStage", "manage")}
      showMineFilter={memberCount > 1}
      initialQuery={q ?? ""}
      openNewPatient={novo === "1"}
      insights={insights}
    />
  );
}
