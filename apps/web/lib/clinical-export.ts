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
        })
      : [];

    return { patient, appointments, documents, consents, entries };
  });

  if (!data) return null;
  const { patient, appointments, documents, consents, entries } = data;

  // Nome do autor: tabela de auth, sem RLS — ids derivados de linhas já
  // escopadas ao tenant acima.
  const authorIds = [
    ...new Set(entries.map((e) => e.approvedBy).filter((v): v is string => !!v)),
  ];
  const authors = authorIds.length
    ? await prisma.user.findMany({
        where: { id: { in: authorIds } },
        select: { id: true, name: true },
      })
    : [];
  const authorName = new Map(authors.map((a) => [a.id, a.name]));

  const files: PatientRecordResult["files"] = [];
  const slug = safeSlug(patient.name);

  const json: ClinicalExport = {
    schemaVersion: CLINICAL_EXPORT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    clinic: { id: tenantId, name: clinicName },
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
    })),
    documents: documents.map((d) => {
      // Prefere o PDF ASSINADO quando existir: é a versão com valor legal.
      const key = d.signedPdfKey ?? d.pdfKey;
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

function safeSlug(value: string): string {
  return sanitizeFileName(value);
}
