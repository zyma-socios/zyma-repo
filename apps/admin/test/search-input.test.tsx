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
    render(<SearchInput state={BASE} />);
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
    const { rerender } = render(<SearchInput state={BASE} />);
    digitar("aur");

    // O usuário clica em "Cliente" antes dos 350ms: a URL muda e o pai
    // re-renderiza com a nova ordenação.
    const ordenado: ClientsListState = { ...BASE, sortBy: "name", sortDir: "asc" };
    rerender(<SearchInput state={ordenado} />);

    act(() => {
      vi.advanceTimersByTime(350);
    });

    const href = replace.mock.calls[0]?.[0] as string;
    expect(href).toContain("q=aur");
    expect(href).toContain("sort=name");
    expect(href).toContain("dir=asc");
  });

  it("filtrar status DURANTE o debounce não é descartado", () => {
    const { rerender } = render(<SearchInput state={BASE} />);
    digitar("aur");

    const filtrado: ClientsListState = { ...BASE, status: "PAST_DUE" };
    rerender(<SearchInput state={filtrado} />);

    act(() => {
      vi.advanceTimersByTime(350);
    });

    const href = replace.mock.calls[0]?.[0] as string;
    expect(href).toContain("q=aur");
    expect(href).toContain("status=PAST_DUE");
  });

  it("buscar reseta a página", () => {
    render(<SearchInput state={{ ...BASE, page: 4 }} />);
    digitar("aur");
    act(() => {
      vi.advanceTimersByTime(350);
    });
    expect(replace.mock.calls[0]?.[0]).not.toContain("p=");
  });

  it("desmontar antes da pausa cancela a navegação", () => {
    const { unmount } = render(<SearchInput state={BASE} />);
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
    render(<SearchInput state={{ ...BASE, search: "aurora" }} />);
    act(() => {
      vi.advanceTimersByTime(350);
    });
    expect(replace).not.toHaveBeenCalled();
  });
});
