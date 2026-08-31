import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { differenceInYears } from "date-fns";
import { FileText, Mic, Pencil, Sparkles, Stethoscope } from "lucide-react";
import {
  APPT_TYPE_LABEL,
  can,
  canHardDeletePatient,
  DOCUMENT_KIND_LABEL,
  type StructuredProntuario,
} from "@repo/contracts";
import { prisma } from "@repo/db";
import { Avatar, AvatarFallback } from "@repo/ui/avatar";
import { initials } from "@repo/ui/initials";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Card } from "@repo/ui/card";
import { requireAppContext } from "@/lib/app-context";
import { tenantDb } from "@/lib/tenant";
import {
  clinicalAccessFor,
  readDrafts,
  readEntries,
  readImportedRecords,
} from "@/lib/clinical-access";
import { features } from "@/lib/features";
import { buildPatientBriefing } from "@/lib/briefing";
import {
  formatClinicDate,
  formatClinicDayMonthYearTime,
  formatClinicShortDay,
  formatClinicShortDayDe,
} from "@/lib/date-format";
import { EmptyState } from "@/components/dashboard/empty-state";
import { MetricCard, MetricGrid } from "@/components/dashboard/metric-card";
import { PageHeader } from "@/components/dashboard/page-header";
import { Reveal } from "@/components/dashboard/reveal";
import { MonthCalendar } from "@/components/dashboard/patients/month-calendar";
import { PatientTabs } from "@/components/dashboard/patients/patient-tabs";
import { EditPatientForm } from "@/components/dashboard/patients/edit-patient-form";
import { WhatsAppConsentToggle } from "@/components/pacientes/whatsapp-consent-toggle";
import { PageBackdrop } from "@/components/dashboard/page-backdrop";
import { ExportRecordButton } from "@/components/pacientes/export-record-button";
import { PatientActionsMenu } from "@/components/pacientes/patient-actions-menu";
import { NewEncounterButton } from "@/components/scribe/new-encounter-button";
import {
  DocumentsList,
  type DocumentRow,
} from "@/components/documents/documents-list";
import {
  ImportedRecordsSection,
  ImportedRecordsSectionSkeleton,
  type ImportedRecordRow,
} from "@/components/pacientes/imported-records-section";

export const dynamic = "force-dynamic";
// exportPatientRecord roda como server action DESTA rota e é síncrona (lê N PDFs
// do S3 + zip). O default estoura em paciente com muitos documentos — mesmo teto
// do worker de export da clínica (B10).
export const maxDuration = 300;
export const metadata = { title: "Paciente" };

function maskCpf(cpf: string | null): string | null {
  if (!cpf || cpf.length !== 11) return null;
  return `***.***.${cpf.slice(6, 9)}-${cpf.slice(9)}`;
}

function formatPhone(phone: string | null): string | null {
  if (!phone) return null;
  if (phone.length === 11)
    return `(${phone.slice(0, 2)}) ${phone.slice(2, 7)}-${phone.slice(7)}`;
  if (phone.length === 10)
    return `(${phone.slice(0, 2)}) ${phone.slice(2, 6)}-${phone.slice(6)}`;
  return phone;
}

const SEX_LABEL: Record<string, string> = {
  F: "Feminino",
  M: "Masculino",
  OUTRO: "Outro",
};

