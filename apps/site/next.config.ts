import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";

const nextConfig: NextConfig = {
  // Pacotes internos do monorepo (exportam TS-fonte) transpilados pelo Next.
  // `@repo/core` entrou no Épico 24: a política de scrubbing do Sentry mora lá.
  transpilePackages: ["@repo/ui", "@repo/contracts", "@repo/core"],
};

export default sentryBuildOptions(nextConfig);

/**
 * Envolve a config com o plugin do Sentry (Épico 24).
 *
 * `silent` evita poluir o build. O upload de source map só acontece com
 * SENTRY_AUTH_TOKEN — sem ele o plugin não tenta rede nenhuma, e o build
 * funciona igual em qualquer máquina.
 */
function sentryBuildOptions(config: NextConfig): NextConfig {
  return withSentryConfig(config, {
    silent: true,
    org: process.env.SENTRY_ORG,
    project: process.env.SENTRY_PROJECT,
    authToken: process.env.SENTRY_AUTH_TOKEN,
    sourcemaps: {
      // Apaga o .map do bundle depois de subir: source map servido ao público
      // é o código-fonte no ar.
      deleteSourcemapsAfterUpload: true,
    },
  });
}
