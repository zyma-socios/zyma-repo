import { z } from "zod";
import { IdSchema, TenantIdSchema } from "./common";
import {
  CaptureMethodSchema,
  SecondFactorTypeSchema,
  SessionStateSchema,
  ShareScopeSchema,
} from "./enums";
import { StructuredProntuarioSchema, type StructuredProntuario } from "./prontuario";

/* ── Campos canônicos do prontuário (a saída do LLM é SEMPRE canônica) ────
 * Os templates (SOAP adaptado/clássico/custom) só REAGRUPAM estes campos
 * em seções de apresentação — o dado embaixo não muda de formato.        */

export type CanonicalFieldKey = keyof z.infer<typeof StructuredProntuarioSchema>;

export interface CanonicalFieldMeta {
  label: string;
  kind: "text" | "textarea" | "list";
}

export const CANONICAL_FIELDS: Record<CanonicalFieldKey, CanonicalFieldMeta> = {
  queixaPrincipal: { label: "Queixa principal", kind: "text" },
  historiaDoencaAtual: { label: "História da doença atual", kind: "textarea" },
  evolucao: { label: "Evolução", kind: "textarea" },
  antecedentes: { label: "Antecedentes", kind: "textarea" },
  medicacoesEmUso: { label: "Medicações em uso", kind: "list" },
  alergias: { label: "Alergias", kind: "list" },
  sinaisVitais: { label: "Sinais vitais", kind: "text" },
  exameFisico: { label: "Exame físico", kind: "textarea" },
  resultados: { label: "Exames e resultados", kind: "textarea" },
  hipotesesDiagnosticas: { label: "Hipóteses diagnósticas", kind: "list" },
  conduta: { label: "Conduta / plano", kind: "textarea" },
  prescricoes: { label: "Prescrições", kind: "list" },
  observacoes: { label: "Observações", kind: "textarea" },
};

export const CanonicalFieldKeySchema = z.enum(
  Object.keys(CANONICAL_FIELDS) as [CanonicalFieldKey, ...CanonicalFieldKey[]],
);

/* ── Campo canônico ↔ texto editável (revisão de prontuário e de importado) ──
 *
 * A revisão do scribe (review-client) e a do registro importado (SPEC 2.3)
 * fazem a MESMA conversão: cada campo canônico vira uma string editável (as
 * LISTAS, um item por linha) e volta. Fica aqui — puro, testável sem DOM —
 * porque a UI de apps/web não tem runner (P14), e é onde o descarte de "campo
 * fantasma" (chave fora dos 13) fica PROVADO por teste, espelhando no cliente o
 * strip que o Zod já faz no servidor (UpdateImportedRecordExtractionSchema).
 */

/** Um campo canônico → string editável (lista = 1 item por linha). */
export function canonicalFieldToText(key: CanonicalFieldKey, value: unknown): string {
  if (CANONICAL_FIELDS[key].kind === "list") {
    return (Array.isArray(value) ? (value as unknown[]) : []).map((v) => String(v)).join("\n");
  }
  return typeof value === "string" ? value : "";
}

/** String editável → valor canônico (lista via split por linha; vazio → undefined). */
export function canonicalFieldFromText(
  key: CanonicalFieldKey,
  text: string,
): string | string[] | undefined {
  if (CANONICAL_FIELDS[key].kind === "list") {
    return text
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
  }
  return text.trim() || undefined;
}

/**
 * Extração (possivelmente com CAMPO FANTASMA ou valor não-objeto) → mapa
 * editável dos 13 campos. Itera SÓ as chaves canônicas: chave fora do schema é
 * DESCARTADA aqui e nunca vira campo na tela.
 */
export function structuredToEditableFields(source: unknown): Record<CanonicalFieldKey, string> {
  const src: Record<string, unknown> =
    source && typeof source === "object" && !Array.isArray(source)
      ? (source as Record<string, unknown>)
      : {};
  return Object.fromEntries(
    (Object.keys(CANONICAL_FIELDS) as CanonicalFieldKey[]).map((k) => [
      k,
      canonicalFieldToText(k, src[k]),
    ]),
  ) as Record<CanonicalFieldKey, string>;
}

/**
 * Mapa editável → StructuredProntuario, OMITINDO campos vazios (os 13 são
 * opcionais). Esvaziar tudo é permitido (D40: a extração é conveniência, o
 * arquivo é a verdade) e resulta em `{}`.
 */
export function editableFieldsToStructured(values: Record<string, string>): StructuredProntuario {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(CANONICAL_FIELDS) as CanonicalFieldKey[]) {
    const v = canonicalFieldFromText(k, values[k] ?? "");
    if (v !== undefined && !(Array.isArray(v) && v.length === 0)) out[k] = v;
  }
  return out as StructuredProntuario;
}

/* ── Templates de nota ────────────────────────────────────────────────── */

export const TemplateSectionSchema = z.object({
  label: z.string().min(1),
  keys: z.array(CanonicalFieldKeySchema).min(1),
});
export type TemplateSection = z.infer<typeof TemplateSectionSchema>;

export const ProntuarioTemplateSchema = z.object({
  id: IdSchema,
  tenantId: TenantIdSchema,
  name: z.string().min(1),
  sections: z.array(TemplateSectionSchema).min(1),
  isDefault: z.boolean(),
});
export type ProntuarioTemplate = z.infer<typeof ProntuarioTemplateSchema>;

