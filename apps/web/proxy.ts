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
  // `verificar/` entrou no sprint 3 da SPEC-ICP-CERTILLION: é a rota que o
  // FARMACÊUTICO abre ao escanear o QR da receita, e ele não tem conta. Atrás do
  // guard ela responderia 307 para /login — o QR impresso no papel viraria um
  // beco, e pela D56 não há backfill que conserte documento já emitido.
  //
  // 🔴 Esta linha e a policy `public_verification_lookup` (migration
  // 20260826150000) são UM passo só: com a rota liberada e sem a policy, a
  // página dá 404 em protocolo válido; com a policy e sem a rota, ninguém chega
  // à página. Quebrar qualquer metade falha em SILÊNCIO.
  //
  // ⚠️ Note que esta "allowlist" não é lista: é um negative lookahead. Ler o
  // arquivo e achar a palavra NÃO prova que a rota responde — este arquivo já
  // enganou o projeto quatro vezes (robots.txt, api/public, api/csp-report,
  // api/health), sempre parecendo certo na leitura. Quem prova é o AC-3.3.1,
  // que faz curl SEM cookie e exige 200.
  matcher: [
    "/((?!api/auth|api/calendar|api/worker|api/webhooks|api/dev-storage|api/deepgram|api/health|api/public|api/csp-report|robots.txt|sitemap.xml|manifest.webmanifest|p/|verificar/|privacidade|accept-invitation|_next/static|_next/image|favicon.ico|brand|.*\\.(?:svg|png|ico|woff2?)$).*)",
  ],
};
