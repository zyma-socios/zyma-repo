import { z } from "zod";

/**
 * Assinatura digital ICP-Brasil (Épico 5) — contratos do fluxo BRy Integra +
 * PSCs em nuvem (Bird ID, VIDaaS, SafeID...). O adapter real e o mock ficam
 * atrás do mesmo SignaturePort (@repo/core).
 */

/** Provedores de certificado em nuvem (PSC) suportados via BRy Integra. */
export const PscProviderSchema = z.enum([
  "BIRDID",
  "VIDAAS",
  "SAFEID",
  "SERPROID",
  "OUTRO",
]);
export type PscProvider = z.infer<typeof PscProviderSchema>;

export const PSC_PROVIDER_LABEL: Record<PscProvider, string> = {
  BIRDID: "Bird ID (Soluti)",
  VIDAAS: "VIDaaS (Valid)",
  SAFEID: "SafeID (Safeweb)",
  SERPROID: "SerproID",
  OUTRO: "Outro provedor",
};

/**
 * Perfil da assinatura PAdES: ADRT (com carimbo do tempo — prontuário, guarda
 * de 20 anos) · ADRB (básico — documentos avulsos como receita simples).
 */
export const SignatureProfileSchema = z.enum(["ADRB", "ADRT"]);
export type SignatureProfile = z.infer<typeof SignatureProfileSchema>;

/** Estado de assinatura de um Document/ProntuarioEntry. */
export const SignatureStatusSchema = z.enum(["NAO_ASSINADO", "ASSINADO", "ERRO"]);
export type SignatureStatus = z.infer<typeof SignatureStatusSchema>;

/** Credencial de sessão PSC ("modo plantão"): autoriza 1× e assina N vezes. */
export const PscCredentialSchema = z.object({
  /** uuid do certificado no KMS do PSC. */
  uuidCert: z.string().min(1),
  /** URL do serviço KMS do PSC (informada pela BRy no callback). */
  url: z.string().min(1),
  /** Token de acesso da sessão de assinatura. */
  token: z.string().min(1),
  expiresAt: z.coerce.date(),
  subjectName: z.string().nullable(),
  cpf: z.string().nullable(),
});
export type PscCredential = z.infer<typeof PscCredentialSchema>;

/* ── Entradas das actions ─────────────────────────────────────────────── */

export const StartSignatureAuthSchema = z.object({
  pscName: PscProviderSchema.default("BIRDID"),
  /** Path interno de retorno pós-conexão (ex.: a revisão de origem). */
  from: z.string().min(1).max(300).optional(),
});
export type StartSignatureAuthInput = z.infer<typeof StartSignatureAuthSchema>;

export const SignDocumentSchema = z.object({
  documentId: z.string().min(1),
});
export type SignDocumentInput = z.infer<typeof SignDocumentSchema>;

export const SignProntuarioSchema = z.object({
  entryId: z.string().min(1),
});
export type SignProntuarioInput = z.infer<typeof SignProntuarioSchema>;
