import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * Guard coarse de `/login` (Next 16 proxy) — a mesma técnica do
 * `apps/web/proxy.ts`, com o escopo menor que o admin realmente precisa.
 *
 * Só olha a PRESENÇA do cookie de sessão do admin — rápido e sem DB. Usa
 * `cookiePrefix: "zyma-admin"` porque esta instância do Better Auth não usa o
 * prefixo padrão (`lib/admin-auth.ts`, `advanced.cookiePrefix`); sem passar
 * isto, `getSessionCookie` nunca encontraria o cookie certo e o guard ficaria
 * sempre em "não logado", inofensivo mas inútil.
 *
 * ⚠️ Só cobre a direção "logado → não deveria ver /login". A direção
 * contrária ("sem sessão → manda pro login") já é feita, server-side, por
 * `requireAdminContext()` no layout do grupo `(admin)` — duplicá-la aqui
 * seria a mesma checagem em dois lugares por nenhum ganho: o admin não tem
 * onboarding nem rota pública além do login, então não existe atalho de
 * latência a proteger como no `web`.
 *
 * Achado: com sessão ativa, `/login` continuava acessível e reexibia o
 * formulário — o admin nunca ganhou o equivalente do redirect que o `web`
 * já tinha.
 */
export default function proxy(request: NextRequest) {
  const hasSessionCookie = !!getSessionCookie(request, {
    cookiePrefix: "zyma-admin",
  });

  if (hasSessionCookie) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/login"],
};
