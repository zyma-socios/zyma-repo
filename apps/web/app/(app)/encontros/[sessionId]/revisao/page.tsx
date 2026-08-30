import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { FileClock } from "lucide-react";
import {
  AnamneseQuestionSchema,
  can,
  type StructuredProntuario,
  type TemplateSection,
} from "@repo/contracts";
import { withTenant } from "@repo/db";
import { Button } from "@repo/ui/button";
import { requireAppContext } from "@/lib/app-context";
import { tenantDb } from "@/lib/tenant";
import { ensureAnamneseTemplates } from "@/lib/anamnese";
import { clinicalAccessFor, readDraft, readEntry } from "@/lib/clinical-access";
import { ensureTemplates } from "@/lib/actions/scribe";
import { getSignatureState } from "@/lib/actions/signature";
import { EmptyState } from "@/components/dashboard/empty-state";
import { PageBackdrop } from "@/components/dashboard/page-backdrop";
import { PageHeader } from "@/components/dashboard/page-header";
import { ReviewClient } from "@/components/scribe/review-client";
import { AvisoRetornoDoPsc } from "@/components/assinatura/aviso-retorno-do-psc";
import { SignaturePanel } from "@/components/scribe/signature-panel";

export const dynamic = "force-dynamic";
export const metadata = { title: "Revisão do encontro" };

