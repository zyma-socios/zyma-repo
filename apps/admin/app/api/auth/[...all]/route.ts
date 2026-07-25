import { toNextJsHandler } from "better-auth/next-js";
import { adminAuth } from "@/lib/admin-auth";

/**
 * Catch-all da instância Better Auth do Admin (D1). Expõe os endpoints da
 * instância ISOLADA (`adminAuth`) — sign-in, two-factor, sign-out — sob
 * /api/auth/*. Nada aqui toca a auth do apps/web.
 *
 * O endpoint de cadastro (/sign-up/email) fica fechado por `disableSignUp`
 * (ver lib/admin-auth.ts): não há self-signup, conta só via script.
 */
export const { GET, POST } = toNextJsHandler(adminAuth);
