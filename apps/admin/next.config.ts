import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";

/**
 * HEADERS DE SEGURANÇA DO PAINEL — a lacuna que o B39 fechou no `apps/web` e
 * que o admin nunca teve.
 *
 * A config do painel foi copiada da do `apps/site` quando ele nasceu, e o
 * bloco de headers ficou para trás: até o sprint 3 o backoffice — que tem poder
 * sobre preço de plano e entitlement de TODA a base — não emitia nenhum dos
 * seis que o app da clínica emite há meses. Achado pelo gate
 * `verificar-seguranca:full` do sprint 3.
 *
 * O que cada um resolve AQUI, que não é o mesmo que no web:
 *
 * - `Strict-Transport-Security`: é o de maior peso. Sem ele, a primeira
 *   navegação ao painel aceita downgrade para HTTP — e a primeira coisa que
 *   acontece ali é um login com senha e TOTP. Ignorado pelo browser sobre
 *   `http://localhost`, então não pina o dev.
 * - `X-Frame-Options: DENY` + `frame-ancestors 'none'`: clickjacking já está em
 *   boa parte mitigado de graça (o cookie de sessão do Better Auth é `lax` por
 *   default e não viaja em iframe cross-site), mas "mitigado por default de
 *   biblioteca" é garantia que some numa atualização.
 * - `Permissions-Policy`: o painel NÃO grava áudio (isso é o scribe, no web),
 *   então `microphone=()` também. É o único item que diverge do web, e a
 *   divergência é o ponto: o backoffice não tem por que pedir mídia nenhuma.
 *
 * ⚠️ A CSP FICA DE FORA, E O COMENTÁRIO ANTERIOR MENTIA SOBRE ISSO (B97).
 *
 * Ele dizia "entra no sprint 5, junto do redesenho, com o coletor". O sprint 5
 * está mergeado, o redesenho está na tela, e não há `Content-Security-Policy`,
 * nem `Report-Only`, nem rota `/api/csp-report` no painel. Prazo vencido escrito
 * como promessa é pior que ausência declarada: quem lê acredita que já foi.
 *
 * O que continua VERDADE é o motivo de não ligá-la de qualquer jeito: no web ela
 * roda em `Report-Only` com uma rota de coleta que o painel não tem, e ligar
 * enforcing sem coletor é apostar que nenhuma diretiva quebra a tela — o painel
 * tem Radix, next-themes e o Sentry.
 *
 * ⚠️ ESTADO REAL: ausente, e é PENDÊNCIA DE GO-LIVE (B97). O caminho é portar o
 * par que o `apps/web` já tem — `Report-Only` + `/api/csp-report` —, coletar por
 * uma semana e só então decidir enforcing. Sem data prometida aqui: a data mora
 * no documento de go-live, que é onde alguém a cobra.
 */
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
  },
];

const nextConfig: NextConfig = {
  // Pacotes internos do monorepo (exportam TS-fonte) transpilados pelo Next.
  // Mesmo conjunto de apps/web: @repo/core carrega a política de scrubbing do
  // Sentry; @repo/db é server-only e não precisa entrar aqui.
  transpilePackages: ["@repo/ui", "@repo/contracts", "@repo/core"],
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default sentryBuildOptions(nextConfig);

/**
 * Envolve a config com o plugin do Sentry (espelha apps/site).
 *
 * `silent` evita poluir o build. O upload de source map só acontece com
 * SENTRY_AUTH_TOKEN — sem ele o plugin não tenta rede nenhuma, e o build
 * funciona igual em qualquer máquina (inclusive CI sem segredos).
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
