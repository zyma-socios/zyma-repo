import { redirect } from "next/navigation";
import { withTenant } from "@repo/db";
import { requireTenant, type TenantContext } from "@/lib/tenant";
import { ModeSelector } from "./mode-selector";
import styles from "../consultations.module.css";

export const dynamic = "force-dynamic";

export default async function NewConsultationPage({
  searchParams,
}: {
  searchParams: Promise<{ patientId?: string; appointmentId?: string }>;
}) {
  const { patientId, appointmentId } = await searchParams;
  if (!patientId && !appointmentId) redirect("/patients");

  let tenant: TenantContext | null = null;
  try {
    tenant = await requireTenant();
  } catch {
    tenant = null;
  }
  if (!tenant) redirect("/login");

  const data = await withTenant(tenant.tenantId, async (tx) => {
    // A partir de um agendamento (agenda) ou de um paciente (walk-in).
    let resolvedPatientId = patientId ?? null;
    if (!resolvedPatientId && appointmentId) {
      const appt = await tx.appointment.findUnique({
        where: { id: appointmentId },
        select: { patientId: true },
      });
      resolvedPatientId = appt?.patientId ?? null;
    }
    if (!resolvedPatientId) return null;

    const patient = await tx.patient.findUnique({
      where: { id: resolvedPatientId },
      select: { id: true, name: true },
    });
    if (!patient) return null;
    const consent = await tx.consent.findFirst({
      where: { patientId: resolvedPatientId },
    });
    return { patient, hasConsent: Boolean(consent) };
  });

  if (!data) redirect("/patients");

  return (
    <main className={styles.container}>
      <div>
        <h1 className={styles.title}>Nova consulta</h1>
        <p className={styles.subtitle}>
          Paciente: <strong>{data.patient.name}</strong>
        </p>
      </div>

      <ModeSelector
        patientId={data.patient.id}
        hasConsent={data.hasConsent}
        appointmentId={appointmentId}
      />

      <p className={`${styles.hint}`}>
        A IA auxilia o preenchimento; você revisa e aprova todo rascunho
        (CFM 2.454/2026).
      </p>
    </main>
  );
}
