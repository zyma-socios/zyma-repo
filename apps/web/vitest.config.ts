import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Runner de teste de COMPONENTE do apps/web (decisão D47 da SPEC-WEB-SITE).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ISTO EXISTE
 *
 * Até aqui o app não tinha runner nenhum, então todo acceptance criterion de
 * componente virava "human step". Os sprints 1 e 2 fecharam com esse débito
 * acumulado — e foi por essa fresta que o B34 (transporte de upload quebrado)
 * passou por três gates verdes. O que só existe no componente (dirty state,
 * estado vazio, foco, ARIA) precisa de um lugar para ser executado.
 *
 * A configuração ESPELHA a de `packages/ui/vitest.config.ts`: mesmo ambiente
 * jsdom, mesmo `globals: false` (import explícito de `describe`/`it`/`expect`,
 * que o tsc confere) e mesmo `esbuild.jsx` automático — o tsconfig do Next usa
 * `jsx: "preserve"`, que o esbuild sozinho não sabe transformar.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ESTE RUNNER NÃO É
 *
 * Não é runner de integração: nada aqui deve tocar banco ou rede. Os testes de
 * banco moram em `packages/db/test`, atrás do gate `RUN_DB_TESTS=1`, e
 * continuam lá. Como a raiz do vitest é o próprio `apps/web`, o `include`
 * abaixo não alcança outro pacote do monorepo — rodar `test` aqui não arrasta
 * a suíte de ninguém.
 */
const raizDoApp = fileURLToPath(new URL(".", import.meta.url)).replace(/\\/g, "/");

export default defineConfig({
  test: {
    environment: "jsdom",
    globals: false,
    setupFiles: ["./test/setup.ts"],
    /*
     * Glob amplo de propósito: teste colocado ao lado do componente
     * (`components/**`) ou numa pasta `test/` roda do mesmo jeito. Restringir a
     * uma pasta só faria arquivo novo nascer silenciosamente fora da suíte.
     */
    include: ["**/*.test.{ts,tsx}"],
    exclude: ["**/node_modules/**", ".next/**", "public/**"],
  },
  esbuild: { jsx: "automatic" },
  resolve: {
    /*
     * Os aliases `@/...` do tsconfig do app. O `find` é REGEX ancorado em `@/`
     * e não a string "@": alias por string casaria por prefixo e sequestraria
     * `@repo/ui`, `@testing-library/react` e todo escopo npm.
     */
    alias: [
      { find: /^@\/(.*)$/, replacement: `${raizDoApp}$1` },
      /*
       * `server-only` é um pacote-marcador que vem de dentro do `next` e não
       * resolve fora do bundler dele. Sem este alias, qualquer módulo de
       * `lib/**` que carrega a marca fica intestável — e é justamente onde mora
       * a lógica de servidor que a 4.3 precisa cobrir. Ver test/stubs.
       */
      { find: /^server-only$/, replacement: `${raizDoApp}test/stubs/server-only.ts` },
    ],
  },
});
