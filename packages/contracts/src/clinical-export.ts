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

/**
 * A versão do contrato do pacote exportado.
 *
 * 🔴 A REGRA DE EVOLUÇÃO, e ela precisava ficar EXPLÍCITA (achado C3 do gate
 * `testar-sistema:features`; decidida pelo dono em 25/08/2026):
 *
 *   **Campo NOVO e OPCIONAL não sobe a versão.** Consumidor que já lê `/1`
 *   continua lendo, porque nada que ele conhecia mudou de forma ou sumiu.
 *
 *   **Sobe a versão** quem: remove campo, renomeia campo, muda o TIPO de um
 *   campo existente, ou muda o significado de um valor já emitido.
 *
 * ⚠️ Isto estava IMPLÍCITO, e implícito não serve: o `signatureAdapter` foi
 * acrescentado ao manifesto no sprint 2 da `SPEC-ICP-CERTILLION` sem que
 * ninguém pudesse dizer, olhando o contrato, se aquilo era `/1` ou `/2`.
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
  /**
   * Qual adapter produziu a assinatura — `"mock"` | `"certillion"` | `null`.
   *
   * Mesma razão do campo homônimo em `ExportedDocumentSchema` (D63), aplicada
   * ao irmão: um `icpSignedAt` preenchido AFIRMA, num arquivo legível por
   * máquina, que o prontuário foi assinado — e sem isto ninguém consegue
   * distinguir a assinatura de teste da real.
   *
   * ⚠️ Ficou de fora na primeira passada da D63 e foi o gate que apontou
   * (achado C4). Acrescentar campo opcional não sobe o `schemaVersion` — ver a
   * regra de evolução na constante.
   */
  signatureAdapter: z.string().nullable().optional(),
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
  /**
   * 🔴 QUAL ADAPTER PRODUZIU A ASSINATURA — `"mock"` | `"certillion"` | `null`.
   *
   * ☠️ Sem este campo o manifesto **AFIRMA** `signatureStatus: "ASSINADO"`
   * sobre uma assinatura de teste, num arquivo legível por MÁQUINA. As outras
   * superfícies do produto apenas omitiam um aviso a uma pessoa; esta declara
   * um fato falso a um consumidor automático — e este mesmo caminho vira FHIR
   * no Épico 27, onde alguém tentaria resolver a assinatura de verdade.
   *
   * ⚠️ `null` significa **"não sabemos"** (documento anterior à migration do
   * sprint 2 da `SPEC-ICP-CERTILLION`), e não "certillion". Consumidor que
   * precise decidir sobre validade deve tratar `null` como desconhecido.
   *
   * Opcional de propósito: acrescentá-lo NÃO sobe o `schemaVersion` — ver a
   * regra de evolução na constante.
   */
  signatureAdapter: z.string().nullable().optional(),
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

/**
 * Registro clínico IMPORTADO de papel (D40/D42 · Sprint 2, feature 2.4).
 *
 * NÃO é nota assinada: o ARQUIVO original é o registro; a `extraction` é índice
 * auxiliar da IA que nunca passou pela aprovação do médico (D40). Por isso viaja
 * com `origem: "importado"` declarado e, no FHIR, vira DocumentReference — jamais
 * Composition. A badge de D41 (`IMPORTED_RECORD_BADGE_TEXT`) marca a origem nas
 * quatro superfícies; no pacote, a marca é este campo + a tarja do PDF + o
 * parágrafo do LEIA-ME.
 */
export const ExportedImportedRecordSchema = z.object({
  resourceType: z.literal("ImportedRecord"),
  id: z.string(),
  /** Marca de origem — este registro não passou pela aprovação da Zyma (D40/D41). */
  origem: z.literal("importado"),
  title: z.string(),
  /** Data ESCRITA NO PAPEL, quando legível (não é o `createdAt`). */
  sourceDate: z.string().nullable(),
  pageCount: z.number().int(),
  mimeType: z.string(),
  /**
   * Arquivo(s) ORIGINAL(is) dentro do pacote (zip). Um PDF é um único caminho;
   * um conjunto de fotos é um caminho por página. Sem URL absoluta: o zip é
   * autocontido, como nos documentos emitidos.
   */
  files: z.array(z.object({ path: z.string(), contentType: z.string() })),
  /**
   * Extração da IA (os 13 campos canônicos do prontuário) — CONTEÚDO CLÍNICO,
   * lido só sob o gate `prontuario:read_content`. `null` quando não há extração:
   * exporta-se o arquivo SEM seção de extração, sem placeholder vazio.
   */
  extraction: z.unknown(),
});
export type ExportedImportedRecord = z.infer<typeof ExportedImportedRecordSchema>;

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
  /**
   * Registros importados de papel (D40/D42). Arquivo original + extração da IA.
   * NÃO entram nas `omissions`: são exportados, com a origem declarada — o que
   * segue omitido é só a transcrição bruta e o rascunho de IA.
   */
  importedRecords: z.array(ExportedImportedRecordSchema),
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

/**
 * Teto de exports por clínica na janela — export é vetor de exfiltração.
 *
 * `kind: "write"` (fail-closed no rate-limit sobre Upstash, 31/08/2026): um
 * zip do prontuário inteiro é o pior raio de alcance do sistema num único
 * arquivo — se o backing store do rate-limit cair, a barreira do `Map`/Redis
 * não pode virar "sem barreira nenhuma" só porque é a PRIMEIRA das duas
 * camadas (a durável, no Postgres, é a garantia — ver `guard()` em
 * `apps/web/lib/actions/clinical-export.ts`).
 */
export const EXPORT_RATE_LIMIT = {
  max: 5,
  windowMs: 60 * 60 * 1000,
  kind: "write",
} as const;
export const CLINIC_EXPORT_RATE_LIMIT = {
  max: 1,
  windowMs: 24 * 60 * 60 * 1000,
  kind: "write",
} as const;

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