export default async function PatientPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const ctx = await requireAppContext();
  const { id } = await params;

  // As permissões só dependem do papel (nenhuma query) — resolvidas antes das
  // leituras para poder paralelizá-las (B22).
  const canEditPatient = can(ctx.memberRole, "patient", "update");
  // SECRETARIA não vê documentos clínicos (matriz §3.1) — aba e card somem.
  const canSeeDocuments = can(ctx.memberRole, "document", "read");
  // ...nem conteúdo de prontuário. O rascunho carrega transcrição e prontuário
  // estruturado, e a entry é a nota assinada: esconder na UI não basta, o
  // servidor não pode mandar isso no payload RSC (Épico 14, Bloco 1.1).
  const canSeeProntuario = can(ctx.memberRole, "prontuario", "read_content");
  // Registrar encontro é do profissional de saúde (matriz §3.1) — gate dos
  // botões "Novo encontro" desta ficha (B29).
  const canRecord = can(ctx.memberRole, "prontuario", "create");
  // Arquivar/excluir paciente é ADMIN (patient:delete).
  const canManagePatient = can(ctx.memberRole, "patient", "delete");

  const db = await tenantDb();
  /*
   * Acesso a conteúdo clínico pelo PONTO ÚNICO (docs/REGRA-ACESSO-DADO-CLINICO.md).
   * Resolvido AQUI (antes da onda de leituras) porque `readImportedRecords`
   * também entra no Promise.all — só depende do papel, nenhuma query.
   */
  const access = clinicalAccessFor(ctx);
  // B22: paciente, agendamentos, documentos e as contagens de exclusão só
  // dependem de `id` — uma onda de Promise.all em vez de leituras SEQUENCIAIS
  // (cada round-trip ao Neon custa ~200ms; ver docs/BUGS.md).
  const [patient, appointmentsBase, patientDocs, deleteLinks, importedRecordRows] =
    await Promise.all([
    db.patient.findUnique({
      where: { id },
      include: {
        stage: true,
        // Opt-in de contato por WhatsApp: existe linha ATIVA de CONTATO_WHATSAPP?
        consents: {
          where: { scope: "CONTATO_WHATSAPP", revokedAt: null },
          select: { id: true },
          take: 1,
        },
      },
    }),
    db.appointment.findMany({
      where: { patientId: id },
      orderBy: { startsAt: "desc" },
    }),
    canSeeDocuments
      ? db.document.findMany({
          where: { patientId: id },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    // Elegibilidade do hard delete (B24) — só ADMIN. Em paralelo, sem custo extra.
    canManagePatient
      ? Promise.all([
          db.consultationSession.count({ where: { patientId: id } }),
          db.document.count({ where: { patientId: id } }),
          db.patientShareLink.count({ where: { patientId: id } }),
          db.consent.count({ where: { patientId: id } }),
          db.financeTransaction.count({ where: { patientId: id } }),
          db.whatsAppThread.count({ where: { patientId: id } }),
          db.clinicalExportJob.count({ where: { patientId: id } }),
          db.importedRecord.count({ where: { patientId: id } }),
        ])
      : Promise.resolve(null),
    // Registros importados — CONTEÚDO CLÍNICO (a extração dos 13 campos): sai
    // pelo PONTO ÚNICO (readImportedRecords), gateado por read_content. A seção
    // inteira já exige read_content; a extração vem em `content` (null sem
    // permissão) e o guard de build reprova ler `extraction` fora daqui.
    canSeeProntuario
      ? readImportedRecords(db, access, { patientId: id }, { orderBy: { createdAt: "desc" } })
      : Promise.resolve([]),
  ]);
  if (!patient) notFound();

  const whatsappOptIn = patient.consents.length > 0;

  /*
   * Rascunhos e notas pelo PONTO ÚNICO (docs/REGRA-ACESSO-DADO-CLINICO.md).
   *
   * Antes: `findMany` com `include: { entry: true }` sob um `if` — funcionava,
   * mas o gate estava na cabeça de quem escreveu, e foi assim que o Épico 14
   * vazou daqui. Agora o `access` acompanha a consulta e o conteúdo vem dentro
   * de `content`, que é `null` sem permissão. A linha do tempo só usa metadado
   * (existe nota? está aprovada?), então ela funciona igual nos dois casos.
   * (`access` já foi resolvido acima, antes da onda de leituras.)
   */
  const drafts = await readDrafts(db, access, {
    appointmentId: { in: appointmentsBase.map((a) => a.id) },
  });
  const entries = drafts.length
    ? await readEntries(db, access, { draftId: { in: drafts.map((d) => d.id) } })
    : [];
  const entryByDraft = new Map(entries.map((e) => [e.draftId, e]));

  const draftByAppointment = new Map(
    drafts.map((d) => [d.appointmentId, { ...d, entry: entryByDraft.get(d.id) ?? null }]),
  );
  const appointments = appointmentsBase.map((a) => ({
    ...a,
    draft: draftByAppointment.get(a.id) ?? null,
  }));

  const now = new Date();
  const active = appointments.filter((a) => a.status !== "CANCELADO");
  const past = active.filter((a) => a.startsAt <= now);
  const future = active.filter((a) => a.startsAt > now);
  const nextReturn = future.at(-1) ?? null; // desc → o último é o mais próximo
  const lastAppointment = past[0] ?? null;

  // Elegibilidade do hard delete (B24): só quando NADA está vinculado. `deleteLinks`
  // (null fora de ADMIN) veio da onda acima; a action reconfere no servidor.
  const canDeletePatient =
    deleteLinks !== null &&
    canHardDeletePatient({
      appointments: appointmentsBase.length, // já carregado — evita 1 query
      consultationSessions: deleteLinks[0],
      documents: deleteLinks[1],
      shareLinks: deleteLinks[2],
      consents: deleteLinks[3],
      financeTransactions: deleteLinks[4],
      whatsAppThreads: deleteLinks[5],
      exportJobs: deleteLinks[6],
      importedRecords: deleteLinks[7],
    });
  const documentsCount = patientDocs.length;

  // Linhas da aba Documentos (mesmo componente-base da página global).
  const issuerIds = [...new Set(patientDocs.map((d) => d.createdBy))];
  const draftIds = [
    ...new Set(
      patientDocs.map((d) => d.draftId).filter((v): v is string => !!v),
    ),
  ];
  const [issuers, docSessions] = await Promise.all([
    issuerIds.length > 0
      ? prisma.user.findMany({
          where: { id: { in: issuerIds } },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
    draftIds.length > 0
      ? db.consultationSession.findMany({
          where: { draftId: { in: draftIds } },
          select: { id: true, draftId: true },
        })
      : Promise.resolve([]),
  ]);
  /*
   * Procedimentos deste paciente (Épico 31). Recorte por `type`, não tabela
   * nova. `DESCARTADA` fica de fora: encontro cancelado não é procedimento
   * realizado.
   */
  const podeVerMetadado = can(ctx.memberRole, "prontuario", "read_metadata");

  const procedimentoRows = podeVerMetadado
    ? await db.consultationSession.findMany({
        where: {
          patientId: patient.id,
          type: "PROCEDIMENTO",
          state: { not: "DESCARTADA" },
        },
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        take: 50,
        select: { id: true, state: true, updatedAt: true, draftId: true },
      })
    : [];

  /*
   * ⚠️ O título vem de `queixaPrincipal` do rascunho — que para um
   * procedimento é o que foi FEITO no paciente ("drenagem de abscesso em
   * antebraço direito"). Isso é CONTEÚDO CLÍNICO, não metadado.
   *
   * A primeira versão desta aba carregava e mostrava esse texto para qualquer
   * um que abrisse a ficha, inclusive SECRETARIA — exatamente o padrão dos dois
   * achados críticos do Épico 14. O gate é `read_content`, e ele é aplicado
   * ANTES da consulta: quem não pode ver não faz o servidor nem ler.
   *
   * Sem essa concessão a aba ainda funciona — mostra que houve procedimento,
   * quando e em que estado. É o que `read_metadata` autoriza.
   */
  const procDraftIds = procedimentoRows
    .map((p) => p.draftId)
    .filter((v): v is string => !!v);
  const procDrafts = procDraftIds.length
    ? await readDrafts(db, access, { id: { in: procDraftIds } })
    : [];
  /*
   * `content` é `null` quando o papel não tem `read_content` — então o título
   * simplesmente não existe para a SECRETARIA, e não por causa de um `if` que
   * alguém precisa lembrar de escrever. O `?.` aqui não é defensivo: é o tipo
   * cobrando o tratamento.
   */
  const tituloPorDraft = new Map(
    procDrafts.map((d) => [
      d.id,
      (d.content?.structured as { queixaPrincipal?: string } | null)?.queixaPrincipal ??
        null,
    ]),
  );
  const procedimentos = procedimentoRows.map((p) => ({
    id: p.id,
    state: p.state,
    updatedAt: p.updatedAt,
    titulo: p.draftId ? (tituloPorDraft.get(p.draftId) ?? null) : null,
  }));

  const issuerName = new Map(issuers.map((u) => [u.id, u.name]));
  const sessionByDraft = new Map(docSessions.map((s) => [s.draftId, s.id]));
  const documentRows: DocumentRow[] = patientDocs.map((doc) => ({
    id: doc.id,
    createdAtISO: doc.createdAt.toISOString(),
    kind: doc.kind,
    title: doc.title,
    patientId: doc.patientId,
    patientName: patient.name,
    issuerName: issuerName.get(doc.createdBy) ?? "—",
    sessionId: doc.draftId ? (sessionByDraft.get(doc.draftId) ?? null) : null,
    signed: !!(doc as { signedPdfKey?: string | null }).signedPdfKey,
    /* Mesma razão do `/documentos` — a marca vem do banco (AC-2.2.3). */
    signatureAdapter: (doc as { signatureAdapter?: string | null }).signatureAdapter ?? null,
  }));

  const age = patient.birthDate
    ? differenceInYears(now, patient.birthDate)
    : null;
  const metaParts = [
    age !== null ? `${age} anos` : null,
    patient.sex ? (SEX_LABEL[patient.sex] ?? null) : null,
    formatPhone(patient.phone),
    maskCpf(patient.cpf),
  ].filter(Boolean);

  /* ── Seções das tabs (server-rendered) ────────────────────────────── */

  const timeline = (
    <section aria-label="Histórico de encontros">
      {past.length === 0 ? (
        <EmptyState
          icon={<Stethoscope strokeWidth={1.5} />}
          title="Sem histórico ainda"
          description="O primeiro encontro deste paciente aparece aqui."
          action={
            canRecord ? (
              <Button asChild size="md">
                <Link href={`/encontros/novo?patient=${patient.id}`}>
                  <Mic aria-hidden className="size-4" strokeWidth={1.5} />
                  Novo encontro
                </Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ol className="relative flex flex-col gap-6 border-l-2 border-border pl-5">
          {past.map((a) => (
            <li key={a.id} className="relative">
              <span
                aria-hidden
                className="absolute -left-[1.65rem] top-1.5 size-3 rounded-full border-2 border-surface bg-primary"
              />
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                {formatClinicDayMonthYearTime(a.startsAt)} · {APPT_TYPE_LABEL[a.type]}
              </p>
              <p className="mt-0.5 text-sm font-semibold">
                Consulta {a.status === "CONCLUIDO" ? "realizada" : "registrada"}
              </p>
              {/* Observação do agendamento (B14): antes só aparecia no bloco da
                  agenda. O handoff pedia data + tipo + queixa na timeline. */}
              {a.notes && <p className="mt-1 text-sm text-text-2">{a.notes}</p>}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {a.draft?.entry ? (
                  // toque-44: alvo de toque de 44px (DS §4.1) sem engordar o
                  // botão sm nem alterar o layout desktop.
                  <Button asChild variant="ghost" size="sm" className="toque-44">
                    <Link href="/encontros">
                      <FileText
                        aria-hidden
                        className="size-4"
                        strokeWidth={1.5}
                      />
                      Ver prontuário
                    </Link>
                  </Button>
                ) : a.draft?.state === "AGUARDANDO_REVISAO" ? (
                  <>
                    <Badge variant="success">Rascunho pronto</Badge>
                    <Button asChild variant="tonal" size="sm" className="toque-44">
                      <Link href="/encontros">Revisar</Link>
                    </Button>
                  </>
                ) : a.draft ? (
                  <Badge variant="info">Processando</Badge>
                ) : (
                  <Badge variant="neutral">Sem prontuário</Badge>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );

  const calendarCard = (
    <Card className="p-6">
      <h3 className="mb-3 text-h3">Dias de consulta</h3>
      <MonthCalendar
        appointmentISO={past.map((a) => a.startsAt.toISOString())}
        returnISO={future.map((a) => a.startsAt.toISOString())}
      />
    </Card>
  );

  const recentDocs = canSeeDocuments ? (
    <Card className="p-6">
      <h3 className="mb-3 text-h3">Documentos recentes</h3>
      {documentRows.length === 0 ? (
        <p className="text-sm text-text-2">
          Nenhum documento ainda. Receitas e atestados gerados nos encontros vão
          aparecer aqui.
        </p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {documentRows.slice(0, 3).map((doc) => (
            <li key={doc.id} className="flex items-start gap-2 text-sm">
              <FileText
                aria-hidden
                className="mt-0.5 size-4 shrink-0 text-primary"
                strokeWidth={1.5}
              />
              <span className="min-w-0">
                <span className="block truncate font-semibold">
                  {DOCUMENT_KIND_LABEL[doc.kind]}
                </span>
                <span className="block text-xs text-text-2">
                  {formatClinicShortDayDe(new Date(doc.createdAtISO))}
                </span>
              </span>
            </li>
          ))}
          <li>
            <Link
              href={`/pacientes/${patient.id}?tab=documentos`}
              className="rounded-sm text-xs font-semibold text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              Ver todos ({documentRows.length})
            </Link>
          </li>
        </ul>
      )}
    </Card>
  ) : null;

  const briefing = buildPatientBriefing({
    name: patient.name,
    age,
    pastCount: past.length,
    lastAppointment: lastAppointment?.startsAt ?? null,
    nextReturn: nextReturn?.startsAt ?? null,
    pendingDrafts: appointments.filter(
      (a) => a.draft?.state === "AGUARDANDO_REVISAO",
    ).length,
    signedEntries: documentsCount,
    stageName: patient.stage?.name ?? null,
  });

  const aiSummary = features.patientSummary ? (
    <Card className="border-primary/30 bg-[linear-gradient(150deg,color-mix(in_srgb,var(--sec-container)_35%,var(--surface))_0%,var(--surface)_55%)] p-6">
      <h3 className="mb-2 inline-flex items-center gap-1.5 text-h3">
        <Sparkles
          aria-hidden
          className="size-4 text-primary"
          strokeWidth={1.5}
        />
        Briefing (Zyma IA)
      </h3>
      <ul className="flex flex-col gap-1.5">
        {briefing.map((line, i) => (
          <li key={i} className="flex gap-2 text-sm leading-relaxed text-text">
            <span
              aria-hidden
              className="mt-2 size-1 shrink-0 rounded-full bg-primary"
            />
            {line}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">
        Resumo automático a partir dos registros deste paciente.
      </p>
    </Card>
  ) : null;

  // "Visão geral" mostra só os últimos encontros + link para o histórico
  // completo (B15): antes renderizava a timeline inteira, idêntica à aba
  // "Histórico". A prévia é compacta de propósito — as ações (revisar rascunho,
  // ver prontuário) vivem no histórico.
  const RECENT_LIMIT = 3;
  const recentEncounters =
    past.length === 0 ? (
      timeline
    ) : (
      <>
        <ol className="relative flex flex-col gap-5 border-l-2 border-border pl-5">
          {past.slice(0, RECENT_LIMIT).map((a) => (
            <li key={a.id} className="relative">
              <span
                aria-hidden
                className="absolute -left-[1.65rem] top-1.5 size-3 rounded-full border-2 border-surface bg-primary"
              />
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                {formatClinicDayMonthYearTime(a.startsAt)} · {APPT_TYPE_LABEL[a.type]}
              </p>
              <p className="mt-0.5 text-sm font-semibold">
                Consulta {a.status === "CONCLUIDO" ? "realizada" : "registrada"}
              </p>
              {a.notes && <p className="mt-1 text-sm text-text-2">{a.notes}</p>}
            </li>
          ))}
        </ol>
        {past.length > RECENT_LIMIT && (
          <div className="mt-6 pl-5">
            <Link
              href={`/pacientes/${patient.id}?tab=consultas`}
              className="inline-flex items-center gap-1 rounded-sm text-sm font-semibold text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              Ver todos os encontros ({past.length})
            </Link>
          </div>
        )}
      </>
    );

  const overview = (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
      {/* <1024: calendário acima do histórico (handoff §7). */}
      <div className="order-2 min-w-0 lg:order-1">
        <h2 className="mb-4 text-h2">Encontros recentes</h2>
        {recentEncounters}
      </div>
      <div className="order-1 flex flex-col gap-4 lg:order-2">
        {calendarCard}
        {aiSummary}
        {recentDocs}
      </div>
    </div>
  );

  const consultasTab = (
    <div className="max-w-2xl sm:max-w-full">
      <h2 className="mb-4 text-h2">Todos os encontros</h2>
      {timeline}
    </div>
  );

  /*
   * Aba de PROCEDIMENTOS (Épico 31).
   *
   * Não é uma entidade nova: procedimento é um TIPO de encontro desde o Épico
   * 29, então esta aba é um recorte da mesma tabela. Criar um modelo
   * `Procedimento` ao lado significaria registrar a mesma coisa em dois lugares
   * — e o Épico 30 já mostrou o custo disso quando decidiu que a anamnese
   * escreve no prontuário em vez de guardar ao lado.
   *
   * Só metadado (o quê, quando, situação): o conteúdo clínico continua atrás do
   * gate de `read_content`, na tela do encontro.
   */
  const procedimentosTab = (
    <div className="max-w-2xl sm:max-w-full">
      <h2 className="mb-4 text-h2">Procedimentos</h2>
      {!podeVerMetadado ? (
        <p className="text-small text-text-2">
          Você não tem acesso ao histórico clínico deste paciente.
        </p>
      ) : procedimentos.length === 0 ? (
        <EmptyState
          icon={<Stethoscope strokeWidth={1.5} />}
          title="Nenhum procedimento registrado"
          description="Procedimentos deste paciente aparecem aqui. Registre um pelo botão Novo encontro, escolhendo o tipo Procedimento."
          action={
            canRecord ? (
              <Button asChild size="md">
                <Link href={`/encontros/novo?patient=${patient.id}`}>
                  <Mic aria-hidden className="size-4" strokeWidth={1.5} />
                  Novo encontro
                </Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ol className="flex flex-col gap-2">
          {procedimentos.map((p) => (
            <li
              key={p.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border bg-surface p-4"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-label text-text">
                  {p.titulo ?? "Procedimento"}
                </p>
                <p className="text-xs tabular-nums text-text-2">
                  {formatClinicDayMonthYearTime(p.updatedAt)}
                </p>
              </div>
              <Badge variant={p.state === "APROVADA" ? "primary" : "success"}>
                {p.state === "APROVADA" ? "Concluído" : "Rascunho"}
              </Badge>
              {canSeeProntuario && (
                <Button asChild variant="secondary" size="md">
                  <Link href={`/encontros/${p.id}/revisao`}>Abrir</Link>
                </Button>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );

  const documentosTab = canSeeDocuments ? (
    <Suspense fallback={null}>
      <DocumentsList documents={documentRows} variant="compact" />
    </Suspense>
  ) : (
    <EmptyState
      icon={<FileText strokeWidth={1.5} />}
      title="Documentos são restritos"
      description="Somente profissionais de saúde e gestão acessam os documentos clínicos do paciente."
    />
  );

  // Registros importados (Sprint 1) — conteúdo clínico: só entra a aba para
  // quem tem read_content. Datas formatadas AQUI (servidor, fuso da clínica).
  const importadosTab = canSeeProntuario ? (
    <Suspense fallback={<ImportedRecordsSectionSkeleton />}>
      <ImportedRecordsSection
        records={importedRecordRows.map(
          (r): ImportedRecordRow => ({
            id: r.id,
            title: r.title,
            mimeType: r.mimeType,
            pageCount: r.pageCount,
            sourceDateLabel: r.sourceDate ? formatClinicDate(r.sourceDate) : null,
            createdAtLabel: formatClinicDate(r.createdAt),
            extractionState: r.extractionState,
            extractionError: r.extractionError,
            // Conteúdo clínico já gateado por read_content (content:null sem
            // permissão) — e a seção só é renderizada com canSeeProntuario.
            extraction: (r.content?.extraction ?? null) as unknown as StructuredProntuario | null,
          }),
        )}
        patientId={patient.id}
        patientName={patient.name}
        canUpload={canRecord}
      />
    </Suspense>
  ) : undefined;

  const dadosTab = (
    <div className="flex flex-col gap-4">
      <EditPatientForm
        patient={{
          id: patient.id,
          name: patient.name,
          birthDateISO: patient.birthDate?.toISOString() ?? null,
          phone: patient.phone,
          cpf: patient.cpf,
          sex: (patient.sex as "F" | "M" | "OUTRO" | null) ?? null,
        }}
      />
      {canEditPatient && (
        <WhatsAppConsentToggle
          patientId={patient.id}
          initialAllowed={whatsappOptIn}
          hasPhone={!!patient.phone}
        />
      )}
    </div>
  );

  return (
    <div className="relative flex flex-col gap-6">
      <PageBackdrop />
      <Reveal>
        {/* Breadcrumb substitui o botão de voltar (Épico 8); o título visível
            é o nome no hero abaixo — o h1 fica sr-only no PageHeader. */}
        <PageHeader
          breadcrumbs={[
            { label: "Pacientes", href: "/pacientes" },
            { label: patient.name },
          ]}
          title={patient.name}
          titleHidden
        />

        {/* Cabeçalho */}
        <section className="relative mt-3 overflow-hidden rounded-lg border border-border bg-surface p-6">
          <svg
            aria-hidden
            viewBox="0 0 400 400"
            fill="none"
            className="pointer-events-none absolute -right-10 -top-14 h-48 w-48 text-primary opacity-[0.06]"
          >
            <g stroke="currentColor" strokeWidth="1.5">
              <path d="M40 120 L130 60" />
              <path d="M130 60 L230 100" />
              <path d="M230 100 L330 40" />
              <path d="M200 180 L130 60" />
            </g>
            <g fill="currentColor">
              <circle cx="40" cy="120" r="6" />
              <circle cx="130" cy="60" r="8" />
              <circle cx="230" cy="100" r="5" />
              <circle cx="330" cy="40" r="7" />
              <circle cx="200" cy="180" r="6" />
            </g>
          </svg>

          <div className="relative flex flex-wrap items-center gap-4">
            <Avatar className="size-16">
              <AvatarFallback className="text-xl">
                {initials(patient.name)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-h2 leading-tight">{patient.name}</p>
                {patient.stage && (
                  <Badge variant="primary">{patient.stage.name}</Badge>
                )}
              </div>
              {metaParts.length > 0 && (
                <p className="mt-1 text-sm text-text-2">
                  {metaParts.join(" · ")}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <NewEncounterButton
                canRecord={canRecord}
                href={`/encontros/novo?patient=${patient.id}`}
              />
              <Button asChild variant="tonal">
                <Link href={`/pacientes/${patient.id}?tab=dados`}>
                  <Pencil aria-hidden className="size-5" strokeWidth={1.5} />
                  Editar
                </Link>
              </Button>
              {/*
                Portabilidade (LGPD art. 18, V) fica AQUI, na ficha, e não
                escondida em Ajustes: quem pede é o paciente, e quem atende é
                quem está com a ficha dele aberta. Só para quem lê conteúdo
                clínico — a action revalida.
              */}
              {canSeeProntuario && <ExportRecordButton patientId={patient.id} />}
              {canManagePatient && (
                <PatientActionsMenu
                  patientId={patient.id}
                  patientName={patient.name}
                  archived={patient.archived}
                  canDelete={canDeletePatient}
                />
              )}
            </div>
          </div>
        </section>
      </Reveal>

      {/* Stats */}
      <Reveal index={1}>
        <MetricGrid columns={4}>
          <MetricCard label="Consultas" value={past.length} />
          <MetricCard
            label="Última consulta"
            value={
              lastAppointment
                ? formatClinicShortDay(lastAppointment.startsAt)
                : "—"
            }
          />
          <MetricCard
            label="Próxima consulta"
            value={
              nextReturn
                ? formatClinicShortDay(nextReturn.startsAt)
                : "—"
            }
          />
          <MetricCard label="Documentos" value={documentsCount} />
        </MetricGrid>
      </Reveal>

      <Reveal index={2}>
        {/* useSearchParams (tabs pela URL) exige Suspense. */}
        <Suspense fallback={null}>
          <PatientTabs
            overview={overview}
            consultas={consultasTab}
            procedimentos={procedimentosTab}
            documentos={documentosTab}
            importados={importadosTab}
            dados={dadosTab}
          />
        </Suspense>
      </Reveal>
    </div>
  );
}
