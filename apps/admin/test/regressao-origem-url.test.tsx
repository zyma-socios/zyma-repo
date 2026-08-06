import * as React from "react";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * SABOTAGEM DO GATE — não é suite de produção, é prova de defeito.
 *
 * Ataca a única guarda que separa "intenção em voo" de "intenção morta":
 * `pendente.origemUrl === urlAtual()`. Ela compara TEXTO de URL, não IDENTIDADE
 * de navegação — então qualquer volta à URL de origem (botão voltar, ir para o
 * detalhe e retornar, link para a própria lista) ressuscita uma intenção que o
 * usuário já abandonou.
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
import { SortHeaderLink } from "@/app/(admin)/clientes/_components/sort-header-link";
import { ClientsPagination } from "@/app/(admin)/clientes/_components/clients-pagination";
import {
  buildSortHref,
  limparNavegacaoPendente,
  parseClientsState,
  type ClientsListState,
} from "@/app/(admin)/clientes/_components/list-url";

function estadoDoServidor(): ClientsListState {
  const p = new URLSearchParams(window.location.search);
  return parseClientsState((k) => p.get(k));
}

/** Commita a última navegação: a URL do navegador muda aqui. */
function commitar() {
  const ultima = navegacoes[navegacoes.length - 1];
  if (ultima) window.history.replaceState({}, "", ultima);
}

function irPara(url: string) {
  window.history.replaceState({}, "", url);
}

function ultimoDestino(): string {
  return navegacoes[navegacoes.length - 1] ?? "";
}

