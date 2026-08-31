/**
 * Setup do runner de componente do apps/web (D47).
 *
 * Espelha `packages/ui/test/setup.ts` e acrescenta duas coisas que só fazem
 * sentido num app: os matchers de DOM e a limpeza entre testes.
 */
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

/*
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 `RUN_DB_TESTS=1` SEM `DATABASE_URL` FALHA ALTO — e o silêncio era o
 * defeito.
 *
 * Este setup **não carrega dotenv**, e nada nele carregava. Quem ligava a flag
 * sem exportar a variável recebia os arquivos `*.db.test.ts` inteiros
 * **`skipped`** — a rodada não ficava vermelha, ficava MUDA. O gate
 * `testar-sistema:discriminacao` mediu a consequência na primeira linha de
 * base (`total=39 passed=0 failed=0`) e escreveu o que isso significa: quem
 * medisse ali veria **toda mutação guardada por banco como sobrevivente**. É a
 * mesma razão de a lacuna do CI ter ficado invisível tanto tempo — *"faltam
 * testes de banco no CI"* e *"na minha máquina"* são o mesmo silêncio.
 *
 * ⛔ A OUTRA SAÍDA ERA UM `loadEnvFile()` AQUI, e ela foi RECUSADA: adivinhar o
 * `.env` faz a rodada seguir com um banco que ninguém escolheu, e a
 * consequência de errar esse palpite está no `MEMORY` desta casa (o banco de
 * dev apagado em 06/08 por uma URL que apontava para outro lugar). Pedir a
 * variável explicitamente mantém quem roda no comando do papel `zyma_app`
 * (B425 · B443).
 *
 * ✅ A regra da casa: **trava que fica em silêncio quando não pode medir é pior
 * que trava ausente.** Ligar a flag é declarar "quero medir contra o banco"; se
 * não dá para medir, isto para a rodada em vez de deixá-la parecer verde.
 */
if (process.env.RUN_DB_TESTS && !process.env.DATABASE_URL) {
  throw new Error(
    "RUN_DB_TESTS=1 sem DATABASE_URL: os testes de banco ficariam `skipped` e a rodada " +
      "pareceria verde. Exporte a DATABASE_URL do papel `zyma_app` (packages/db/.env, " +
      "B425 · B443) — ⛔ nunca a DIRECT_URL do `neondb_owner` — e rode de novo.",
  );
}

/*
 * Com `globals: false` a Testing Library não registra a limpeza automática
 * (ela depende de um `afterEach` global). Sem isto, o segundo teste de um
 * arquivo renderiza em cima do primeiro e `getByText` acha dois elementos.
 */
afterEach(() => {
  cleanup();
});

/**
 * jsdom não implementa estas APIs, e os primitivos do Radix (que sustentam
 * diálogo, select e popover em @repo/ui) as chamam ao montar. Sem os stubs,
 * todo teste que abre um desses componentes explode antes da primeira
 * asserção — e o que se quer testar é a tela, não o jsdom.
 */
if (typeof window !== "undefined") {
  window.matchMedia =
    window.matchMedia ||
    ((query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList);

  if (!window.ResizeObserver) {
    window.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => {};
  }
  if (!Element.prototype.hasPointerCapture) {
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.setPointerCapture = () => {};
    Element.prototype.releasePointerCapture = () => {};
  }
}
