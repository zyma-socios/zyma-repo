import * as React from "react";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();
const push = vi.fn();

/** URL do "navegador" nos testes. Trocar sem re-render simula outro controle. */
let urlAtual = "/clientes";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push }),
  useSearchParams: () => new URLSearchParams(urlAtual.split("?")[1] ?? ""),
}));

import { SearchInput } from "@/app/(admin)/clientes/_components/search-input";
import { limparNavegacaoPendente } from "@/app/(admin)/clientes/_components/list-url";

function irPara(url: string) {
  urlAtual = url;
  const busca = url.includes("?") ? `?${url.split("?")[1]}` : "";
  window.history.replaceState({}, "", `/clientes${busca}`);
}

beforeEach(() => {
  replace.mockClear();
  push.mockClear();
  // A intenção em voo é módulo-global de propósito (é o que faz um controle
  // enxergar o outro antes do commit) — então precisa ser zerada entre casos,
  // senão o termo de um teste vaza para o seguinte.
  limparNavegacaoPendente();
  irPara("/clientes");
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

function campo() {
  return screen.getByLabelText("Buscar cliente") as HTMLInputElement;
}

function digitar(valor: string) {
  act(() => {
    fireEvent.change(campo(), { target: { value: valor } });
  });
}

describe("SearchInput — debounce", () => {
  it("navega uma vez só depois da pausa", () => {
    render(<SearchInput totalResultados={3} />);
    digitar("au");
    digitar("aur");
    expect(replace).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(350));
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/clientes?q=aur");
  });

  it("preserva a ordenação que ENTROU na URL durante o debounce", () => {
    // Este é o caso que o gate provou: o pai é server component e só entrega
    // props novas depois de um round-trip (~255ms), maior que a janela que
    // sobra do debounce. Ler a URL do navegador no disparo é o que fecha isso.
    render(<SearchInput totalResultados={3} />);
    digitar("aur");

    irPara("/clientes?sort=name&dir=asc"); // outro controle navegou

    act(() => vi.advanceTimersByTime(350));
    const href = replace.mock.calls[0]?.[0] as string;
    expect(href).toContain("q=aur");
    expect(href).toContain("sort=name");
    expect(href).toContain("dir=asc");
  });

  it("preserva o filtro de status que entrou durante o debounce", () => {
    render(<SearchInput totalResultados={3} />);
    digitar("aur");
    irPara("/clientes?status=PAST_DUE");

    act(() => vi.advanceTimersByTime(350));
    const href = replace.mock.calls[0]?.[0] as string;
    expect(href).toContain("q=aur");
    expect(href).toContain("status=PAST_DUE");
  });

  it("sair do campo despacha na hora, sem esperar o timer", () => {
    // É o gesto de quem vai clicar noutro controle: fechar a janela aqui é o
    // que impede a disputa de existir no uso real.
    render(<SearchInput totalResultados={3} />);
    digitar("aur");
    act(() => fireEvent.blur(campo()));
    expect(replace).toHaveBeenCalledWith("/clientes?q=aur");

    // E o timer pendente não dispara uma segunda navegação.
    act(() => vi.advanceTimersByTime(350));
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("Enter despacha na hora", () => {
    render(<SearchInput totalResultados={3} />);
    digitar("aur");
    act(() => fireEvent.keyDown(campo(), { key: "Enter" }));
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("buscar reseta a página", () => {
    irPara("/clientes?p=4");
    render(<SearchInput totalResultados={3} />);
    digitar("aur");
    act(() => vi.advanceTimersByTime(350));
    expect(replace.mock.calls[0]?.[0]).not.toContain("p=");
  });

  it("desmontar antes da pausa cancela a navegação", () => {
    const { unmount } = render(<SearchInput totalResultados={3} />);
    digitar("aur");
    unmount();
    act(() => vi.advanceTimersByTime(350));
    expect(replace).not.toHaveBeenCalled();
  });

  it("não navega quando o termo digitado é o que já está na URL", () => {
    irPara("/clientes?q=aurora");
    render(<SearchInput totalResultados={1} />);
    act(() => vi.advanceTimersByTime(350));
    expect(replace).not.toHaveBeenCalled();

    // Nem no blur, que é o outro caminho de disparo.
    act(() => fireEvent.blur(campo()));
    expect(replace).not.toHaveBeenCalled();
  });

  it("limpar a busca navega para o recorte sem termo", () => {
    irPara("/clientes?q=aurora&status=ACTIVE");
    render(<SearchInput totalResultados={1} />);
    act(() => fireEvent.click(screen.getByRole("button", { name: "Limpar busca" })));
    const href = replace.mock.calls[0]?.[0] as string;
    expect(href).not.toContain("q=");
    expect(href).toContain("status=ACTIVE");
  });
});

/**
 * WCAG 2.1 4.1.3 — Status Messages.
 *
 * O anúncio vive AQUI e não na paginação: a `<Pagination>` some do DOM quando
 * há uma página só, e o estado vazio nem chega a renderizá-la. Sem isto, quem
 * usa leitor de tela ouvia "Buscando clientes…" e depois silêncio nos dois
 * desfechos mais comuns — zero resultados e um punhado.
 */
describe("SearchInput — anúncio do resultado", () => {
  function regiaoViva(container: HTMLElement) {
    return container.querySelector("[aria-live='polite']");
  }

  it("anuncia o vazio, que é o desfecho sem paginação nenhuma", () => {
    const { container } = render(<SearchInput totalResultados={0} />);
    expect(regiaoViva(container)?.textContent).toBe("Nenhum cliente encontrado.");
  });

  it("anuncia a contagem no singular e no plural", () => {
    const { container, rerender } = render(<SearchInput totalResultados={1} />);
    expect(regiaoViva(container)?.textContent).toBe("1 cliente encontrado.");

    rerender(<SearchInput totalResultados={1240} />);
    // Locale pt-BR: separador de milhar, não "1240".
    expect(regiaoViva(container)?.textContent).toBe("1.240 clientes encontrados.");
  });

  it("cala quando a leitura falhou — quem fala é o banner de erro", () => {
    const { container } = render(<SearchInput totalResultados={null} />);
    expect(regiaoViva(container)?.textContent).toBe("");
  });
});
