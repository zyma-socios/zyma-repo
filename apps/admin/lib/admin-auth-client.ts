"use client";

import { createAuthClient } from "better-auth/react";
import { twoFactorClient } from "better-auth/client/plugins";

/**
 * Cliente Better Auth do Admin (browser) — fala SÓ com a instância isolada do
 * Admin (D1), nunca com a do apps/web.
 *
 * baseURL é omitido de propósito: a página de login e o catch-all /api/auth
 * moram no mesmo app (mesma origem, :3002 em dev). Sem baseURL o client usa a
 * origem atual, então as requisições vão sempre para o próprio Admin — sem
 * precisar de uma env NEXT_PUBLIC extra e sem risco de vazar para outra origem.
 *
 * twoFactorClient habilita o fluxo de segundo fator: quando o sign-in devolve
 * `data.twoFactorRedirect`, a tela de login troca para a etapa de TOTP e chama
 * `twoFactor.verifyTotp`.
 */
export const adminAuthClient = createAuthClient({
  plugins: [twoFactorClient()],
});

export const { signIn, signOut, useSession, twoFactor } = adminAuthClient;
