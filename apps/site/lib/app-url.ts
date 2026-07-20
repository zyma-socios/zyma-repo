/** URL do app autenticado (CTAs signup/login). Deploy: app.<dominio>. */
export const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

export const SIGNUP_URL = `${APP_URL}/signup`;
export const LOGIN_URL = `${APP_URL}/login`;
export const PRIVACY_URL = `${APP_URL}/privacidade`;
