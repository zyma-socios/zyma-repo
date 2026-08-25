import { z } from "zod";
import type { DocumentKind } from "./enums";

/**
 * Assinatura digital ICP-Brasil — contratos do fluxo OAuth2 + PKCE da
 * Certillion (e-Sec) com PSCs em nuvem (VIDaaS, SafeID, RemoteID, NeoID,
 * VaultID, Bird ID...) e certificado local via CERTILLION_SIGNER.
 * O adapter real e o mock ficam atrás do mesmo SignaturePort (@repo/core).
 *
 * ⚠️ Nada aqui tem nome de fornecedor: trocar de PSC ou de intermediário não
 * pode mexer nestes tipos. A fonte da verdade da forma de cada payload é o
 * `docs/certillion/certillion-openapi.yaml`.
 */

/**
 * Identificador de PSC. NÃO é enum fechado de propósito (D50/L4): a lista
 * verdadeira vem de `GET /oauth/psc-info` e cresce sem alteração de código —
 * o próprio OpenAPI do fornecedor lista cinco no enum e sete no exemplo da
 * rota. Fechar aqui faria um PSC novo virar erro de validação nosso.
 */
export const PscProviderSchema = z
  .string()
  .min(1)
  .max(60)
  .regex(/^[A-Z0-9_]+$/, "Identificador de PSC usa só maiúsculas, números e _");
export type PscProvider = z.infer<typeof PscProviderSchema>;

/**
 * Lista de emergência, usada SÓ quando `/psc-info` não responde — a tela de
 * conectar certificado não pode ficar vazia por indisponibilidade de terceiro.
 * Não é a lista canônica e envelhece de propósito.
 */
export const KNOWN_PSC_PROVIDERS = [
  "VIDAAS",
  "SAFEID",
  "REMOTEID",
  "NEOID",
  "VAULTID",
  "BIRDID",
  "DSCLOUD",
  "CERTILLION_SIGNER",
] as const;

/** PSC de certificado LOCAL (A1/A3). Exige o servidor `cloud-ws` (regra R16). */
export const LOCAL_CERTIFICATE_PSC = "CERTILLION_SIGNER";

const PSC_LABELS: Record<string, string> = {
  VIDAAS: "VIDaaS (Valid)",
  SAFEID: "SafeID (Safeweb)",
  REMOTEID: "RemoteID (Certisign)",
  NEOID: "NeoID (Soluti)",
  VAULTID: "VaultID",
  BIRDID: "Bird ID (Soluti)",
  DSCLOUD: "DS Cloud",
  [LOCAL_CERTIFICATE_PSC]: "Certificado no seu computador",
};

/**
 * Rótulo do PSC para a interface. É FUNÇÃO, não `Record`, porque o enum é
 * aberto: um `Record<PscProvider, string>` indexado por `string` devolveria
 * `undefined` sem erro de tipo, e o rótulo faltante apareceria na mensagem de
 * erro que o médico lê ("seu certificado no undefined está sem crédito").
 *
 * @param code identificador do PSC
 * @param fallbackFromApi rótulo que o `/psc-info` devolveu, quando devolveu
 */
export function pscLabel(code: string, fallbackFromApi?: string | null): string {
  /*
   * ⚠️ `Object.hasOwn` e não `PSC_LABELS[code]` direto. Achado do `evaluator`:
   * indexar um objeto literal por string vinda de fora alcança a CADEIA DE
   * PROTÓTIPO — `pscLabel("toString")` devolvia uma **função**, e
   * `pscLabel("__proto__")` um objeto. O `: string` declarado era mentira para
   * essas entradas.
   *
   * Hoje isso é inalcançável: só chamamos sobre `KNOWN_PSC_PROVIDERS`, e o
   * regex `^[A-Z0-9_]+$` do `PscProviderSchema` barra as três chaves (medido).
   * ⛔ Vira alcançável na **feature 2.2**, quando a lista passa a vir do
   * `/psc-info` — que é uma resposta de terceiro. Fechar agora é uma linha;
   * depois seria um bug de produção com cara de impossível.
   */
  if (Object.hasOwn(PSC_LABELS, code)) return PSC_LABELS[code]!;
  return fallbackFromApi ?? "seu provedor de certificado";
}

