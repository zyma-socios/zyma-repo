import * as React from "react";
import { render, screen, cleanup, act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
}));

import { SearchInput } from "@/app/(admin)/clientes/_components/search-input";
import type { ClientsListState } from "@/app/(admin)/clientes/_components/list-url";

/**
 * Regressão do bug de closure no debounce.
 *
 * O callback do timer fechava sobre o `state` do render em que a tecla foi
 * digitada. Quem digitasse e clicasse em ordenar (ou trocasse o status) dentro
 * dos 350ms via a escolha ser DESFEITA quando o timer disparasse com a URL
 * velha — o mesmo bug que o `buildClientsHref` veio matar no filtro de status,
 * reentrando pela porta do closure.
 */

const BASE: ClientsListState = {
  status: null,
  search: "",
  sortBy: "createdAt",
  sortDir: "desc",
  page: 1,
};

beforeEach(() => {
  replace.mockClear();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

function digitar(valor: string) {
  const campo = screen.getByLabelText("Buscar cliente") as HTMLInputElement;
  act(() => {
    // `fireEvent` do RTL com fake timers: setar o valor e disparar o input.
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value",
    )!.set!;
    setter.call(campo, valor);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("SearchInput — debounce", () => {
  it("navega uma vez só depois da pausa", () => {
    render(<SearchInput state={BASE} totalResultados={3} />);
    digitar("au");
    digitar("aur");
    expect(replace).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(350);
    });
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/clientes?q=aur");
  });

  it("ordenar DURANTE o debounce não é descartado", () => {
    const { rerender } = render(<SearchInput state={BASE} totalResultados={3} />);
    digitar("aur");

    // O usuário clica em "Cliente" antes dos 350ms: a URL muda e o pai
    // re-renderiza com a nova ordenação.
    const ordenado: ClientsListState = { ...BASE, sortBy: "name", sortDir: "asc" };
    rerender(<SearchInput state={ordenado} totalResultados={3} />);

    act(() => {
      vi.advanceTimersByTime(350);
    });

    const href = replace.mock.calls[0]?.[0] as string;
    expect(href).toContain("q=aur");
    expect(href).toContain("sort=name");
    expect(href).toContain("dir=asc");
  });

  it("filtrar status DURANTE o debounce não é descartado", () => {
    const { rerender } = render(<SearchInput state={BASE} totalResultados={3} />);
    digitar("aur");

    const filtrado: ClientsListState = { ...BASE, status: "PAST_DUE" };
    rerender(<SearchInput state={filtrado} totalResultados={3} />);

    act(() => {
      vi.advanceTimersByTime(350);
    });

    const href = replace.mock.calls[0]?.[0] as string;
    expect(href).toContain("q=aur");
    expect(href).toContain("status=PAST_DUE");
  });

  it("buscar reseta a página", () => {
    render(<SearchInput state={{ ...BASE, page: 4 }} totalResultados={3} />);
    digitar("aur");
    act(() => {
      vi.advanceTimersByTime(350);
    });
    expect(replace.mock.calls[0]?.[0]).not.toContain("p=");
  });

  it("desmontar antes da pausa cancela a navegação", () => {
    const { unmount } = render(<SearchInput state={BASE} totalResultados={3} />);
    digitar("aur");
    unmount();
    act(() => {
      vi.advanceTimersByTime(350);
    });
    expect(replace).not.toHaveBeenCalled();
  });

  it("não navega no primeiro render com termo vindo da URL", () => {
    // A página já veio do servidor com este termo; re-navegar recarregaria a
    // lista à toa e escreveria outra linha de auditoria.
    render(<SearchInput state={{ ...BASE, search: "aurora" }} totalResultados={1} />);
    act(() => {
      vi.advanceTimersByTime(350);
    });
    expect(replace).not.toHaveBeenCalled();
  });
});

/**
 * WCAG 2.1 4.1.3 — Status Messages.
 *
 * O anúncio precisa viver AQUI e não na paginação: a `<Pagination>` some do
 * DOM quando há uma página só, e o estado vazio nem chega a renderizá-la.
 * Sem isto, quem usa leitor de tela ouvia "Buscando clientes…" e depois
 * silêncio nos dois desfechos mais comuns — zero resultados e um punhado.
 */
describe("SearchInput — anúncio do resultado", () => {
  function regiaoViva(container: HTMLElement) {
    return container.querySelector("[aria-live='polite']");
  }

  it("anuncia o vazio, que é o desfecho sem paginação nenhuma", () => {
    const { container } = render(<SearchInput state={BASE} totalResultados={0} />);
    expect(regiaoViva(container)?.textContent).toBe("Nenhum cliente encontrado.");
  });

  it("anuncia a contagem no singular e no plural", () => {
    const { container, rerender } = render(
      <SearchInput state={BASE} totalResultados={1} />,
    );
    expect(regiaoViva(container)?.textContent).toBe("1 cliente encontrado.");

    rerender(<SearchInput state={BASE} totalResultados={1240} />);
    // Locale pt-BR: separador de milhar, não "1240".
    expect(regiaoViva(container)?.textContent).toBe("1.240 clientes encontrados.");
  });

  it("cala quando a leitura falhou — quem fala é o banner de erro", () => {
    const { container } = render(<SearchInput state={BASE} totalResultados={null} />);
    expect(regiaoViva(container)?.textContent).toBe("");
  });
});