/** Revisão/aprovação do rascunho — o médico é o autor. */
export default async function RevisaoPage({
  params,
  searchParams,
}: {
  params: Promise<{ sessionId: string }>;
  /*
   * ☠️ O RETORNO DO PSC CHEGA AQUI, e era DESCARTADO — achado A15 do gate
   * `testar-sistema:features`.
   *
   * O painel manda `from: /encontros/${sessionId}/revisao`, e o callback
   * redireciona para cá com `?assinatura=conectada` (ou `&motivo=`). Só que
   * esta página não declarava `searchParams`, então o médico voltava do
   * provedor exatamente para a tela de onde saiu — sem confirmação nenhuma de
   * que a conexão deu certo, e sem explicação nenhuma quando não deu.
   *
   * ⚠️ É o MESMO defeito que a `/encontros` tinha, e o conserto de lá não
   * alcançou aqui porque o `returnTo` aponta para cá no caso comum: quem
   * conecta o certificado está no meio de uma revisão.
   */
  searchParams: Promise<{ assinatura?: string; motivo?: string }>;
}) {
  const { assinatura, motivo } = await searchParams;
  const ctx = await requireAppContext();
  // Conteúdo clínico: gate no SERVIDOR (Épico 14, 1.2). canApprove abaixo é só
  // decoração de UI — esta página entrega transcrição e prontuário estruturado,
  // exatamente o que o ADMIN puro não pode ver (decisão 21/07).
  if (!can(ctx.memberRole, "prontuario", "read_content")) redirect("/");
  const { sessionId } = await params;
  await ensureTemplates();

  const db = await tenantDb();
  const session = await db.consultationSession.findUnique({ where: { id: sessionId } });
  if (!session) notFound();
  if (!session.draftId) redirect(`/encontros/${sessionId}`);

  /*
   * Rascunho e nota pelo PONTO ÚNICO (docs/REGRA-ACESSO-DADO-CLINICO.md).
   *
   * Esta página já é gateada por `read_content` lá em cima, então na prática o
   * conteúdo sempre vem. O ganho não é mudar o comportamento — é o `include:
   * { entry: true }` deixar de existir: era ele que trazia a nota assinada
   * inteira sem ninguém digitar o nome de um campo clínico (§4 do doc).
   */
  const access = clinicalAccessFor(ctx);
  const [draft, patient, templates] = await Promise.all([
    readDraft(db, access, session.draftId),
    db.patient.findUnique({
      where: { id: session.patientId },
      select: { id: true, name: true, birthDate: true },
    }),
    db.prontuarioTemplate.findMany({ orderBy: [{ isDefault: "desc" }, { name: "asc" }] }),
  ]);
  // O registro existe; o que falta é uma dependência (rascunho ainda em
  // processamento/falho, ou paciente indisponível por dado legado). Estado
  // explicativo em vez de 404 — não confundir "recurso inexistente" com
  // "dependência ausente", e não redirecionar de volta para a sessão (evita o
  // ciclo com o guard da página da sessão).
  if (!draft || !patient) {
    return (
      <div className="relative flex flex-col gap-6">
        <PageBackdrop />
        <PageHeader
          breadcrumbs={[
            { label: "Encontros", href: "/encontros" },
            { label: "Encontro", href: `/encontros/${sessionId}` },
            { label: "Revisão" },
          ]}
          title="Revisão indisponível"
        />
        <EmptyState
          icon={<FileClock strokeWidth={1.5} />}
          title={!patient ? "Paciente indisponível" : "Rascunho ainda não está pronto"}
          description={
            !patient
              ? "Não foi possível carregar o paciente desta consulta. Verifique o cadastro do paciente ou fale com quem administra a clínica."
              : "O rascunho da IA ainda está sendo gerado ou não foi concluído. Volte para a consulta para acompanhar o processamento."
          }
          action={
            <>
              <Button asChild>
                <Link href={`/encontros/${sessionId}`}>Voltar para a consulta</Link>
              </Button>
              <Button asChild variant="secondary">
                <Link href="/encontros">Todas as consultas</Link>
              </Button>
            </>
          }
        />
      </div>
    );
  }
  if (draft.state !== "AGUARDANDO_REVISAO" && draft.state !== "APROVADO") {
    redirect(`/encontros/${sessionId}`);
  }

  // Épico 30. `ensureAnamneseTemplates` é seed lazy (mesmo padrão do kanban e
  // do plano de contas): a clínica nova ganha o modelo padrão na primeira vez
  // que abre uma revisão.
  await withTenant(ctx.tenantId, (tx) => ensureAnamneseTemplates(tx, ctx.tenantId));

  // A nota assinada vem pelo helper, e nao mais pendurada no rascunho.
  const entry = await readEntry(db, access, { draftId: draft.id });

  const [documents, shareLinks, signature, addendaRows, anamneseRows] = await Promise.all([
    db.document.findMany({
      where: { patientId: patient.id, ...(entry ? { entryId: entry.id } : {}) },
      orderBy: { createdAt: "desc" },
    }),
    // Share links agora sob RLS (B41): a leitura sai pelo `db` escopado ao
    // tenant. O filtro explícito de tenantId vira defesa em profundidade. Gate
    // de papel (`share:read`, Épico 14, Bloco 6.7): listar links ativos é ver
    // com quem o prontuário foi compartilhado.
    can(ctx.memberRole, "share", "read")
      ? db.patientShareLink.findMany({
          where: { tenantId: ctx.tenantId, patientId: patient.id, revokedAt: null },
          orderBy: { createdAt: "desc" },
          take: 5,
        })
      : Promise.resolve([]),
    getSignatureState(),
    entry
      ? db.prontuarioAddendum.findMany({
          where: { entryId: entry.id },
          orderBy: { createdAt: "asc" },
        })
      : Promise.resolve([]),
    db.anamneseTemplate.findMany({ orderBy: [{ system: "desc" }, { name: "asc" }] }),
  ]);

  // Nome do autor do adendo: `user` é camada de auth (sem RLS), e os ids vêm
  // de linhas já lidas sob RLS acima — mesma procedência do resto da tela.
  const addendumAuthorIds = [...new Set(addendaRows.map((a) => a.authorId))];
  const addendumAuthors = addendumAuthorIds.length
    ? await (await import("@repo/db")).prisma.user.findMany({
        where: { id: { in: addendumAuthorIds } },
        select: { id: true, name: true },
      })
    : [];
  const addendumAuthorName = new Map(addendumAuthors.map((u) => [u.id, u.name]));

  const addenda = addendaRows.map((a) => ({
    id: a.id,
    text: a.text,
    createdAtISO: a.createdAt.toISOString(),
    authorName: addendumAuthorName.get(a.authorId) ?? null,
  }));

  const anamneseTemplates = anamneseRows.map((t) => ({
    id: t.id,
    name: t.name,
    questions: AnamneseQuestionSchema.array().parse(t.questions),
  }));

  // Assinatura ICP (Épico 5): só o autor assina os próprios documentos.
  const signableDocuments = documents
    .filter((d) => d.createdBy === ctx.userId)
    .map((d) => ({
      id: d.id,
      kind: d.kind,
      title: d.title,
      /* 🔴 A hora de emissão desempata dois artefatos do mesmo tipo e do mesmo
         paciente na lista de assinatura — o `title` deles é idêntico, e marcar
         a caixa errada custa uma assinatura ICP-Brasil real. Este `.map`
         DESCARTAVA o campo, enquanto o vizinho (linha ~253) já o passava ao
         `documents-panel`, que o recebia sem usar. */
      createdAtISO: d.createdAt.toISOString(),
      status: d.signatureStatus,
      signedAtISO: d.signedAt?.toISOString() ?? null,
    }));

  return (
    <div className="relative">
      <PageBackdrop />
      {/*
        O retorno do PSC — MESMO componente da `/encontros`, e é por isso que
        ele existe (achado A4: com o JSX inline, desligar o bloco deixava 58
        casos verdes). Aqui é o destino COMUM do `returnTo`, porque quem
        conecta o certificado está no meio de uma revisão.
      */}
      {(assinatura || motivo) && (
        <div className="mb-4">
          <AvisoRetornoDoPsc assinatura={assinatura} motivo={motivo} />
        </div>
      )}
      {/* Título visível é o nome do paciente (hero do ReviewClient) — o h1
          fica sr-only aqui para não duplicar. */}
      <PageHeader
        breadcrumbs={[
          { label: "Encontros", href: "/encontros" },
          { label: "Encontro", href: `/encontros/${sessionId}` },
          { label: "Revisão" },
        ]}
        title="Revisão"
        titleHidden
        className="mb-4"
      />
      <ReviewClient
        sessionId={sessionId}
        encounterType={session.type}
        patient={{ id: patient.id, name: patient.name, hasBirthDate: !!patient.birthDate }}
        templates={templates.map((t) => ({
          id: t.id,
          name: t.name,
          sections: t.sections as unknown as TemplateSection[],
          isDefault: t.isDefault,
        }))}
        initialTemplateId={draft.templateId ?? session.templateId}
        initialStructured={(draft.content?.structured ?? {}) as StructuredProntuario}
        initialEditedFields={(draft.content?.editedFields ?? []) as string[]}
        transcript={draft.content?.transcript ?? null}
        approved={
          entry
            ? {
                entryId: entry.id,
                signedAt: entry.signedAt.toISOString(),
                icpSignedAt: entry.icpSignedAt?.toISOString() ?? null,
                contentHash: entry.contentHash,
                /* Era `entry.content?.content` — a COMPENSAÇÃO do embrulho duplo
                   que o N5 mediu. Esta tela lia certo e o PDF assinado lia
                   errado, pela mesma fronteira; hoje a fronteira entrega o
                   prontuário e ninguém compensa nada. */
                content: entry.content ?? {},
              }
            : null
        }
        addenda={addenda}
        anamneseTemplates={anamneseTemplates}
        // Autoria do Épico 14: quem CONDUZIU o encontro. É o servidor que
        // responde — o cliente só usa para escolher o que mostrar.
        isAuthor={session.professionalId === ctx.userId}
        documents={documents.map((d) => ({
          id: d.id,
          kind: d.kind,
          title: d.title,
          createdAtISO: d.createdAt.toISOString(),
          /* Sprint 2: a 4ª superfície de download precisa da marca (A2). */
          signatureAdapter: d.signatureAdapter ?? null,
        }))}
        shareLinks={shareLinks.map((l) => ({
          id: l.id,
          scope: l.scope,
          expiresAtISO: l.expiresAt.toISOString(),
        }))}
        canApprove={can(ctx.memberRole, "prontuario", "approve")}
        signatureSlot={
          can(ctx.memberRole, "signature", "create") ? (
            <SignaturePanel
              sessionId={sessionId}
              entry={
                entry && entry.approvedBy === ctx.userId
                  ? {
                      id: entry.id,
                      icpSignedAtISO: entry.icpSignedAt?.toISOString() ?? null,
                    }
                  : null
              }
              documents={signableDocuments}
              connected={signature.connected}
              provider={signature.provider}
              expiresAtISO={signature.expiresAtISO}
              hasCrm={signature.hasCrm}
              pscs={signature.pscs}
              modoTeste={signature.modoTeste}
            />
          ) : null
        }
      />
    </div>
  );
}
