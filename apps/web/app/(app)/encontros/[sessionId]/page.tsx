import { notFound, redirect } from "next/navigation";
import { AI_QUOTA_ERROR, can } from "@repo/contracts";
import { requireAppContext } from "@/lib/app-context";
import { getAiQuota } from "@/lib/ai-quota";
import { tenantDb } from "@/lib/tenant";
import { CLINICAL_ACCESS_METADATA_ONLY, readDraft } from "@/lib/clinical-access";
import { claimPairing } from "@/lib/actions/scribe";
import { PageBackdrop } from "@/components/dashboard/page-backdrop";
import { PageHeader } from "@/components/dashboard/page-header";
import { Reveal } from "@/components/dashboard/reveal";
import { SessionClient } from "@/components/scribe/session-client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Encontro" };

/**
 * Sessão de consulta: método de captura, gravação (desktop OU celular via QR)
 * e processamento. Estados PRONTA/APROVADA redirecionam para a revisão.
 */
export default async function ConsultaSessionPage({
  params,
  searchParams,
}: {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const ctx = await requireAppContext();
  // Conteúdo clínico: gate no SERVIDOR (Épico 14, 1.2). canStart abaixo é só
  // decoração de UI — não protege a rota. `read_content` exclui o ADMIN puro
  // (decisão 21/07: gestor não lê a consulta).
  if (!can(ctx.memberRole, "prontuario", "read_content")) redirect("/");
  const { sessionId } = await params;
  const { t: pairingToken } = await searchParams;

  const db = await tenantDb();
  const session = await db.consultationSession.findUnique({
    where: { id: sessionId },
  });
  if (!session) notFound();

  // Celular abriu via QR: valida o token de uso único ANTES de renderizar.
  let isPairedDevice = false;
  if (pairingToken) {
    const claim = await claimPairing(sessionId, pairingToken);
    if (!claim.ok) {
      const quotaHit = claim.error === AI_QUOTA_ERROR;
      return (
        <div className="relative mx-auto flex max-w-md flex-col gap-4 pt-10 text-center">
          <PageBackdrop />
          <h1 className="text-h1 text-text">
            {quotaHit ? "Franquia de IA esgotada" : "Pareamento expirado"}
          </h1>
          <p className="text-sm text-text-2">
            {quotaHit
              ? "A franquia de consultas com IA do mês acabou. Use o modo manual no computador ou peça um upgrade do plano."
              : claim.error}
          </p>
        </div>
      );
    }
    isPairedDevice = true;
  }

  // Invariante da revisão: só faz sentido ir para /revisao quando existe um
  // rascunho REVISÁVEL (draft.state ∈ {AGUARDANDO_REVISAO, APROVADO}).
  // SessionState e DraftState não são acoplados no schema, então um PRONTA/
  // APROVADA com draftId nulo (ou draft em PROCESSANDO/FALHOU) faria a revisão
  // redirecionar de volta para cá e gerar ERR_TOO_MANY_REDIRECTS. Guardamos o
  // redirect por essa condição — quebrando o ciclo deste lado.
  if (session.state === "PRONTA" || session.state === "APROVADA") {
    // Só o ESTADO — metadado puro. Passa pelo helper mesmo assim: a trava vale
    // para o MODELO, não para o campo, e é isso que a torna verificável por
    // script (docs/REGRA-ACESSO-DADO-CLINICO.md).
    const draft = session.draftId
      ? await readDraft(db, CLINICAL_ACCESS_METADATA_ONLY, session.draftId)
      : null;
    if (draft && (draft.state === "AGUARDANDO_REVISAO" || draft.state === "APROVADO")) {
      redirect(`/encontros/${sessionId}/revisao`);
    }
  }
  if (session.state === "NOVA") redirect("/encontros/novo");

  const [patient, aiQuota] = await Promise.all([
    db.patient.findUnique({
      where: { id: session.patientId },
      select: { name: true },
    }),
    getAiQuota(ctx.tenantId),
  ]);

  return (
    <div className="relative flex flex-col gap-6">
      <PageBackdrop />
      <Reveal>
        <PageHeader
          breadcrumbs={[
            { label: "Encontros", href: "/encontros" },
            { label: "Sessão" },
          ]}
          title="Consulta em andamento"
          description={patient?.name}
        />
      </Reveal>
      <Reveal index={1}>
        <SessionClient
          sessionId={sessionId}
          patientName={patient?.name ?? "Paciente"}
          initialState={session.state}
          captureMethod={session.captureMethod}
          isPairedDevice={isPairedDevice}
          canStart={can(ctx.memberRole, "prontuario", "create")}
          aiBlocked={aiQuota.exhausted}
          isAdmin={can(ctx.memberRole, "billing", "manage")}
        />
      </Reveal>
    </div>
  );
}
