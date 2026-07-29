import { z } from "zod";
import { IdSchema, TenantIdSchema } from "./common";
import { DraftStateSchema } from "./enums";

/**
 * Conteúdo clínico estruturado pela IA (formato SOAP adaptado).
 * É a saída do `LLMPort.structure()`, o campo `structured` do rascunho e,
 * uma vez aprovado, o `content` imutável do ProntuarioEntry.
 *
 * Todos os campos são opcionais porque a IA pode não extrair tudo — a revisão
 * humana (médico) completa antes de aprovar.
 */
export const StructuredProntuarioSchema = z.object({
  /** Queixa principal (motivo da consulta). */
  queixaPrincipal: z
    .string()
    .optional()
    .describe("Queixa principal do paciente (motivo da consulta), nas palavras dele"),
  /** História da doença atual (HDA / HPI). */
  historiaDoencaAtual: z
    .string()
    .optional()
    .describe("História da doença atual: início, duração e evolução dos sintomas"),
  /** Evolução desde a última consulta (só em retorno). */
  evolucao: z
    .string()
    .optional()
    .describe(
      "Evolução desde a última consulta e resposta ao tratamento (SÓ em consulta de retorno; vazio na primeira consulta)",
    ),
  /** Antecedentes pessoais e familiares relevantes. */
  antecedentes: z
    .string()
    .optional()
    .describe("Antecedentes pessoais e familiares relevantes (doenças prévias, cirurgias, hábitos)"),
  /** Medicações em uso. */
  medicacoesEmUso: z
    .array(z.string())
    .optional()
    .describe("Medicações em uso pelo paciente — um item por medicação, com dose e adesão quando ditas"),
  /** Alergias conhecidas. */
  alergias: z
    .array(z.string())
    .optional()
    .describe("Alergias conhecidas — um item por alergia"),
  /** Sinais vitais (texto livre estruturado: PA, FC, Tax, etc.). */
  sinaisVitais: z
    .string()
    .optional()
    .describe("Sinais vitais mencionados (PA, FC, FR, Tax, SpO2, peso) — separados do exame físico"),
  /** Exame físico. */
  exameFisico: z
    .string()
    .optional()
    .describe("Achados do exame físico (sem os sinais vitais, que vão em sinaisVitais)"),
  /** Exames complementares e resultados. */
  resultados: z
    .string()
    .optional()
    .describe("Exames complementares solicitados ou trazidos e seus resultados"),
  /** Hipóteses diagnósticas / avaliação (Assessment). */
  hipotesesDiagnosticas: z
    .array(z.string())
    .optional()
    .describe("Hipóteses diagnósticas ou diagnóstico — um item por hipótese (CID quando citado)"),
  /** Conduta / plano terapêutico (Plan). */
  conduta: z
    .string()
    .optional()
    .describe("Conduta / plano terapêutico não medicamentoso e ajustes"),
  /** Prescrições. */
  prescricoes: z
    .array(z.string())
    .optional()
    .describe("Medicamentos prescritos — um item por prescrição, com dose e posologia"),
  /** Observações livres adicionais. */
  observacoes: z
    .string()
    .optional()
    .describe("Outras informações relevantes ditas que não se encaixam nos demais campos"),
});
export type StructuredProntuario = z.infer<typeof StructuredProntuarioSchema>;

/* ── Marcador de conteúdo de DEMONSTRAÇÃO (B8) ──────────────────────────── */

/**
 * Prefixo que os adapters placeholder cravam em todo campo. É a "flag" de que o
 * conteúdo é fictício (sem IA real) — `approveSession` recusa aprovar enquanto
 * ele estiver presente, para que demo nunca vire ProntuarioEntry assinado.
 */
export const DEMO_MARKER = "[DEMONSTRAÇÃO]";

/** True se algum campo de texto do conteúdo carrega o marcador de demonstração. */
export function hasDemoMarker(content: unknown): boolean {
  if (typeof content === "string") return content.includes(DEMO_MARKER);
  if (Array.isArray(content)) return content.some(hasDemoMarker);
  if (content && typeof content === "object") {
    return Object.values(content).some(hasDemoMarker);
  }
  return false;
}

export const ProntuarioDraftSchema = z.object({
  id: IdSchema,
  tenantId: TenantIdSchema,
  appointmentId: IdSchema,
  state: DraftStateSchema,
  /** Chave do objeto de áudio no S3 (SSE-KMS). */
  audioKey: z.string().nullable(),
  /** Transcrição bruta (saída do ASRPort). */
  transcript: z.string().nullable(),
  /** Campos estruturados pela IA (saída do LLMPort). */
  structured: StructuredProntuarioSchema.nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
});
export type ProntuarioDraft = z.infer<typeof ProntuarioDraftSchema>;

/** O prontuário final — imutável após assinatura/aprovação. */
export const ProntuarioEntrySchema = z.object({
  id: IdSchema,
  tenantId: TenantIdSchema,
  draftId: IdSchema,
  content: StructuredProntuarioSchema,
  signedAt: z.date(),
});
export type ProntuarioEntry = z.infer<typeof ProntuarioEntrySchema>;

/* ----------------------------- Inputs / DTOs ----------------------------- */

export const CreateDraftSchema = z.object({
  appointmentId: IdSchema,
  audioKey: z.string().min(1).optional(),
  templateId: IdSchema.optional(),
});
export type CreateDraftInput = z.infer<typeof CreateDraftSchema>;

/** Job do worker do scribe (QStash payload). */
export const ScribeJobSchema = z.object({
  tenantId: TenantIdSchema,
  sessionId: IdSchema,
  draftId: IdSchema,
  audioKey: z.string().min(1),
  // Modo do LLM (B27): DITADO usa o prompt de ditado; ausente = AMBIENTE
  // (diálogo, default). Enum inline para não importar de ./ports (evita ciclo,
  // já que ports.ts importa deste módulo).
  mode: z.enum(["AMBIENTE", "DITADO"]).optional(),
});
export type ScribeJob = z.infer<typeof ScribeJobSchema>;

export const AdvanceDraftSchema = z.object({
  draftId: IdSchema,
  to: DraftStateSchema,
  /** Payload opcional dependendo da transição. */
  audioKey: z.string().optional(),
  transcript: z.string().optional(),
  structured: StructuredProntuarioSchema.optional(),
});
export type AdvanceDraftInput = z.infer<typeof AdvanceDraftSchema>;

/** Aprovação humana — gera o ProntuarioEntry imutável. */
export const ApproveDraftSchema = z.object({
  draftId: IdSchema,
  /** Conteúdo final revisado pelo médico (sobrescreve o estruturado pela IA). */
  content: StructuredProntuarioSchema,
});
export type ApproveDraftInput = z.infer<typeof ApproveDraftSchema>;
