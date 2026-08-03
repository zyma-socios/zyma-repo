import { z } from "zod";
import { StructuredProntuarioSchema } from "./prontuario";

/* ------------------------------- ASR (fala→texto) ------------------------------ */

/** Entrada do ASRPort: um áudio referenciado por URL (ex.: presigned S3). */
export const ASRRequestSchema = z.object({
  /** URL acessível do áudio (ex.: presigned URL do S3). */
  audioUrl: z.string().url(),
  /** Tag de idioma IETF. Padrão pt-BR (português do Brasil). */
  language: z.string().default("pt-BR"),
  /** Modelo do provedor (ex.: nova-3). Opcional — o adapter decide o default. */
  model: z.string().optional(),
});
export type ASRRequest = z.infer<typeof ASRRequestSchema>;

export const ASRResultSchema = z.object({
  transcript: z.string(),
  /** Confiança média 0..1, quando o provedor reporta. */
  confidence: z.number().min(0).max(1).optional(),
  language: z.string().optional(),
  /** Duração do áudio em segundos, quando disponível. */
  durationSeconds: z.number().nonnegative().optional(),
});
export type ASRResult = z.infer<typeof ASRResultSchema>;

/* ---------------------------- LLM (texto→estrutura) ---------------------------- */

/**
 * Modo de captura que gerou o transcript (D4, decisão Yan 13/07): DITADO =
 * narração de um único locutor (o médico ditando pós-consulta) → prompt de
 * narração; AMBIENTE ou ausente = diálogo médico↔paciente (default). Só afeta a
 * variante `texto`; `imagem` usa sempre o prompt de importação.
 */
export const LLMModeSchema = z.enum(["AMBIENTE", "DITADO"]);
export type LLMMode = z.infer<typeof LLMModeSchema>;

/**
 * Uma mídia para extração por VISÃO (D43): bytes em base64 + mime. É o worker
 * quem resolve a chave do S3 em bytes ANTES de montar o request — o adapter vive
 * em @repo/core e não tem acesso a storage, então a chave não serviria aqui.
 * Aceita imagem (image/*) e application/pdf (o provedor de visão lê o PDF).
 */
export const LLMImageSchema = z.object({
  /** Conteúdo do arquivo em base64 (sem o prefixo `data:`). */
  data: z.string().min(1),
  /** mime do objeto (image/jpeg, image/png, image/webp, image/heic, application/pdf…). */
  mimeType: z.string().min(1),
});
export type LLMImage = z.infer<typeof LLMImageSchema>;

const LLM_COMMON = {
  mode: LLMModeSchema.optional(),
  /** Dicas opcionais de contexto (especialidade, modelo de nota, etc.). */
  hints: z.record(z.string(), z.string()).optional(),
};

/**
 * União discriminada por `kind` (D43): `texto` (transcrição de áudio/ditado, o
 * fluxo do scribe) ou `imagem` (foto/PDF de prontuário importado, Sprint 2). A
 * saída continua sendo o prontuário estruturado — nada muda a jusante. O `kind`
 * é explícito em todo call-site (o scribe passa `texto`); a saída não muda.
 */
export const LLMStructureRequestSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("texto"), transcript: z.string().min(1), ...LLM_COMMON }),
  z.object({
    kind: z.literal("imagem"),
    images: z.array(LLMImageSchema).min(1).max(10),
    ...LLM_COMMON,
  }),
]);
export type LLMStructureRequest = z.infer<typeof LLMStructureRequestSchema>;

/** A saída estruturada do LLM É o prontuário estruturado. */
export const LLMStructureResultSchema = StructuredProntuarioSchema;
export type LLMStructureResult = z.infer<typeof LLMStructureResultSchema>;

/* -------------------------------- Storage (S3) -------------------------------- */

export const PutAudioRequestSchema = z.object({
  /** Chave do objeto (ex.: `${tenantId}/${draftId}/audio.webm`). */
  key: z.string().min(1),
  contentType: z.string().default("audio/webm"),
  /**
   * Tamanho EXATO (bytes) a assinar no ContentLength do PUT presignado (B34):
   * o S3 recusa um corpo de tamanho diferente, então o cliente não sobe mais do
   * que declarou. Opcional — o upload de áudio do scribe não usa.
   */
  contentLength: z.number().int().positive().optional(),
});
export type PutAudioRequest = z.infer<typeof PutAudioRequestSchema>;

export const PresignedUrlSchema = z.object({
  url: z.string().url(),
  /** Expiração em segundos. */
  expiresIn: z.number().int().positive(),
});
export type PresignedUrl = z.infer<typeof PresignedUrlSchema>;

/* Assinatura ICP: contratos REAIS em ./signature.ts (Épico 5 — o stub antigo
   payloadHash/signerId foi substituído pelo fluxo PSC completo). */

/* WhatsApp: contratos REAIS em ./whatsapp.ts (Fase 2 — lembretes). O stub antigo
   {to, body} foi substituído por WhatsAppOutbound (união template/texto),
   WhatsAppInbound e os contratos de intenção. */
