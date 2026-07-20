import { Suspense } from "react";
import { redirect } from "next/navigation";
import { endOfMonth, startOfMonth } from "date-fns";
import {
  FinanceFilterSchema,
  can,
} from "@repo/contracts";
import { prisma } from "@repo/db";
import { requireAppContext } from "@/lib/app-context";
import { tenantDb } from "@/lib/tenant";
import { PageBackdrop } from "@/components/dashboard/page-backdrop";
import { PageHeader } from "@/components/dashboard/page-header";
import { Reveal } from "@/components/dashboard/reveal";
import {
  FinanceClient,
  type FinanceRow,
} from "@/components/financeiro/finance-client";

export const dynamic = "force-dynamic";

/**
 * Financeiro v1 (Épico 6): honorários por consulta. RBAC (matriz §3.1):
 * ADMIN vê tudo + agregados · MEDICO só as próprias consultas · SECRETARIA
 * lança pagamentos, sem cards agregados. Filtros na URL (default: mês atual).
 */
export default async function FinanceiroPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const ctx = await requireAppContext();
  const isManager = can(ctx.memberRole, "financeiro", "manage");
  const isMedico = can(ctx.memberRole, "financeiro", "read") && !isManager;
  const isSecretaria =
    can(ctx.memberRole, "financeiro", "record") && !isManager && !isMedico;
  if (!isManager && !isMedico && !isSecretaria) redirect("/");

  const params = FinanceFilterSchema.safeParse(await searchParams);
  const filter = params.success ? params.data : {};

  const now = new Date();
  const de = filter.de ? new Date(`${filter.de}T00:00:00`) : startOfMonth(now);
  const ate = filter.ate ? new Date(`${filter.ate}T23:59:59.999`) : endOfMonth(now);

  // MEDICO: trava no próprio; ADMIN pode filtrar por médico; SECRETARIA vê a
  // lista da clínica (para lançar) sem agregados.
  const doctorFilter = isMedico ? ctx.userId : filter.medico;

  const db = await tenantDb();
  const appointments = await db.appointment.findMany({
    where: {
      startsAt: { gte: de, lte: ate },
      status: { not: "CANCELADO" },
      ...(doctorFilter ? { doctorId: doctorFilter } : {}),
    },
    include: {
      patient: { select: { id: true, name: true } },
      payment: true,
    },
    orderBy: { startsAt: "desc" },
    take: 500,
  });

  // Filtros de status/método aplicados sobre o payment (PENDENTE inclui
  // consultas SEM lançamento quando não há pricing — mostradas como "—").
  const filtered = appointments.filter((a) => {
    if (filter.status && (a.payment?.status ?? "PENDENTE") !== filter.status) {
      return false;
    }
    if (filter.metodo && a.payment?.method !== filter.metodo) return false;
    return true;
  });

  const doctorIds = [...new Set(appointments.map((a) => a.doctorId))];
  const doctors = await prisma.user.findMany({
    where: { id: { in: doctorIds } },
    select: { id: true, name: true },
  });
  const doctorName = new Map(doctors.map((d) => [d.id, d.name]));

  const rows: FinanceRow[] = filtered.map((a) => ({
    appointmentId: a.id,
    startsAtISO: a.startsAt.toISOString(),
    patientId: a.patient.id,
    patientName: a.patient.name,
    doctorName: doctorName.get(a.doctorId) ?? "—",
    apptType: a.type,
    apptStatus: a.status,
    priceCents: a.payment?.priceCents ?? null,
    paymentStatus: a.payment?.status ?? null,
    method: a.payment?.method ?? null,
    paidAtISO: a.payment?.paidAt?.toISOString() ?? null,
    hasReceipt: !!a.payment?.receiptPdfKey,
  }));

  // Agregados (ADMIN e MEDICO; SECRETARIA não vê — §3.1).
  const showCards = isManager || isMedico;
  const recebido = filtered
    .filter((a) => a.payment?.status === "PAGO")
    .reduce((sum, a) => sum + (a.payment?.priceCents ?? 0), 0);
  const pendente = filtered
    .filter((a) => (a.payment?.status ?? "PENDENTE") === "PENDENTE" && a.payment)
    .reduce((sum, a) => sum + (a.payment?.priceCents ?? 0), 0);
  const realizadas = filtered.filter((a) => a.status === "CONCLUIDO").length;

  return (
    <div className="relative flex flex-col gap-6">
      <PageBackdrop />
      <Reveal>
        <PageHeader
          title="Financeiro"
          description={
            <>
              Honorários por consulta.{" "}
              {isMedico
                ? "Você vê apenas as suas consultas."
                : isSecretaria
                  ? "Lance e edite pagamentos das consultas."
                  : "Recibos simples — não substituem NFS-e."}
            </>
          }
        />
      </Reveal>
      <Reveal index={1}>
        {/* useSearchParams no client exige Suspense. */}
        <Suspense fallback={null}>
          <FinanceClient
            rows={rows}
            doctors={isManager ? doctors : []}
            cards={
              showCards
                ? { recebidoCents: recebido, pendenteCents: pendente, realizadas }
                : null
            }
            canRecord={isManager || isSecretaria}
            canReceipt={isManager || isMedico}
            periodo={{
              deISO: de.toISOString().slice(0, 10),
              ateISO: ate.toISOString().slice(0, 10),
            }}
          />
        </Suspense>
      </Reveal>
    </div>
  );
}
