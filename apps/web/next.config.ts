import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";

/**
 * Rotas de DESENVOLVIMENTO (Épico 15, Bloco 1.1).
 *
 * Um `if (NODE_ENV === "production") return 404` dentro do handler não basta:
 * a rota continua MONTADA e compilada no bundle de produção (verificado — ela
 * estava em `.next/server/app-paths-manifest.json`). Aqui a exclusão é de
 * build: arquivos `route.dev.ts` só são reconhecidos como rota fora de
 * produção, então em `next build` eles simplesmente não existem.
 *
 * Para marcar uma rota como dev-only, nomeie o arquivo `route.dev.ts`.
 */
const isProd = process.env.NODE_ENV === "production";

/**
 * Security headers (B39) — o `apps/web` não emitia NENHUM header de segurança
 * (sem `headers()`, sem `proxy.ts` mexendo em resposta, sem `vercel.json`). Em
 * app de dado de saúde isso apaga a defesa em profundidade contra XSS e
 * clickjacking, e o app ficava enquadrável em iframe. Corrige em DUAS camadas
 * de risco distintas — ver `headers()` no fim do config.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ORIGENS EXTERNAS que o app legitimamente usa (descobertas no código, não
 * chutadas — é o que torna a CSP report-only abaixo um relatório CONFIÁVEL):
 *
 * • S3 (áudio do scribe + imagens/PDF do acervo importado): o browser fala
 *   DIRETO com o bucket por URL presignada — `fetch(url, {method:"PUT"})` no
 *   upload (`components/scribe/recorder.tsx`, `presignImportedUpload`) e
 *   `<img>`/`<iframe>` com signed URL na revisão (`imported-record-viewer.tsx`).
 *   O AWS SDK v3 usa virtual-hosted-style: `<bucket>.s3.<region>.amazonaws.com`
 *   (e a variante sem região, legado us-east-1). Precisa em
 *   img/media/frame/connect-src. Em DEV o storage é local e sai pela mesma
 *   origem (`/api/dev-storage`), coberto por `'self'` — por isso a violação de
 *   S3 só apareceria em produção, e é lá que o report-only importa.
 *
 * • Sentry (`NEXT_PUBLIC_SENTRY_DSN`): o SDK do navegador manda evento direto
 *   pro ingest (`instrumentation-client.ts`; não há `tunnel` configurado em
 *   `lib/observability.ts`), host `o<org>.ingest[.<region>].sentry.io`. Só
 *   connect-src.
 *
 * • Stripe / Google OAuth: NÃO entram na CSP. Não há Stripe.js embutido (grep
 *   por `js.stripe.com`/`loadStripe` = vazio; checkout é redirect server-side
 *   com `redirect()` de `next/navigation`), e o login Google é NAVEGAÇÃO para
 *   `accounts.google.com`, não iframe nem form POST da nossa página. Nada a
 *   liberar em frame-src/script-src/form-action por causa deles.
 *
 * • Fontes: `next/font/google` (Inter, em `app/layout.tsx`) auto-hospeda no
 *   build e serve de `/_next/static/media` — mesma origem. `font-src 'self'`
 *   basta; nada de `fonts.gstatic.com`.
 *
 * • QR do encontro (`session-client.tsx`) e previews de download
 *   (`URL.createObjectURL`): `data:` e `blob:` em img/media-src.
 */
const S3_ORIGINS = "https://*.s3.amazonaws.com https://*.s3.*.amazonaws.com";
const SENTRY_INGEST = "https://*.ingest.sentry.io https://*.ingest.us.sentry.io";

/**
 * Monta a Content-Security-Policy. Exportada (junto de `securityHeaders`) só
 * para o teste de regressão `next-config-headers.test.ts` conferir as
 * diretivas sem subir o servidor — o Next só lê o `export default`.
 *
 * Cada `'unsafe-inline'`/`'unsafe-eval'`/`https:` fica DOCUMENTADO abaixo com o
 * motivo, porque a passada de ENFORCEMENT (follow-up) precisa saber o que dá
 * pra apertar e o que é estrutural do Next.
 */
