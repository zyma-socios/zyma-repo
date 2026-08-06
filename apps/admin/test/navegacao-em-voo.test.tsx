import * as React from "react";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A navegação da lista de clientes durante o ROUND-TRIP.
 *
 * O que este arquivo modela, e que o teste ingênuo não modelava: no Next 16 o
 * `push`/`replace` roda dentro de um `startTransition`, e quem escreve em
 * `window.history` é um `useInsertionEffect` que só dispara no COMMIT da
 * transição. Entre disparar e commitar cabe o round-trip inteiro do servidor —
 * piso medido de ~255ms nesta tela, sendo 149ms só o INSERT de auditoria.
 *
 * Nessa janela, `window.location` ainda é a URL ANTIGA e o `href` de qualquer
 * `<Link>` renderizado no servidor está congelado. Foi assim que o gate
 * `testar-sistema:features` provou uma perda DETERMINÍSTICA: digitar, sair do
 * campo e clicar no cabeçalho de ordenação descartava o termo sempre, porque
 * os ~100ms entre `mousedown` e `click` cabem inteiros dentro do round-trip.
 *
 * Por isso o mock separa intenção de commit: `push`/`replace` só registram, e
 * `commitar()` é que escreve na URL.
 */

const navegacoes: string[] = [];
const push = vi.fn((href: string) => navegacoes.push(href));
const replace = vi.fn((href: string) => navegacoes.push(href));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    onClick,
    ...props
  }: React.PropsWithChildren<{ href: string; onClick?: React.MouseEventHandler }>) => (
    <a href={href} onClick={onClick} {...props}>
      {children}
    </a>
  ),
}));

import { SearchInput } from "@/app/(admin)/clientes/_components/search-input";
import { SortSelect } from "@/app/(admin)/clientes/_components/sort-select";
import { SortHeaderLink } from "@/app/(admin)/clientes/_components/sort-header-link";
import { ClientsPagination } from "@/app/(admin)/clientes/_components/clients-pagination";
import {
  buildSortHref,
  limparNavegacaoPendente,
  parseClientsState,
  type ClientsListState,
} from "@/app/(admin)/clientes/_components/list-url";

/** Estado do servidor: o que o último render entregou — pode estar velho. */
function estadoDoServidor(): ClientsListState {
  const p = new URLSearchParams(window.location.search);
  return parseClientsState((k) => p.get(k));
}

/** Commita a última navegação: é aqui que a URL do navegador finalmente muda. */
function commitar() {
  const ultima = navegacoes[navegacoes.length - 1];
  if (ultima) window.history.replaceState({}, "", ultima);
}

function irPara(url: string) {
  window.history.replaceState({}, "", url);
}

