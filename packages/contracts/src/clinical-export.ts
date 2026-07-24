import { z } from "zod";

/**
 * Formato do export de registro clínico (Épico 23) — portabilidade LGPD.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ENTRA, E O QUE NÃO ENTRA
 *
 * Entra: cadastro do paciente, as notas de prontuário **assinadas**, os
 * documentos emitidos (PDF), o histórico de consultas e os consentimentos
 * (com versão e data — é prova de base legal e viaja junto).
 *
 * **NÃO entra: transcrição bruta nem rascunho da IA.** Decisão do Fabio,
 * registrada: o registro médico-legal é a nota revisada e aprovada pelo
 * profissional; rascunho e transcrição são meio de produção — tanto que o
 * áudio já é descartado depois do processamento. Levar o bruto multiplicaria
 * o PHI saindo do sistema e exportaria fala não revisada, com erro de ASR,
 * atribuída ao paciente.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE FORMATO
 *
 * O art. 18 pede formato interoperável. FHIR está fora deste épico (é grande
 * e liga na RNDS), mas a modelagem aqui é deliberadamente **próxima de
 * recurso FHIR** para que migrar depois não seja recomeço:
 *
 * - cada bloco é uma coleção de recursos com `resourceType` e `id`;
 * - datas em ISO 8601;
 * - identificadores opacos preservados, para reconciliação;
 * - `schemaVersion` no topo, para o consumidor saber o que espera.
 */

export const CLINICAL_EXPORT_SCHEMA_VERSION = "zyma-clinical-export/1" as const;

export const ExportedPatientSchema = z.object({
  resourceType: z.literal("Patient"),
  id: z.string(),
  name: z.string(),
  birthDate: z.string().nullable(),
  phone: z.string().nullable(),
  cpf: z.string().nullable(),
  sex: z.string().nullable(),
  createdAt: z.string(),
});

export const ExportedEncounterSchema = z.object({
  resourceType: z.literal("Encounter"),
  id: z.string(),
  startsAt: z.string(),
  durationMin: z.number().int(),
  type: z.string(),
  status: z.string(),
  practitionerId: z.string(),
  notes: z.string().nullable(),
});

export const ExportedNoteSchema = z.object({
  resourceType: z.literal("ClinicalNote"),
  id: z.string(),
  /** Aprovação lógica pelo profissional (não a assinatura ICP). */
  signedAt: z.string(),
  /** Assinatura digital ICP-Brasil, quando houver. */
  icpSignedAt: z.string().nullable(),
  practitionerId: z.string().nullable(),
  practitionerName: z.string().nullable(),
  /** sha-256 do conteúdo aprovado — prova de integridade. */
  contentHash: z.string().nullable(),
  /** Conteúdo estruturado da nota, como foi aprovado. */
  content: z.unknown(),
  /**
   * ADENDOS (Épico 30) — retificações posteriores à trava, em ordem
   * cronológica.
   *
   * Entram no pacote por obrigação, não por conveniência: o CFM prevê
   * retificação por adendo, então uma nota exportada SEM os adendos é um
   * registro que afirma algo que o médico já corrigiu. O conteúdo original
   * segue em `content`, intocado — é essa a diferença entre adendo e edição.
   */
  addenda: z
    .array(
      z.object({
        id: z.string(),
        text: z.string(),
        createdAt: z.string(),
        practitionerId: z.string().nullable(),
        practitionerName: z.string().nullable(),
      }),
    )
    .default([]),
});

export const ExportedDocumentSchema = z.object({
  resourceType: z.literal("DocumentReference"),
  id: z.string(),
  kind: z.string(),
  title: z.string(),
  createdAt: z.string(),
  signatureStatus: z.string(),
  signedAt: z.string().nullable(),
  /** Caminho do PDF DENTRO do pacote exportado (zip). */
  file: z.string().nullable(),
});

/**
 * Profissional que assinou alguma nota do pacote.
 *
 * Acrescentado no Épico 27: o `Practitioner` do FHIR precisa do registro no
 * conselho, e as notas só carregavam id e nome. O CRM é dado profissional
 * público (consta na receita e no atestado), não dado pessoal sensível.
 */
export const ExportedPractitionerSchema = z.object({
  resourceType: z.literal("Practitioner"),
  id: z.string(),
  name: z.string().nullable(),
  /** Registro no conselho, quando preenchido no perfil. */
  crm: z.string().nullable(),
});

export const ExportedConsentSchema = z.object({
  resourceType: z.literal("Consent"),
  id: z.string(),
  termVersion: z.string(),
  givenAt: z.string(),
});

export const ClinicalExportSchema = z.object({
  schemaVersion: z.literal(CLINICAL_EXPORT_SCHEMA_VERSION),
  exportedAt: z.string(),
  clinic: z.object({ id: z.string(), name: z.string() }),
  patient: ExportedPatientSchema,
  /** Quem assinou as notas deste pacote (referenciado por `practitionerId`). */
  practitioners: z.array(ExportedPractitionerSchema),
  encounters: z.array(ExportedEncounterSchema),
  notes: z.array(ExportedNoteSchema),
  documents: z.array(ExportedDocumentSchema),
  consents: z.array(ExportedConsentSchema),
  /**
   * O que NÃO está aqui, dito explicitamente. Um export silencioso sobre suas
   * omissões é pior que um incompleto: quem recebe precisa saber que existiu
   * rascunho e que ele não veio, e por quê.
   */
  omissions: z.array(z.object({ what: z.string(), why: z.string() })),
});
export type ClinicalExport = z.infer<typeof ClinicalExportSchema>;

/** As omissões são fixas e documentadas — não variam por clínica. */
export const CLINICAL_EXPORT_OMISSIONS: { what: string; why: string }[] = [
  {
    what: "Transcrição bruta do áudio da consulta",
    why: "O áudio é descartado logo após o processamento e a transcrição é material de trabalho, não o registro. O registro é a nota revisada e aprovada pelo profissional.",
  },
  {
    what: "Rascunho gerado pela IA antes da revisão",
    why: "Meio de produção da nota. O que tem valor médico-legal é a versão aprovada, que está em `notes`.",
  },
];

/** Escopo do export — o que a UI pede e o que a action valida. */
export const ExportScopeSchema = z.enum(["patient", "clinic"]);
export type ExportScope = z.infer<typeof ExportScopeSchema>;

export const RequestPatientExportSchema = z.object({
  patientId: z.string().min(1),
});

/** Janela de validade do artefato gerado. Curta: o pacote é PHI. */
export const EXPORT_LINK_TTL_SECONDS = 15 * 60;

/** Teto de exports por clínica na janela — export é vetor de exfiltração. */
export const EXPORT_RATE_LIMIT = { max: 5, windowMs: 60 * 60 * 1000 } as const;
export const CLINIC_EXPORT_RATE_LIMIT = { max: 1, windowMs: 24 * 60 * 60 * 1000 } as const;

/**
 * Payload do job de export da clínica. Só o id: o worker relê tudo do banco
 * sob RLS, então uma mensagem forjada não consegue mandar exportar dado de
 * outro tenant — o `tenantId` vai junto apenas para abrir o contexto, e o job
 * precisa existir DENTRO dele.
 */
export const ClinicalExportJobPayloadSchema = z.object({
  tenantId: z.string().min(1),
  jobId: z.string().min(1),
});
export type ClinicalExportJobPayload = z.infer<typeof ClinicalExportJobPayloadSchema>;
