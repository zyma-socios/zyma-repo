import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
