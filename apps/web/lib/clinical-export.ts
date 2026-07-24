import "server-only";
import {
  CLINICAL_EXPORT_OMISSIONS,
  CLINICAL_EXPORT_SCHEMA_VERSION,
  type ClinicalExport,
} from "@repo/contracts";
import { prisma, withTenant } from "@repo/db";

/**
 * Motor de serialização do registro clínico (Épico 23).
 *
 * Construído UMA vez e usado pelos dois fluxos: a portabilidade por paciente
 * (o caso do dia a dia) e a exportação da clínica inteira (a saída no
 * cancelamento). São necessidades diferentes com a mesma serialização.
 *
 * ⚠️ TODA leitura passa por `withTenant`. Este módulo varre muitos pacientes
 * no caso B, e é exatamente o tipo de código onde um `prisma` cru vazaria
 * dado de outra clínica sem ninguém notar — o RLS é fail-closed, então
 * esquecer o contexto devolve zero linhas em vez de dado alheio, mas a
 * disciplina é não depender disso.
 */

export interface PatientRecordResult {
  json: ClinicalExport;
  /** PDFs a incluir no pacote: chave no storage → nome dentro do zip. */
  files: { storageKey: string; path: string }[];
}

/**
 * Monta o registro completo de UM paciente.
 *
 * Não inclui transcrição bruta nem rascunho da IA — decisão registrada em
 * `@repo/contracts/clinical-export`, e declarada no próprio JSON (`omissions`).
 */
export async function buildPatientRecord(
  tenantId: string,
  clinicName: string,
  patientId: string,
): Promise<PatientRecordResult | null> {
  const data = await withTenant(tenantId, async (tx) => {
    const patient = await tx.patient.findUnique({ where: { id: patientId } });
    if (!patient) return null;

    const [appointments, documents, consents] = await Promise.all([
      tx.appointment.findMany({
        where: { patientId },
        orderBy: { startsAt: "asc" },
      }),
      tx.document.findMany({
        where: { patientId },
        orderBy: { createdAt: "asc" },
      }),
      tx.consent.findMany({ where: { patientId }, orderBy: { givenAt: "asc" } }),
    ]);

    /*
     * As notas chegam por Appointment → ProntuarioDraft → ProntuarioEntry.
     * Só entram as APROVADAS (o `ProntuarioEntry` só existe após aprovação),
     * que é precisamente o registro médico-legal.
     */
    const draftIds = await tx.prontuarioDraft.findMany({
      where: { appointment: { patientId } },
      select: { id: true },
    });
    const entries = draftIds.length
      ? await tx.prontuarioEntry.findMany({
          where: { draftId: { in: draftIds.map((d) => d.id) } },
          orderBy: { signedAt: "asc" },
          // Adendos (Épico 30). Nota exportada SEM os adendos afirma algo que o
          // médico já corrigiu — é registro incompleto, não registro enxuto.
          include: { addenda: { orderBy: { createdAt: "asc" } } },
        })
      : [];

    return { patient, appointments, documents, consents, entries };
  });

  if (!data) return null;
  const { patient, appointments, documents, consents, entries } = data;

  // Nome do autor: tabela de auth, sem RLS — ids derivados de linhas já
  // escopadas ao tenant acima.
  /*
   * Quem precisa aparecer como Practitioner: quem APROVOU nota **e** quem
   * ATENDEU consulta.
   *
   * Só `approvedBy` não basta — descoberto na revisão do Épico 27. Uma
   * consulta cancelada, ou de um médico que não usa o scribe, tem `doctorId`
   * sem nota aprovada; o `Encounter` do FHIR referenciava esse profissional e
   * o recurso não estava no bundle. Referência pendurada é o defeito clássico
   * de bundle: o arquivo abre, e metade dos links não resolve.
   *
   * Procedência dos dois: linhas já lidas sob RLS acima. `user` é camada de
   * auth (sem RLS), então o que garante o isolamento é de onde vêm os ids.
   */
  const authorIds = [
    ...new Set(
      [
        ...entries.map((e) => e.approvedBy),
        ...appointments.map((a) => a.doctorId),
        // Autor de ADENDO (Épico 30). Pela mesma razão do `doctorId` acima:
        // quem retificou aparece na nota exportada, e sem entrar aqui viraria
        // outra referência pendurada — o defeito que o Épico 27 consertou.
        ...entries.flatMap((e) => e.addenda.map((a) => a.authorId)),
      ].filter((v): v is string => !!v),
    ),
  ];
  const authors = authorIds.length
    ? await prisma.user.findMany({
        where: { id: { in: authorIds } },
        // `crm` entrou no Épico 27: o Practitioner do FHIR precisa do registro
        // no conselho. É dado profissional público (consta na receita e no
        // atestado), não dado pessoal do médico.
        select: { id: true, name: true, crm: true },
      })
    : [];
  const authorName = new Map(authors.map((a) => [a.id, a.name]));

  const files: PatientRecordResult["files"] = [];
  const slug = patientFolder(patient.name, patient.id);

  const json: ClinicalExport = {
    schemaVersion: CLINICAL_EXPORT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    clinic: { id: tenantId, name: clinicName },
    practitioners: authors.map((a) => ({
      resourceType: "Practitioner" as const,
      id: a.id,
      name: a.name,
      crm: a.crm,
    })),
    patient: {
      resourceType: "Patient",
      id: patient.id,
      name: patient.name,
      birthDate: patient.birthDate?.toISOString() ?? null,
      phone: patient.phone,
      cpf: patient.cpf,
      sex: patient.sex,
      createdAt: patient.createdAt.toISOString(),
    },
    encounters: appointments.map((a) => ({
      resourceType: "Encounter" as const,
      id: a.id,
      startsAt: a.startsAt.toISOString(),
      durationMin: a.durationMin,
      type: a.type,
      status: a.status,
      practitionerId: a.doctorId,
      notes: a.notes,
    })),
    notes: entries.map((e) => ({
      resourceType: "ClinicalNote" as const,
      id: e.id,
      signedAt: e.signedAt.toISOString(),
      icpSignedAt: e.icpSignedAt?.toISOString() ?? null,
      practitionerId: e.approvedBy,
      practitionerName: e.approvedBy ? (authorName.get(e.approvedBy) ?? null) : null,
      contentHash: e.contentHash,
      content: e.content,
      addenda: e.addenda.map((a) => ({
        id: a.id,
        text: a.text,
        createdAt: a.createdAt.toISOString(),
        practitionerId: a.authorId,
        practitionerName: authorName.get(a.authorId) ?? null,
      })),
    })),
    documents: documents.map((d) => {
      // Prefere o PDF ASSINADO quando existir: é a versão com valor legal.
      const key = d.signedPdfKey ?? d.pdfKey;
      /*
       * ⚠️ O `slug` JÁ LEVA o sufixo do id — e isso é correção de um bug do
       * Épico 23 encontrado na revisão do 27.
       *
       * Antes, este caminho era `pacientes/<slug>/...` enquanto a chave real
       * dentro do zip era `pacientes/<slug>-<id8>/...` (o empacotador
       * reescrevia a chave, mas não este valor). Resultado: `registro.json`
       * apontava para um arquivo que não existia no pacote — e o Épico 27
       * levaria o mesmo caminho quebrado para um TERCEIRO arquivo, o FHIR,
       * onde um consumidor automático tentaria resolvê-lo de verdade.
       *
       * Agora a pasta é montada UMA vez, aqui, e o empacotador só usa.
       */
      const path = `pacientes/${slug}/documentos/${sanitizeFileName(d.title)}-${d.id.slice(0, 8)}.pdf`;
      if (key) files.push({ storageKey: key, path });
      return {
        resourceType: "DocumentReference" as const,
        id: d.id,
        kind: d.kind,
        title: d.title,
        createdAt: d.createdAt.toISOString(),
        signatureStatus: d.signatureStatus,
        signedAt: d.signedAt?.toISOString() ?? null,
        file: key ? path : null,
      };
    }),
    consents: consents.map((c) => ({
      resourceType: "Consent" as const,
      id: c.id,
      termVersion: c.termVersion,
      givenAt: c.givenAt.toISOString(),
    })),
    omissions: CLINICAL_EXPORT_OMISSIONS,
  };

  return { json, files };
}

