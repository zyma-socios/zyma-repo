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