export function buildContentSecurityPolicy(): string {
  // DEV-only: Turbopack/HMR usam `eval` e WebSocket de refresh. Ficam FORA de
  // produção — sem isto o console de dev afogaria o report-only em violações
  // que não existem no bundle publicado, invalidando a leitura do relatório.
  const devScript = isProd ? "" : " 'unsafe-eval'";
  const devConnect = isProd ? "" : " ws: wss: http://localhost:* http://127.0.0.1:*";

  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    // Anti-clickjacking moderno (par do X-Frame-Options DENY, para browser que
    // já ignora o header legado).
    "frame-ancestors 'none'",
    "form-action 'self'",
    // `'unsafe-inline'`: o App Router injeta o bootstrap de hidratação e o
    // payload de streaming como <script> inline SEM nonce próprio. ENFORCEMENT:
    // trocar por CSP com nonce emitido no `proxy.ts` (aí este token cai).
    `script-src 'self' 'unsafe-inline'${devScript}`,
    // `'unsafe-inline'`: Tailwind v4, estilos inline de componentes e o
    // <style> que o `next/font` injeta pro @font-face. Difícil de nonce-ar sem
    // quebrar terceiros; provável que fique mesmo no enforcement.
    "style-src 'self' 'unsafe-inline'",
    // `data:` = QR em dataURL; `blob:` = previews de createObjectURL; S3 = foto
    // do acervo importado por signed URL.
    `img-src 'self' data: blob: ${S3_ORIGINS}`,
    // `blob:` = áudio gravado localmente antes do upload; S3 = mídia servida.
    `media-src 'self' blob: ${S3_ORIGINS}`,
    "font-src 'self'",
    // S3 = PUT presignado do upload + GET do signed URL; Sentry = ingest.
    `connect-src 'self' ${S3_ORIGINS} ${SENTRY_INGEST}${devConnect}`,
    // S3 = PDF do acervo aberto em <iframe> por signed URL.
    `frame-src 'self' ${S3_ORIGINS}`,
    // `blob:` = workers que o Next pode emitir.
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    // Destino das violações (report-only) — o navegador posta `application/
    // csp-report` aqui. A rota filtra ruído de extensão, deduplica e loga no
    // servidor (NUNCA Sentry). `report-uri` é o mecanismo mais amplamente
    // suportado; migrar para `report-to` fica junto do enforcement.
    "report-uri /api/csp-report",
  ];
  return directives.join("; ");
}

/**
 * CAMADA 1 — headers estáticos, ENFORCED (baixo risco de quebrar o app).
 * HSTS com preload porque é app clínico, sempre HTTPS (o header é ignorado
 * pelo browser sobre http://localhost, então não pina o dev). Permissions-
 * Policy: o scribe grava pelo microfone (`getUserMedia({audio:true})`), então
 * `microphone=(self)`; a foto do acervo é `<input type="file">` (NÃO
 * getUserMedia — verificado), então `camera=()`; sem geolocalização e sem
 * Payment Request API (checkout é redirect), então ambos desligados.
 */
export const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(self), geolocation=(), payment=(), usb=(), browsing-topics=()",
  },
];

const nextConfig: NextConfig = {
  pageExtensions: isProd
    ? ["tsx", "ts", "jsx", "js"]
    : ["dev.ts", "tsx", "ts", "jsx", "js"],
  // Pacotes internos do monorepo (exportam TS-fonte) transpilados pelo Next.
  transpilePackages: ["@repo/ui", "@repo/core", "@repo/contracts", "@repo/db"],
  // Dependências server-only pesadas/nativas: mantidas externas (não bundladas).
  serverExternalPackages: [
    "@prisma/client",
    ".prisma/client",
    "@deepgram/sdk",
    "@anthropic-ai/sdk",
    "@aws-sdk/client-s3",
    "@aws-sdk/s3-request-presigner",
  ],

  /**
   * `/consultas` → `/encontros` (Épico 29).
   *
   * A rota foi renomeada junto com o vocabulário do produto, e link antigo
   * existe fora do nosso alcance: e-mail já enviado, aba deixada aberta,
   * favorito do médico. Um 404 depois de renomear é o custo que o usuário paga
   * por uma decisão nossa.
   *
   * `permanent: false` (307) de propósito: 308 fica no cache do navegador
   * praticamente para sempre, e se um dia `/consultas` voltar a significar
   * outra coisa, ninguém consegue mais desfazer na máquina de quem já acessou.
   *
   * `:path*` cobre `/consultas/<id>` e `/consultas/<id>/revisao`. O antigo
   * `/consultas/nova` vira `/encontros/novo` na primeira regra, que precisa
   * vir ANTES da genérica.
   */
  async redirects() {
    return [
      { source: "/consultas/nova", destination: "/encontros/novo", permanent: false },
      { source: "/consultas", destination: "/encontros", permanent: false },
      { source: "/consultas/:path*", destination: "/encontros/:path*", permanent: false },
    ];
  },

  /**
   * Security headers (B39). `source: "/(.*)"` cobre TODA resposta — página,
   * asset e rota de API —, que é o alcance certo pra HSTS/nosniff/anti-frame.
   *
   * CAMADA 1 (estáticos) entra ENFORCED. CAMADA 2 é a CSP em
   * `Content-Security-Policy-Report-Only` DE PROPÓSITO: report-only NÃO bloqueia
   * nada, só reporta "would violate" — o dono decidiu subir assim, medir e só
   * depois travar. A versão enforcing (nome do header sem `-Report-Only`, e
   * provável migração de `script-src` pra nonce via `proxy.ts`) é FOLLOW-UP,
   * depois de observar os reports; por isso as origens acima foram levantadas
   * do código, pra esse relatório valer.
   */
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          ...securityHeaders,
          {
            key: "Content-Security-Policy-Report-Only",
            value: buildContentSecurityPolicy(),
          },
        ],
      },
    ];
  },
};

/**
 * Plugin do Sentry (Épico 24). O upload de source map só roda com
 * SENTRY_AUTH_TOKEN — sem ele o build não toca a rede e funciona em qualquer
 * máquina, igual aos outros adapters.
 *
 * `deleteSourcemapsAfterUpload` importa aqui mais que no site: source map
 * servido ao público é o código-fonte do app clínico no ar.
 */
export default withSentryConfig(nextConfig, {
  silent: true,
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  sourcemaps: { deleteSourcemapsAfterUpload: true },
});
