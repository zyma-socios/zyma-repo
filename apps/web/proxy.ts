import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * Guard coarse de rota (Next 16 proxy). Só olha a PRESENÇA do cookie de sessão
 * — rápido e sem DB. A checagem fina (sessão válida? tem clínica?) é feita
 * server-side nos layouts/páginas: (onboarding)/layout.tsx, dashboard e raiz.
 */
const AUTH_ROUTES = ["/login", "/signup", "/forgot-password", "/reset-password"];

export default function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSessionCookie = !!getSessionCookie(request);
  const isAuthRoute = AUTH_ROUTES.some((r) => pathname.startsWith(r));

  // Logado em tela de auth → app (a raiz decide entre /onboarding e /dashboard).
  if (hasSessionCookie && isAuthRoute) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  // Não logado fora das rotas públicas de auth → login.
  if (!hasSessionCookie && !isAuthRoute) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  return NextResponse.next();
}

export const config = {
  // Tudo, exceto estáticos, imagens e rotas com auth própria: API de auth,
  // feed ICS (token secreto), worker QStash (assinatura), webhook do Stripe
  // (assinatura HMAC), cron QStash (assinatura), storage local de dev, share
  // do paciente (token + 2º fator) e a página pública /p/.
  //
  // `api/cron` PRECISA estar aqui: o QStash chega sem cookie de sessão, então
  // o guard responderia 307 para /login — e como ele retenta qualquer não-2xx,
  // a varredura entraria em laço de retry até a DLQ, sem nada falhar de forma
  // visível. A autenticação dessa rota é a assinatura do QStash (ou o segredo
  // interno em dev), verificada dentro dela.
  matcher: [
    "/((?!api/auth|api/calendar|api/worker|api/webhooks|api/cron|api/dev-storage|api/share|api/scribe|api/deepgram|p/|privacidade|_next/static|_next/image|favicon.ico|brand|.*\\.(?:svg|png|ico|woff2?)$).*)",
  ],
};
