import type { NextConfig } from "next";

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
};

export default nextConfig;
