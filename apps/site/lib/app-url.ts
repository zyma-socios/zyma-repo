/**
 * URLs do produto (Épico 10). Site institucional: zymaclinic.com.br ·
 * dashboard: dashboard.zymaclinic.com.br. Rotas legais são CANÔNICAS no site.
 */
export const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3001";

export const SIGNUP_URL = `${APP_URL}/signup`;
export const LOGIN_URL = `${APP_URL}/login`;

/** Canônicas locais do site (o footer e as âncoras usam paths internos). */
export const PRIVACY_URL = "/privacidade";
export const TERMS_URL = "/termos";

/** CTA de assinatura com plano pré-selecionado (atravessa signup → cobrança). */
export function signupWithPlanUrl(
  planId: "SOLO" | "CLINICA" | "PRO",
  interval: "month" | "year",
): string {
  const intervalo = interval === "year" ? "anual" : "mensal";
  return `${SIGNUP_URL}?plano=${planId}&intervalo=${intervalo}`;
}
