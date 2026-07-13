import { redirect } from "next/navigation";
import { withTenant } from "@repo/db";
import {
  requireTenant,
  tenantRepositories,
  type TenantContext,
} from "@/lib/tenant";
import { Recorder } from "./recorder";
import styles from "../../consultations.module.css";

export const dynamic = "force-dynamic";

export default async function RecordPage({
  params,
  searchParams,
}: {
  params: Promise<{ draftId: string }>;
  searchParams: Promise<{ mode?: string }>;
}) {
  const { draftId } = await params;
  const { mode: modeParam } = await searchParams;

  let tenant: TenantContext | null = null;
  try {
    tenant = await requireTenant();
  } catch {
    tenant = null;
  }
  if (!tenant) redirect("/login");

  const draft = await withTenant(tenant.tenantId, (tx) =>
    tx.prontuarioDraft.findUnique({
      where: { id: draftId },
      select: {
        id: true,
        state: true,
        appointment: {
          select: { patientId: true, patient: { select: { name: true } } },
        },
      },
    }),
  );

  if (!draft) redirect("/patients");
  // Transcript já salvo / estruturando / pronto / aprovado → a tela certa é a revisão.
  if (draft.state !== "GRAVANDO") {
    redirect(`/consultations/${draftId}/review`);
  }

  // Ditado usa narração de um locutor; o modo vem na URL (o draft não o persiste).
  const mode = modeParam === "DITADO" ? "DITADO" : "AMBIENTE";

  // Defesa em profundidade (LGPD): gravação de ambiente exige Consent registrado,
  // mesmo chegando por URL direta — sem ele, volta para a seleção de modo.
  if (mode === "AMBIENTE") {
    const consent = await withTenant(tenant.tenantId, (tx) =>
      tx.consent.findFirst({ where: { patientId: draft.appointment.patientId } }),
    );
    if (!consent) {
      redirect(`/consultations/new?patientId=${draft.appointment.patientId}`);
    }
  }

  // Acesso a dado clínico do paciente (LGPD, §5.7).
  const { audit } = await tenantRepositories();
  await audit.record({
    action: "prontuario.viewed",
    userId: tenant.userId,
    metadata: { draftId, view: "record" },
  });

  const patientName = draft.appointment.patient.name;

  return (
    <main className={styles.container}>
      <div>
        <h1 className={styles.title}>Gravação da consulta</h1>
        <p className={styles.subtitle}>
          Paciente: <strong>{patientName}</strong>
          {mode === "DITADO" && <span className={styles.badge}>Ditado</span>}
        </p>
      </div>
      <Recorder draftId={draft.id} mode={mode} />
    </main>
  );
}
