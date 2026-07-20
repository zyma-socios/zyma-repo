import { redirect } from "next/navigation";
import { can } from "@repo/contracts";
import { requireAppContext } from "@/lib/app-context";
import { tenantDb } from "@/lib/tenant";
import { ensureTemplates } from "@/lib/actions/scribe";
import { PageBackdrop } from "@/components/dashboard/page-backdrop";
import { Reveal } from "@/components/dashboard/reveal";
import { NewConsultation } from "@/components/scribe/new-consultation";

export const dynamic = "force-dynamic";

/** Entrada do scribe: consentimento (gate) + paciente. */
export default async function NovaConsultaPage({
  searchParams,
}: {
  searchParams: Promise<{ patient?: string; appointment?: string }>;
}) {
  const ctx = await requireAppContext();
  // RBAC no server: só quem cria prontuário grava (matriz §3.1 — MEDICO).
  if (!can(ctx.memberRole, "prontuario", "create")) redirect("/agenda");

  const { patient, appointment } = await searchParams;
  await ensureTemplates();

  const db = await tenantDb();
  const patients = await db.patient.findMany({
    select: { id: true, name: true },
    orderBy: { name: "asc" },
    take: 1000,
  });

  return (
    <div className="relative flex flex-col gap-6">
      <PageBackdrop />
      <Reveal>
        <h1 className="text-center text-3xl font-bold text-text">Nova consulta</h1>
      </Reveal>
      <Reveal index={1}>
        <NewConsultation
          patients={patients}
          initialPatientId={patient ?? null}
          appointmentId={appointment ?? null}
        />
      </Reveal>
    </div>
  );
}