/** Ids dos pacientes da clínica — a varredura do caso B, sob RLS. */
export async function listPatientIds(tenantId: string): Promise<string[]> {
  const rows = await withTenant(tenantId, (tx) =>
    tx.patient.findMany({ select: { id: true }, orderBy: { createdAt: "asc" } }),
  );
  return rows.map((r) => r.id);
}

/**
 * Nome da pasta do paciente dentro do pacote. **Fonte única.**
 *
 * Existe como função exportada por causa de um bug real: o caminho gravado no
 * `registro.json` e a chave usada no zip eram montados em ARQUIVOS DIFERENTES,
 * com fórmulas diferentes — o JSON dizia `pacientes/<nome>/...` e o zip
 * guardava `pacientes/<nome>-<id8>/...`. Os caminhos declarados no pacote
 * apontavam para arquivos que não existiam nele.
 *
 * Passou despercebido no Épico 23 porque ninguém segue caminho de JSON à mão.
 * Ficou grave no 27, quando o mesmo caminho entrou no `attachment.url` do
 * FHIR, onde um consumidor resolve automaticamente.
 *
 * Duas fórmulas separadas voltariam a divergir na próxima mudança; uma função
 * só não tem como.
 *
 * O sufixo do id desempata homônimos: dois "Maria Silva" colapsariam na mesma
 * pasta e um sobrescreveria o outro, em silêncio.
 */
export function patientFolder(patientName: string, patientId: string): string {
  return `${sanitizeFileName(patientName)}-${patientId.slice(0, 8)}`;
}

/** Nome de arquivo seguro: sem acento, sem separador de caminho. */
export function sanitizeFileName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .toLowerCase() || "arquivo";
}
