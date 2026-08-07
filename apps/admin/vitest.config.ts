import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * Malha de teste do `apps/admin` — que até o sprint 1 não existia.
 *
 * A ausência custou caro: busca, ordenação e o helper de URL entraram sem uma
 * única trava fora do schema em `@repo/contracts`, e dois defeitos de camada
 * de dados (paginação sem desempate, debounce com estado velho) passaram por
 * três gates antes de alguém escrever um teste que os pegasse.
 *
 * Escopo deliberado: só o que roda sem banco e sem sessão — helpers puros,
 * componentes de UI e, desde o sprint 2, as server actions com o Prisma
 * DUBLADO. Continua valendo a regra que importa: nenhum teste toca banco de
 * verdade (isso mora em `packages/db/test`, atrás de `RUN_DB_TESTS=1`). O que
 * mudou é que a máquina de estado dos avisos — 400 × 422, publicar duas vezes,
 * arquivar arquivado, "auditoria falhou ⇒ escrita não acontece" — deixou de ser
 * conferível só à mão. Ver `test/avisos-acoes.test.ts` e `test/stubs`.
 */
export default defineConfig({
  test: {
    environment: "jsdom",
    globals: false,
    include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
    // O jsdom não tem `ResizeObserver`, e os primitivos do Radix o chamam num
    // layout effect. Ver o arquivo — é um stub inerte, não uma medição falsa.
    setupFiles: ["test/stubs/setup-dom.ts"],
  },
  esbuild: { jsx: "automatic" },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
      /*
       * `server-only` é um pacote-marcador que vem de dentro do `next` e não
       * resolve fora do bundler dele — sem este alias, todo módulo de `lib/**`
       * que carrega a marca fica intestável. Mesmo alias, mesmo motivo e mesmo
       * formato de `apps/web/vitest.config.ts`.
       *
       * O alias NÃO afrouxa a fronteira que o marcador impõe: quem fiscaliza o
       * acesso a `@repo/db` é `scripts/check-admin-access.mjs`, no `lint`.
       */
      "server-only": path.resolve(__dirname, "test/stubs/server-only.ts"),
    },
  },
});