/** Seeds por clínica (lazy na 1ª consulta). */
export const DEFAULT_TEMPLATES: { name: string; isDefault: boolean; sections: TemplateSection[] }[] = [
  {
    name: "SOAP adaptado",
    isDefault: true,
    sections: [
      { label: "Queixa e história", keys: ["queixaPrincipal", "historiaDoencaAtual", "evolucao", "antecedentes"] },
      { label: "Medicações e alergias", keys: ["medicacoesEmUso", "alergias"] },
      { label: "Exame", keys: ["sinaisVitais", "exameFisico", "resultados"] },
      { label: "Avaliação", keys: ["hipotesesDiagnosticas"] },
      { label: "Plano", keys: ["conduta", "prescricoes", "observacoes"] },
    ],
  },
  {
    name: "SOAP clássico",
    isDefault: false,
    sections: [
      { label: "Subjetivo", keys: ["queixaPrincipal", "historiaDoencaAtual", "evolucao", "antecedentes"] },
      { label: "Objetivo", keys: ["sinaisVitais", "exameFisico", "resultados", "medicacoesEmUso", "alergias"] },
      { label: "Avaliação", keys: ["hipotesesDiagnosticas"] },
      { label: "Plano", keys: ["conduta", "prescricoes", "observacoes"] },
    ],
  },
];

/**
 * Cobertura dos campos canônicos por um modelo de nota (B26). Um template é uma
 * PARTIÇÃO dos 13 campos: cada um em exatamente uma seção. `missing` = campo em
 * nenhuma seção (ficaria invisível na revisão se o LLM o preenchesse);
 * `duplicated` = campo em mais de uma (apareceria repetido). Puro e testável.
 */
export function noteTemplateCoverage(sections: TemplateSection[]): {
  missing: CanonicalFieldKey[];
  duplicated: CanonicalFieldKey[];
} {
  const count = new Map<CanonicalFieldKey, number>();
  for (const section of sections) {
    for (const key of section.keys) count.set(key, (count.get(key) ?? 0) + 1);
  }
  const all = Object.keys(CANONICAL_FIELDS) as CanonicalFieldKey[];
  return {
    missing: all.filter((k) => !count.has(k)),
    duplicated: all.filter((k) => (count.get(k) ?? 0) > 1),
  };
}

/** Salvar (criar/editar) um modelo de nota. Valida a partição dos 13 campos. */
export const SaveNoteTemplateSchema = z
  .object({
    id: IdSchema.optional(),
    name: z.string().trim().min(1, "Dê um nome ao modelo.").max(60),
    sections: z.array(TemplateSectionSchema).min(1, "Crie ao menos uma seção."),
  })
  .superRefine((val, ctx) => {
    const { missing, duplicated } = noteTemplateCoverage(val.sections);
    if (duplicated.length > 0) {
      ctx.addIssue({
        code: "custom",
        message: `Campo em mais de uma seção: ${duplicated.map((k) => CANONICAL_FIELDS[k].label).join(", ")}.`,
      });
    }
    if (missing.length > 0) {
      ctx.addIssue({
        code: "custom",
        message: `Todo campo precisa estar em uma seção. Faltam: ${missing.map((k) => CANONICAL_FIELDS[k].label).join(", ")}.`,
      });
    }
  });
export type SaveNoteTemplateInput = z.infer<typeof SaveNoteTemplateSchema>;

export const DeleteNoteTemplateSchema = z.object({ id: IdSchema });
export const SetDefaultNoteTemplateSchema = z.object({ id: IdSchema });

/* ── Sessão de consulta (fluxo do scribe) ─────────────────────────────── */

export const ConsultationSessionSchema = z.object({
  id: IdSchema,
  tenantId: TenantIdSchema,
  appointmentId: IdSchema.nullable(),
  patientId: IdSchema,
  professionalId: IdSchema,
  state: SessionStateSchema,
  captureMethod: CaptureMethodSchema.nullable(),
  draftId: IdSchema.nullable(),
  templateId: IdSchema.nullable(),
});
export type ConsultationSession = z.infer<typeof ConsultationSessionSchema>;

export const StartSessionSchema = z.object({
  patientId: IdSchema,
  appointmentId: IdSchema.optional(),
});

export const RecordConsentSchema = z.object({
  sessionId: IdSchema,
  /** Confirmação explícita do controle de consentimento (checkbox). */
  confirmed: z.literal(true, { error: "Confirme o consentimento do paciente." }),
});

export const ChooseCaptureSchema = z.object({
  sessionId: IdSchema,
  method: CaptureMethodSchema,
});

export const FinalizeRecordingSchema = z.object({
  sessionId: IdSchema,
  audioKey: z.string().min(1),
  mimeType: z.string().default("audio/webm"),
  durationSeconds: z.number().nonnegative().optional(),
});

export const SaveDraftEditsSchema = z.object({
  sessionId: IdSchema,
  structured: StructuredProntuarioSchema,
  editedFields: z.array(CanonicalFieldKeySchema),
  templateId: IdSchema.optional(),
});

export const ApproveSessionSchema = z.object({
  sessionId: IdSchema,
  structured: StructuredProntuarioSchema,
  editedFields: z.array(CanonicalFieldKeySchema),
});

/* ── Compartilhar com o paciente ──────────────────────────────────────── */

export const CreateShareLinkSchema = z.object({
  patientId: IdSchema,
  entryId: IdSchema.optional(),
  scope: ShareScopeSchema,
  /** Validade em dias (7–30, analise-compartilhamento §3). */
  expiresInDays: z.number().int().min(1).max(30).default(7),
  secondFactorType: SecondFactorTypeSchema,
});
export type CreateShareLinkInput = z.infer<typeof CreateShareLinkSchema>;

export const ValidateShareAccessSchema = z.object({
  token: z.string().min(16),
  secondFactor: z.string().trim().min(1, "Informe o código de verificação."),
});
