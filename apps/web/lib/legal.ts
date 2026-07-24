/**
 * Fonte ÚNICA de conteúdo jurídico (LGPD). O TEXTO REAL — base legal, termo de
 * consentimento e política de privacidade — é fornecido e aprovado pelo Dudu
 * (CLAUDE.md §3, guardrail). Enquanto não chega, os textos abaixo são
 * PLACEHOLDERS claramente rotulados: NÃO são cláusula jurídica válida.
 *
 * Trocar aqui (um só arquivo) quando o texto aprovado do Dudu estiver disponível;
 * ao trocar o TERMO, bump em CONSENT_TERM_VERSION para registrar a nova versão.
 */

/** Versão do termo de consentimento de gravação (gravada em Consent.termVersion + AuditLog). */
export const CONSENT_TERM_VERSION = "v1-gravacao-ambiente";

/**
 * Versão do termo de consentimento de CONTATO por WhatsApp — finalidade
 * distinta da gravação (LGPD art. 9º). Gravada em Consent.termVersion quando o
 * paciente autoriza receber lembretes.
 */
export const WHATSAPP_CONTACT_TERM_VERSION = "v1-contato-whatsapp";

/** PENDENTE — texto do Dudu. Mostrado ao marcar que o paciente autoriza contato. */
export const WHATSAPP_CONTACT_TERM_TEXT =
  "[PENDENTE — termo a ser aprovado pelo Dudu] Ao marcar, você confirma que o " +
  "paciente autorizou receber lembretes e mensagens sobre as consultas dele por " +
  "WhatsApp, e pode revogar essa autorização a qualquer momento.";

/** Rota (ou URL externa) da política de privacidade, linkada na UI. */
export const POLICY_URL = "/privacidade";

/** PENDENTE — texto do Dudu. Resumo do termo mostrado antes de registrar o consentimento. */
export const CONSENT_TERM_TEXT =
  "[PENDENTE — termo de consentimento a ser aprovado pelo Dudu] Ao registrar, " +
  "você confirma que informou o paciente sobre a gravação da consulta para fins " +
  "de documentação clínica e obteve a autorização dele.";

/**
 * @deprecated Substituído pelo documento versionado em lib/legal-terms.ts
 * (Épico 7) — a página /privacidade renderiza LEGAL_SECTIONS. Mantido só
 * para histórico; NÃO usar em telas novas.
 */
export const POLICY_PLACEHOLDER =
  "PENDENTE — política de privacidade a ser fornecida e aprovada pelo Dudu.";
