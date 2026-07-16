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

/** Rota (ou URL externa) da política de privacidade, linkada na UI. */
export const POLICY_URL = "/privacidade";

/** PENDENTE — texto do Dudu. Resumo do termo mostrado antes de registrar o consentimento. */
export const CONSENT_TERM_TEXT =
  "[PENDENTE — termo de consentimento a ser aprovado pelo Dudu] Ao registrar, " +
  "você confirma que informou o paciente sobre a gravação da consulta para fins " +
  "de documentação clínica e obteve a autorização dele.";

/** PENDENTE — texto do Dudu. Corpo da política de privacidade (placeholder). */
export const POLICY_PLACEHOLDER =
  "PENDENTE — política de privacidade a ser fornecida e aprovada pelo Dudu " +
  "(base legal LGPD, finalidade do tratamento, retenção, direitos do titular). " +
  "Este texto é um placeholder e não tem validade jurídica.";
