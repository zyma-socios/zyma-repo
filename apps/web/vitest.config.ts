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
 * O QUE ESTE RUNNER NÃO É — E A EXCEÇÃO NOMINAL
 *
 * A regra continua: este é um runner de COMPONENTE, em jsdom. Teste novo não
 * toca banco nem rede, e o lugar dos testes de banco é `packages/db/test`,
 * atrás do gate `RUN_DB_TESTS=1`. Como a raiz do vitest é o próprio `apps/web`,
 * o `include` abaixo não alcança outro pacote do monorepo — rodar `test` aqui
 * não arrasta a suíte de ninguém.
 *
 * A EXCEÇÃO, e ela é nominal — hoje DOIS arquivos:
 *
 *   • `test/plan-change-aplicacao.db.test.ts` (B70)
 *   • `test/assistant-ferramentas.db.test.ts` (achado E3 da 1ª rodada do
 *     `evaluator` no sprint 3 da `SPEC-ASSISTENTE-IA`) — as dez ferramentas de
 *     leitura do assistente contra o banco. Mesma amarra: `lib/assistant/data.ts`
 *     abre com `server-only` e importa quatro módulos por `@/`. O que ele prova e
 *     nenhum dublê provava: que os `select` existem no schema vivo, que o
 *     `groupBy` do financeiro roda, e que o `null` do RLS para paciente de outra
 *     clínica é do Postgres, não da nossa crença sobre ele.
 *
 * Ele abre com `// @vitest-environment node`, roda atrás do MESMO gate
 * `RUN_DB_TESTS=1` e fala com o banco de dev de verdade. Não é preguiça de
 * colocar no lugar certo: `lib/plan-change.ts` abre com `import "server-only"`
 * e importa `@/lib/clinical-access` e `@/lib/observability`. O stub de
 * `server-only` e o alias `@/` só existem NESTE arquivo de config, e
 * `packages/db` não depende de `web` (a direção é a inversa — inverter
 * quebraria a fronteira de módulo do `docs/arquitetura-mvp.md`). Verificado na
 * marra: de `packages/db/test` o import morre na linha 1 com "Cannot find
 * package 'server-only'". É falha dura, não preferência de organização.
 *
 * A função que aquele arquivo cobre é a única que TIRA ACESSO DE MÉDICO, e até
 * o B70 ela nunca havia tocado um Postgres em teste nenhum — só dublês. Por
 * isso a exceção existe.
 *
 * ⚠️ Antes de acrescentar OUTRO teste de banco aqui: se o alvo não tem a mesma
 * amarra (`server-only` + alias `@/`), ele é alcançável de `packages/db/test` e
 * é lá que deve morar. A exceção é para o que não cabe, não para o que dá
 * preguiça de mudar de lugar.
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
    /*
     * ☠️ O TETO PADRÃO DE 5 s DO VITEST NÃO CABE NESTA SUÍTE — e o sintoma não
     * é lentidão, é a suíte MENTIR. **B418**, decidido pelo dono em 25/08/2026.
     *
     * MEDIDO no reteste do gate `verificar-seguranca:full` do sprint 2 da
     * SPEC-ICP-CERTILLION: o primeiro `await import("@repo/core/adapters")`
     * paga **7735 ms** de grafo de módulos (o segundo custa 0 ms). Contra um
     * teto de 5000 ms, as execuções VERDES é que eram as sortudas — três
     * rodadas seguidas do mesmo commit deram **6, 13 e 0** falhas.
     *
     * 🔴 E o estrago não é só o vermelho: um caso que estoura CONTAMINA o
     * seguinte. Em `billing-gate-assinatura.test.ts`, o caso após o timeout
     * falhava com `['/ajustes/cobranca','/ajustes/cobranca']` — que parece
     * defeito de produto e não é.
     *
     * Enquanto a suíte alternava, nenhum gate podia certificar critério
     * nenhum. Com 30 s: EXIT 0, 985 passam, +6% de relógio.
     *
     * ⚠️ Isto NÃO é licença para teste lento. O teto existe para absorver o
     * custo de CARGA do grafo, não o de execução — caso que demora 30 s de
     * verdade é caso mal escrito, e continua sendo.
     */
    testTimeout: 30_000,
    hookTimeout: 30_000,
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