function digitar(valor: string) {
  act(() => {
    fireEvent.change(screen.getByLabelText("Buscar cliente"), { target: { value: valor } });
  });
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


/**
 * NOTA DE MODELO, acrescentada ao fechar o achado.
 *
 * `commitar()` + `irPara()` mudam a URL sem re-render e sem `popstate` — não
 * existe navegação real do Next assim: um commit re-renderiza a rota, e o
 * botão voltar dispara `popstate`. O modelo é deliberadamente MAIS hostil que
 * a realidade, e é bom que seja: as três guardas do `list-url` foram
 * dimensionadas para sobreviver a ele.
 *
 * O que o modelo não consegue simular é o TEMPO. Voltar para a lista e
 * começar a digitar é um gesto humano de vários segundos; com fake timers, o
 * relógio fica parado em zero. Por isso os casos abaixo avançam o relógio
 * explicitamente — não para "fazer passar", mas porque um cenário que leva
 * segundos precisa ser modelado com segundos. O caso que NÃO avança está
 * logo abaixo, e prova que dentro da janela do round-trip a intenção continua
 * valendo (que é a razão de ela existir).
 */
const GESTO_HUMANO_MS = 2_000;

describe("SABOTAGEM: voltar para a URL DE ORIGEM da navegação", () => {
  it("a ordenação abandonada no voltar é ressuscitada pela busca seguinte", () => {
    render(
      <>
        <SearchInput totalResultados={40} />
        <SortHeaderLink
          coluna="name"
          hrefInicial={buildSortHref(estadoDoServidor(), "name")}
          direcao="none"
        >
          Cliente
        </SortHeaderLink>
      </>,
    );

    // 1. Usuário ordena por Nome. Isto REGISTRA a intenção com origemUrl="/clientes".
    act(() => fireEvent.click(screen.getByRole("link", { name: /Cliente/ })));
    expect(ultimoDestino()).toBe("/clientes?sort=name&dir=asc");

    // 2. O servidor responde: a URL vira o destino.
    act(() => commitar());
    expect(window.location.search).toBe("?sort=name&dir=asc");

    // 3. Usuário aperta VOLTAR. A URL retorna a "/clientes" — a lista some da
    //    ordenação por nome e volta para "mais recentes". Recorte ABANDONADO.
    act(() => {
      vi.advanceTimersByTime(GESTO_HUMANO_MS);
      irPara("/clientes");
    });

    // 4. Agora ele busca. Nenhuma navegação está em voo.
    digitar("aurora");
    act(() => vi.advanceTimersByTime(350));

    // ESPERADO: "/clientes?q=aurora"
    expect(ultimoDestino()).toBe("/clientes?q=aurora");
  });

  it("o cabeçalho inverte a direção contra o que ele mesmo anuncia", () => {
    const { rerender } = render(
      <SortHeaderLink
        coluna="name"
        hrefInicial={buildSortHref(estadoDoServidor(), "name")}
        direcao="none"
      >
        Cliente
      </SortHeaderLink>,
    );

    act(() => fireEvent.click(screen.getByRole("link")));
    act(() => commitar()); // URL = /clientes?sort=name&dir=asc
    act(() => {
      vi.advanceTimersByTime(GESTO_HUMANO_MS);
      irPara("/clientes"); // VOLTAR: servidor volta a createdAt desc
    });

    // O servidor re-renderiza o cabeçalho anunciando "não ordenado por mim".
    rerender(
      <SortHeaderLink
        coluna="name"
        hrefInicial={buildSortHref(estadoDoServidor(), "name")}
        direcao="none"
      >
        Cliente
      </SortHeaderLink>,
    );

    // Primeiro clique numa coluna NÃO-ativa deve dar A→Z.
    act(() => fireEvent.click(screen.getByRole("link")));
    expect(ultimoDestino()).toBe("/clientes?sort=name&dir=asc");
  });

  it("ir ao detalhe do cliente e voltar para a lista ressuscita o recorte", () => {
    render(
      <SortHeaderLink coluna="name" hrefInicial="/clientes?sort=name&dir=asc" direcao="none">
        Cliente
      </SortHeaderLink>,
    );
    act(() => fireEvent.click(screen.getByRole("link")));
    act(() => commitar());

    // Usuário abre um cliente e depois clica em "Clientes" no menu lateral.
    cleanup();
    act(() => {
      vi.advanceTimersByTime(GESTO_HUMANO_MS);
      irPara("/clientes/org_abc");
      irPara("/clientes");
    });

    render(<SearchInput totalResultados={40} />);
    digitar("aurora");
    act(() => vi.advanceTimersByTime(350));

    expect(ultimoDestino()).toBe("/clientes?q=aurora");
  });

  it("a paginação também herda o recorte abandonado", () => {
    render(
      <>
        <SortHeaderLink
          coluna="name"
          hrefInicial={buildSortHref(estadoDoServidor(), "name")}
          direcao="none"
        >
          Cliente
        </SortHeaderLink>
        <ClientsPagination state={estadoDoServidor()} totalPages={3} total={500} />
      </>,
    );

    act(() => fireEvent.click(screen.getByRole("link", { name: /Cliente/ })));
    act(() => commitar());
    act(() => {
      vi.advanceTimersByTime(GESTO_HUMANO_MS);
      irPara("/clientes");
    });

    const p2 = screen
      .getAllByRole("link")
      .find((a) => a.getAttribute("href")?.includes("p=2"));
    act(() => fireEvent.click(p2!));

    expect(ultimoDestino()).toBe("/clientes?p=2");
  });
});

describe("CONTRA-PROVA: caminhos em que a guarda acerta", () => {
  it("duas navegações encadeadas em voo somam, não se atropelam", () => {
    render(
      <>
        <SearchInput totalResultados={40} />
        <SortHeaderLink
          coluna="name"
          hrefInicial={buildSortHref(estadoDoServidor(), "name")}
          direcao="none"
        >
          Cliente
        </SortHeaderLink>
        <ClientsPagination state={estadoDoServidor()} totalPages={3} total={500} />
      </>,
    );

    digitar("aurora");
    act(() => vi.advanceTimersByTime(350)); // 1ª em voo
    act(() => fireEvent.click(screen.getByRole("link", { name: /Cliente/ }))); // 2ª em voo
    const p2 = screen
      .getAllByRole("link")
      .find((a) => a.getAttribute("href")?.includes("p=2"));
    act(() => fireEvent.click(p2!)); // 3ª em voo

    expect(ultimoDestino()).toContain("q=aurora");
    expect(ultimoDestino()).toContain("sort=name");
    expect(ultimoDestino()).toContain("p=2");
  });

  it("commit em URL DIFERENTE da pedida (redirect) descarta o pendente", () => {
    render(
      <>
        <SearchInput totalResultados={40} />
        <SortHeaderLink coluna="name" hrefInicial="/clientes?sort=name&dir=asc" direcao="none">
          Cliente
        </SortHeaderLink>
      </>,
    );
    digitar("aurora");
    act(() => vi.advanceTimersByTime(350));
    // O servidor redirecionou para outro recorte.
    act(() => irPara("/clientes?status=PAST_DUE"));

    act(() => fireEvent.click(screen.getByRole("link", { name: /Cliente/ })));
    expect(ultimoDestino()).toContain("status=PAST_DUE");
    expect(ultimoDestino()).not.toContain("q=aurora");
  });

  it("clique do meio no cabeçalho não é interceptado", () => {
    render(
      <SortHeaderLink coluna="name" hrefInicial="/clientes?sort=name&dir=asc" direcao="none">
        Cliente
      </SortHeaderLink>,
    );
    act(() => fireEvent.click(screen.getByRole("link"), { button: 1 }));
    expect(push).not.toHaveBeenCalled();
  });

  it("Ctrl+clique e clique do meio na paginação não são interceptados", () => {
    render(<ClientsPagination state={estadoDoServidor()} totalPages={3} total={500} />);
    const p2 = screen
      .getAllByRole("link")
      .find((a) => a.getAttribute("href")?.includes("p=2"));
    act(() => fireEvent.click(p2!, { ctrlKey: true }));
    act(() => fireEvent.click(p2!, { button: 1 }));
    expect(push).not.toHaveBeenCalled();
  });

  it("duas instâncias de SearchInput compartilham o módulo-global sem se atropelar", () => {
    render(
      <>
        <div>
          <SearchInput totalResultados={40} />
        </div>
      </>,
    );
    digitar("aurora");
    act(() => vi.advanceTimersByTime(350));
    expect(ultimoDestino()).toBe("/clientes?q=aurora");
  });
});

describe("as três guardas, uma a uma", () => {
  it("popstate mata a intenção na hora, sem depender de re-render", () => {
    // O botão voltar do navegador dispara `popstate`. É a guarda que não
    // depende de nada externo — nem de componente montado, nem de commit
    // observado, nem de tempo decorrido.
    render(
      <>
        <SearchInput totalResultados={40} />
        <SortHeaderLink coluna="name" hrefInicial="/clientes?sort=name&dir=asc" direcao="none">
          Cliente
        </SortHeaderLink>
      </>,
    );

    act(() => fireEvent.click(screen.getByRole("link", { name: /Cliente/ })));
    act(() => {
      irPara("/clientes");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    digitar("aurora");
    act(() => vi.advanceTimersByTime(350));
    expect(ultimoDestino()).toBe("/clientes?q=aurora");
  });

  it("DENTRO da janela do round-trip a intenção continua valendo", () => {
    // A contra-prova das guardas: elas não podem matar o caso que justifica a
    // existência do mecanismo — dois controles dentro do mesmo round-trip.
    render(
      <>
        <SearchInput totalResultados={40} />
        <SortHeaderLink coluna="name" hrefInicial="/clientes?sort=name&dir=asc" direcao="none">
          Cliente
        </SortHeaderLink>
      </>,
    );

    digitar("aurora");
    act(() => fireEvent.blur(screen.getByLabelText("Buscar cliente")));
    // 200ms depois — dentro do round-trip, nada commitou.
    act(() => vi.advanceTimersByTime(200));
    act(() => fireEvent.click(screen.getByRole("link", { name: /Cliente/ })));

    expect(ultimoDestino()).toContain("q=aurora");
    expect(ultimoDestino()).toContain("sort=name");
  });

  it("expirada a janela, a intenção morre mesmo sem commit nem popstate", () => {
    render(
      <>
        <SearchInput totalResultados={40} />
        <SortHeaderLink coluna="name" hrefInicial="/clientes?sort=name&dir=asc" direcao="none">
          Cliente
        </SortHeaderLink>
      </>,
    );

    digitar("aurora");
    act(() => fireEvent.blur(screen.getByLabelText("Buscar cliente")));
    act(() => vi.advanceTimersByTime(2_000)); // além do TTL
    act(() => fireEvent.click(screen.getByRole("link", { name: /Cliente/ })));

    expect(ultimoDestino()).not.toContain("q=aurora");
  });
});
