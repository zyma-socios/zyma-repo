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

export const LLMStructureRequestSchema = z.object({
  transcript: z.string().min(1),
  /**
   * Modo de captura que gerou o transcript (D4, decisão Yan 13/07):
   * DITADO = narração de um único locutor (o médico ditando pós-consulta) →
   * prompt de narração; AMBIENTE ou ausente = diálogo médico↔paciente (default).
   * MANUAL não passa pelo LLM (o médico digita direto na revisão).
   */
  mode: z.enum(["AMBIENTE", "DITADO"]).optional(),
  /** Dicas opcionais de contexto (especialidade, modelo de nota, etc.). */
  hints: z.record(z.string(), z.string()).optional(),
});
export type LLMStructureRequest = z.infer<typeof LLMStructureRequestSchema>;

/** A saída estruturada do LLM É o prontuário estruturado. */
export const LLMStructureResultSchema = StructuredProntuarioSchema;
export type LLMStructureResult = z.infer<typeof LLMStructureResultSchema>;

/* -------------------------------- Storage (S3) -------------------------------- */

export const PutAudioRequestSchema = z.object({
  /** Chave do objeto (ex.: `${tenantId}/${draftId}/audio.webm`). */
  key: z.string().min(1),
  contentType: z.string().default("audio/webm"),
});
export type PutAudioRequest = z.infer<typeof PutAudioRequestSchema>;

export const PresignedUrlSchema = z.object({
  url: z.string().url(),
  /** Expiração em segundos. */
  expiresIn: z.number().int().positive(),
});
export type PresignedUrl = z.infer<typeof PresignedUrlSchema>;

/* ------------------------------ Assinatura (stub) ------------------------------ */

export const SignatureRequestSchema = z.object({
  /** Conteúdo (ou hash) a assinar — o prontuário aprovado. */
  payloadHash: z.string().min(1),
  signerId: z.string().min(1),
});
export type SignatureRequest = z.infer<typeof SignatureRequestSchema>;

export const SignatureResultSchema = z.object({
  provider: z.string(),
  signatureId: z.string(),
  signedAt: z.coerce.date(),
});
export type SignatureResult = z.infer<typeof SignatureResultSchema>;

/* --------------------------------- WhatsApp ----------------------------------- */

// Os contratos do WhatsApp saíram daqui para `./whatsapp.ts` quando deixaram de
// ser um stub `{to, body}`: o canal é bidirecional (envio + webhook de entrada)
// e o envio proativo exige template aprovado, não texto livre.
