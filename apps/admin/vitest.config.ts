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
 * Escopo deliberado: só o que roda sem banco e sem sessão — helpers puros e
 * componentes de UI. Nada aqui importa `business-data-access.ts`, que carrega
 * `server-only` e o cliente do Prisma. É por isso que o escape de curinga mora
 * em `lib/like-escape.ts`.
 */
export default defineConfig({
  test: {
    environment: "jsdom",
    globals: false,
    include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
  },
  esbuild: { jsx: "automatic" },
  resolve: {
    alias: { "@": path.resolve(__dirname, ".") },
  },
});
