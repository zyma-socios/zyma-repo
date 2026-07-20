import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pacotes internos do monorepo (exportam TS-fonte) transpilados pelo Next.
  transpilePackages: ["@repo/ui", "@repo/contracts"],
};

export default nextConfig;
