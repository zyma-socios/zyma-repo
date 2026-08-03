import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { HelpFaq } from "@/components/ajuda/help-faq";
import type { FaqItem } from "@/components/ajuda/help-content";

/**
 * CANÁRIO DO RUNNER (D47) — não é a suíte de nada.
 *
 * Runner recém-ligado que não renderiza nada nasce verde por vazio, e verde
 * por vazio é exatamente o problema que a D47 veio resolver. Este arquivo
 * existe para provar as quatro peças da configuração de uma vez:
 *
 *   1. jsdom montado (há DOM para renderizar);
 *   2. Testing Library funcionando (render + queries);
 *   3. matchers do jest-dom carregados pelo setup;
 *   4. o alias `@/...` do tsconfig resolvido dentro do vitest — o import
 *      abaixo é por alias de propósito, não por caminho relativo.
 *
 * O componente escolhido é real e propositalmente burro: `HelpFaq` é puro,
 * sem estado, sem servidor e sem rede. Se ele quebrar aqui, o culpado é a
 * infraestrutura de teste, não o componente. Os testes de verdade chegam com
 * a feature 4.2.
 */

const ITENS: readonly FaqItem[] = [
  {
    question: "O runner de componente está no ar?",
    answer: ["Se você está lendo esta resposta renderizada, sim."],
  },
];

describe("canário do runner de componente", () => {
  it("renderiza um componente do app e enxerga o conteúdo no DOM", () => {
    render(<HelpFaq items={ITENS} />);

    expect(screen.getByText("O runner de componente está no ar?")).toBeInTheDocument();
    expect(
      screen.getByText("Se você está lendo esta resposta renderizada, sim."),
    ).toBeInTheDocument();
  });

  it("preserva a semântica do <details>, que é o que dá acessibilidade de graça", () => {
    const { container } = render(<HelpFaq items={ITENS} />);

    const details = container.querySelector("details");
    // `toBeInTheDocument` aqui também confirma que o setup do jest-dom rodou.
    expect(details).toBeInTheDocument();
    // Fechado por padrão: o FAQ não abre tudo ao carregar a página.
    expect(details).not.toHaveAttribute("open");
  });
});
