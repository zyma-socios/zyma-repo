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
  // (assinatura HMAC), storage local de dev (só existe fora de produção),
  // token do Deepgram (a própria rota faz sessão + papel + quota), as páginas
  // públicas /p/ (token + 2º fator) e /accept-invitation (o convidado ainda
  // não tem sessão).
  //
  // `api/health` entrou no Épico 24: um health check atrás do guard de sessão
  // responde 307 para /login, e o monitor lê isso como "no ar" — o pior
  // resultado possível para um health check. Ele é público de propósito e não
  // revela nada além de estado do banco, environment e commit.
  //
  // `robots.txt` e `manifest.webmanifest` entraram no Épico 26, pelo mesmo
  // motivo e com consequência maior: um robots.txt que responde 307 para
  // /login NUNCA é lido por crawler nenhum — ou seja, o arquivo que existe
  // justamente para dizer "não indexe nada disto" não chegava a ser
  // entregue. Só apareceu servindo a rota; lendo o código, parecia certo.
  //
  // `api/public` entrou no D9.3 (mesma armadilha, achada servindo a rota): o
  // catálogo de preços público (`api/public/plan-pricing`, que o apps/site
  // consome) respondia 307 para /login atrás do guard — ou seja, NÃO era
  // público. É público de propósito (catálogo, sem PII, sem tenant) e o site
  // depende dele. Cacheado (ISR), não revela nada além do preço já exibido.
  //
  // `api/csp-report` (follow-up do B39): o navegador posta a violação de CSP
  // SEM sessão. Atrás do guard, o report viraria 307 para /login e nunca
  // chegaria — o mesmo tipo de armadilha do robots.txt. A rota se protege
  // sozinha (rate limit + teto de corpo).
  matcher: [
    "/((?!api/auth|api/calendar|api/worker|api/webhooks|api/dev-storage|api/deepgram|api/health|api/public|api/csp-report|robots.txt|sitemap.xml|manifest.webmanifest|p/|privacidade|accept-invitation|_next/static|_next/image|favicon.ico|brand|.*\\.(?:svg|png|ico|woff2?)$).*)",
  ],
};