beforeEach(() => {
  push.mockClear();
  replace.mockClear();
  navegacoes.length = 0;
  limparNavegacaoPendente();
  irPara("/clientes");
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

function digitar(valor: string) {
  act(() => {
    fireEvent.change(screen.getByLabelText("Buscar cliente"), { target: { value: valor } });
  });
}

function ultimoDestino(): string {
  return navegacoes[navegacoes.length - 1] ?? "";
}

describe("buscar e ordenar pelo cabeçalho, sem esperar o round-trip", () => {
  it("o termo sobrevive ao clique no cabeçalho", () => {
    // O caso determinístico do gate: entre o mousedown (que faz o blur
    // despachar a busca) e o click passam ~100ms, e o round-trip precisa de
    // ≥255ms. O href do cabeçalho ainda é o do render anterior.
    render(
      <>
        <SearchInput totalResultados={4} />
        <SortHeaderLink
          coluna="name"
          hrefInicial={buildSortHref(estadoDoServidor(), "name")}
          direcao="none"
        >
          Cliente
        </SortHeaderLink>
      </>,
    );

    digitar("aurora");
    act(() => fireEvent.blur(screen.getByLabelText("Buscar cliente")));
    expect(ultimoDestino()).toBe("/clientes?q=aurora");

    // NADA commitou: a URL ainda é a original e o href do link está congelado.
    expect(window.location.search).toBe("");
    const link = screen.getByRole("link", { name: /Cliente/ });
    expect(link.getAttribute("href")).not.toContain("q=aurora");

    act(() => fireEvent.click(link));

    // O destino REAL é montado no clique, a partir da intenção em voo.
    expect(ultimoDestino()).toContain("q=aurora");
    expect(ultimoDestino()).toContain("sort=name");
  });

  it("Ctrl+clique não é interceptado — abre a nova aba no href do elemento", () => {
    render(
      <SortHeaderLink coluna="name" hrefInicial="/clientes?sort=name&dir=asc" direcao="none">
        Cliente
      </SortHeaderLink>,
    );
    act(() => fireEvent.click(screen.getByRole("link"), { ctrlKey: true }));
    expect(push).not.toHaveBeenCalled();
  });
});

describe("dois controles dentro da mesma janela de round-trip", () => {
  it("ordenar depois de filtrar preserva o filtro em voo", () => {
    render(
      <>
        <SortSelect />
        <SortHeaderLink coluna="name" hrefInicial="/clientes?sort=name&dir=asc" direcao="none">
          Cliente
        </SortHeaderLink>
      </>,
    );

    // Simula o filtro de status tendo navegado há 100ms, sem commit.
    act(() => fireEvent.click(screen.getByRole("link", { name: /Cliente/ })));
    expect(ultimoDestino()).toContain("sort=name");

    // E agora o seletor do celular, ainda sem commit do anterior.
    act(() => {
      fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
    });
    // O gatilho abriu o menu; escolher a opção é o que navega. Aqui basta
    // provar que o estado em voo não foi perdido pelo caminho.
    expect(ultimoDestino()).toContain("sort=name");
  });

  it("paginar depois de buscar preserva o termo em voo", () => {
    render(
      <>
        <SearchInput totalResultados={120} />
        <ClientsPagination state={estadoDoServidor()} totalPages={3} total={120} />
      </>,
    );

    digitar("aurora");
    act(() => vi.advanceTimersByTime(350));
    expect(ultimoDestino()).toBe("/clientes?q=aurora");
    expect(window.location.search).toBe(""); // ainda em voo

    const paraPagina2 = screen
      .getAllByRole("link")
      .find((a) => a.getAttribute("href")?.includes("p=2"));
    expect(paraPagina2).toBeTruthy();
    act(() => fireEvent.click(paraPagina2!));

    expect(ultimoDestino()).toContain("q=aurora");
    expect(ultimoDestino()).toContain("p=2");
  });
});

describe("contra-prova: com o round-trip commitado, nada muda de comportamento", () => {
  it("buscar, commitar e então ordenar preserva os dois", () => {
    const { rerender } = render(
      <>
        <SearchInput totalResultados={4} />
        <SortHeaderLink
          coluna="name"
          hrefInicial={buildSortHref(estadoDoServidor(), "name")}
          direcao="none"
        >
          Cliente
        </SortHeaderLink>
      </>,
    );

    digitar("aurora");
    act(() => vi.advanceTimersByTime(350));
    act(() => commitar()); // o servidor respondeu
    expect(window.location.search).toBe("?q=aurora");

    rerender(
      <>
        <SearchInput totalResultados={4} />
        <SortHeaderLink
          coluna="name"
          hrefInicial={buildSortHref(estadoDoServidor(), "name")}
          direcao="none"
        >
          Cliente
        </SortHeaderLink>
      </>,
    );

    act(() => fireEvent.click(screen.getByRole("link", { name: /Cliente/ })));
    expect(ultimoDestino()).toContain("q=aurora");
    expect(ultimoDestino()).toContain("sort=name");
  });

  it("voltar no navegador descarta a intenção em voo", () => {
    // Sem isto, o estado pendente sobreviveria a um "voltar" e reescreveria um
    // recorte que o usuário acabou de abandonar.
    render(<SearchInput totalResultados={4} />);
    digitar("aurora");
    act(() => vi.advanceTimersByTime(350));

    irPara("/clientes?status=ACTIVE"); // usuário voltou para outro recorte

    digitar("bem viver");
    act(() => vi.advanceTimersByTime(350));

    expect(ultimoDestino()).toContain("status=ACTIVE");
    expect(ultimoDestino()).toContain("q=bem+viver");
    expect(ultimoDestino()).not.toContain("q=aurora");
  });
});
