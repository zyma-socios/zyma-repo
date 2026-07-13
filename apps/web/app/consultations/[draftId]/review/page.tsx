import Link from "next/link";
import { redirect } from "next/navigation";
import { withTenant } from "@repo/db";
import {
  requireTenant,
  tenantRepositories,
  type TenantContext,
} from "@/lib/tenant";
import { coerceStructured, toFormValues } from "@/lib/prontuario-form";
import { ReviewForm } from "./review-form";
import { ProcessingPoller } from "./processing-poller";
import styles from "../../consultations.module.css";

export const dynamic = "force-dynamic";

export default async function ReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ draftId: string }>;
  searchParams: Promise<{ approved?: string }>;
}) {
  const { draftId } = await params;
  const { approved } = await searchParams;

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
        structured: true,
        appointment: { select: { patient: { select: { name: true } } } },
        entry: { select: { content: true } },
      },
    }),
  );

  if (!draft) redirect("/patients");

  const patientName = draft.appointment.patient.name;

  // Gravação não concluída: nada está sendo estruturado — voltar ao /record.
  // (Sem redirect automático: o modo vive só na URL do /record e se perderia.)
  if (draft.state === "GRAVANDO") {
    return (
      <main className={styles.containerWide}>
        <div>
          <h1 className={styles.title}>Revisão do prontuário</h1>
          <p className={styles.subtitle}>
            Paciente: <strong>{patientName}</strong>
          </p>
        </div>
        <div className={styles.banner}>
          Gravação em andamento — este rascunho ainda não tem transcrição.
        </div>
        <div>
          <Link
            href={`/consultations/${draft.id}/record`}
            className={styles.link}
          >
            Continuar gravação
          </Link>
        </div>
      </main>
    );
  }

  // Pipeline assíncrono rodando (fila real): mostrar progresso e recarregar.
  // Audit de visualização NÃO acontece aqui — nenhum dado clínico é exibido e
  // o poller re-renderiza a cada 2,5s (inundaria a trilha LGPD).
  if (draft.state === "TRANSCREVENDO" || draft.state === "ESTRUTURANDO") {
    return (
      <main className={styles.containerWide}>
        <div>
          <h1 className={styles.title}>Revisão do prontuário</h1>
          <p className={styles.subtitle}>
            Paciente: <strong>{patientName}</strong>
          </p>
        </div>
        <div className={styles.banner} aria-live="polite">
          Estruturando com a IA… isso leva alguns segundos.
        </div>
        <ProcessingPoller maxAttempts={40} />
      </main>
    );
  }

  // Acesso a dado clínico (o prontuário estruturado é exibido) — LGPD, §5.7.
  const { audit } = await tenantRepositories();
  await audit.record({
    action: "prontuario.viewed",
    userId: tenant.userId,
    metadata: { draftId, view: "review", state: draft.state },
  });

  const isApproved = draft.state === "APROVADO";
  // Aprovado → a verdade é o ProntuarioEntry imutável, não o draft.
  const source = isApproved && draft.entry ? draft.entry.content : draft.structured;
  const initial = toFormValues(coerceStructured(source ?? {}));

  return (
    <main className={styles.containerWide}>
      <div>
        <h1 className={styles.title}>Revisão do prontuário</h1>
        <p className={styles.subtitle}>
          Paciente: <strong>{patientName}</strong>
        </p>
      </div>

      {approved === "1" && isApproved && (
        <div className={styles.banner} aria-live="polite">
          Prontuário aprovado e registrado (imutável).
        </div>
      )}

      <ReviewForm draftId={draft.id} initial={initial} approved={isApproved} />
    </main>
  );
}