/**
 * Política de assinatura ICP-Brasil (`SignaturePolicy` do OpenAPI).
 * AD_RB básica · AD_RT com carimbo do tempo · AD_RV validação ·
 * AD_RC completa · AD_RA arquivamento.
 */
export const SignatureProfileSchema = z.enum([
  "AD_RB",
  "AD_RT",
  "AD_RV",
  "AD_RC",
  "AD_RA",
]);
export type SignatureProfile = z.infer<typeof SignatureProfileSchema>;

/**
 * Artefatos que o produto assina. `PRONTUARIO` **não** é membro de
 * `DocumentKind` (o enum tem só RECEITA, ATESTADO e PEDIDO_EXAME) — a chave é
 * a união explícita, senão o mapa não cobre o prontuário.
 */
export type SignableKind = DocumentKind | "PRONTUARIO";

/**
 * O perfil de cada artefato, num mapa único (D51). Na v1 tudo é AD_RB, que é
 * o único perfil precificado; trocar o prontuário para AD_RT quando o preço
 * do carimbo chegar é mudar UMA linha.
 *
 * 🔴 Consequência registrada como gap G1: na v1 o prontuário fica com data de
 * assinatura auto-declarada (relógio do nosso servidor), sem carimbo do tempo.
 */
export const SIGNATURE_PROFILE_BY_KIND: Record<SignableKind, SignatureProfile> = {
  RECEITA: "AD_RB",
  ATESTADO: "AD_RB",
  PEDIDO_EXAME: "AD_RB",
  PRONTUARIO: "AD_RB",
};

/** Estado de assinatura de um Document/ProntuarioEntry. */
export const SignatureStatusSchema = z.enum(["NAO_ASSINADO", "ASSINADO", "ERRO"]);
export type SignatureStatus = z.infer<typeof SignatureStatusSchema>;

/**
 * Credencial da sessão de assinatura: o médico autoriza 1× e assina N vezes
 * pela janela concedida (`scope=signature_session`).
 *
 * ⚠️ `expiresAt` é derivado do `expires_in` que o PSC DEVOLVEU, nunca do
 * lifetime pedido — a regra R6 e o próprio OpenAPI dizem que o PSC decide
 * (o SerproID entrega 15 min; o RemoteID aceita 24 h).
 */
export const SignatureCredentialSchema = z.object({
  /** Token de assinatura do `/oauth/token`. É ele que o `/signature` exige. */
  accessToken: z.string().min(1),
  expiresAt: z.coerce.date(),
  /** Nome no certificado, quando o PSC devolve. */
  subjectName: z.string().nullable().default(null),
  /** `authorized_identification`, disponível só depois do `/token`. */
  cpf: z.string().nullable().default(null),
});
export type SignatureCredential = z.infer<typeof SignatureCredentialSchema>;

/**
 * Durações oferecidas ao médico para a sessão do certificado: 1 h, 4 h e 12 h.
 * É sugestão ao PSC — quem decide a duração real é ele (R6).
 */
export const SIGNATURE_SESSION_OPTIONS = [3600, 14400, 43200] as const;
export type SignatureSessionOption = (typeof SIGNATURE_SESSION_OPTIONS)[number];

export const SignatureSessionOptionSchema = z.union([
  z.literal(3600),
  z.literal(14400),
  z.literal(43200),
]);

/* ── Entradas das actions ─────────────────────────────────────────────── */

export const StartSignatureAuthSchema = z.object({
  pscName: PscProviderSchema.default("VIDAAS"),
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
