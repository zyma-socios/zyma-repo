import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Combobox } from "../src/combobox";

/**
 * COMBOBOX — semântica ARIA do padrão APG e alvo de toque das opções.
 *
 * O guia APG pede UM só `role="combobox"` no widget. Aqui ele mora no INPUT de
 * busca; o gatilho é um `<button>` que abre a listbox (`aria-haspopup` +
 * `aria-expanded`). A regressão que este arquivo trava: o gatilho voltar a
 * carregar `role="combobox"` e deixar o widget com dois.
 *
 * O runner do @repo/ui não carrega jest-dom, então as asserções leem os
 * atributos direto do nó.
 */

const OPTIONS = [
  { value: "ana", label: "Ana Prado" },
  { value: "bruno", label: "Bruno Lima" },
];

afterEach(cleanup);

describe("Combobox — um só role=combobox (APG)", () => {
  it("o gatilho é botão com aria-haspopup=listbox, SEM role=combobox", () => {
    render(<Combobox options={OPTIONS} value="" onValueChange={vi.fn()} />);

    const gatilho = screen.getByRole("button");
    expect(gatilho.getAttribute("role")).toBeNull();
    expect(gatilho.getAttribute("aria-haspopup")).toBe("listbox");
    expect(gatilho.getAttribute("aria-expanded")).toBe("false");

    // Fechado, o único role=combobox (o input) ainda nem está no DOM.
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("aberto, existe exatamente UM role=combobox e é o input de busca", () => {
    render(<Combobox options={OPTIONS} value="" onValueChange={vi.fn()} />);

    fireEvent.click(screen.getByRole("button"));

    const comboboxes = screen.getAllByRole("combobox");
    expect(comboboxes).toHaveLength(1);
    expect(comboboxes[0]?.tagName).toBe("INPUT");
    expect(comboboxes[0]?.getAttribute("aria-controls")).toBeTruthy();
  });

  it("as opções da lista têm alvo de toque de 44px (min-h-11)", () => {
    render(<Combobox options={OPTIONS} value="" onValueChange={vi.fn()} />);

    fireEvent.click(screen.getByRole("button"));

    const opcoes = screen.getAllByRole("option");
    expect(opcoes.length).toBeGreaterThan(0);
    for (const opcao of opcoes) {
      expect(opcao.className).toContain("min-h-11");
    }
  });
});
