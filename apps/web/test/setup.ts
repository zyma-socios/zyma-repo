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
