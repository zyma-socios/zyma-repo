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
 * NOTA DE MODELO — reescrita ao fechar o achado, e a segunda versão importa.
 *
 * `commitar()` + `irPara()` mudam a URL sem re-render e sem `popstate`. Não
 * existe navegação real do Next assim: um commit RE-RENDERIZA a rota, e o
 * botão voltar dispara `popstate`. O modelo é mais hostil que a realidade.
 *
 * A primeira tentativa compensou essa hostilidade com TEMPO — dois segundos
 * antes de cada "voltar", com o argumento de que o gesto humano leva isso. O
 * gate derrubou, e com razão: o que faltava ao modelo era re-render, não
 * relógio. Compensando com tempo, os quatro casos passavam a provar o TTL, e
 * só ele — apagar o consumo no destino e o listener de `popstate` deixaria os
 * quatro VERDES. A regressão parava de travar a ressurreição que ela existe
 * para travar.
 *
 * Agora o commit é modelado como é: URL nova mais re-render, relógio parado.
 * Assim cada caso exercita a guarda certa, e o TTL fica isolado no seu próprio
 * teste, mais abaixo.
 */


/**
 * As telas dos casos, como funções: cada render relê o estado do SERVIDOR, que
 * é exatamente o que acontece quando um commit de navegação re-renderiza a
 * rota. É esse re-render que consome a intenção pendente.
 */
function TelaBuscaEOrdenacao() {
  return (
    <>
      <SearchInput totalResultados={40} />
      <SortHeaderLink
        coluna="name"
        hrefInicial={buildSortHref(estadoDoServidor(), "name")}
        direcao="none"
      >
        Cliente
      </SortHeaderLink>
    </>
  );
}

function TelaOrdenacaoEPaginacao() {
  return (
    <>
      <SortHeaderLink
        coluna="name"
        hrefInicial={buildSortHref(estadoDoServidor(), "name")}
        direcao="none"
      >
        Cliente
      </SortHeaderLink>
      <ClientsPagination state={estadoDoServidor()} totalPages={3} total={500} />
    </>
  );
}

describe("SABOTAGEM: voltar para a URL DE ORIGEM da navegação", () => {
  it("a ordenação abandonada no voltar é ressuscitada pela busca seguinte", () => {
    const { rerender } = render(<TelaBuscaEOrdenacao />);

    // 1. Usuário ordena por Nome. Isto REGISTRA a intenção com origemUrl="/clientes".
    act(() => fireEvent.click(screen.getByRole("link", { name: /Cliente/ })));
    expect(ultimoDestino()).toBe("/clientes?sort=name&dir=asc");

    // 2. O servidor responde: a URL vira o destino E a rota re-renderiza.
    //    É esse re-render que consome a intenção — não a passagem do tempo.
    act(() => commitar());
    rerender(<TelaBuscaEOrdenacao />);
    expect(window.location.search).toBe("?sort=name&dir=asc");

    // 3. Usuário aperta VOLTAR. A URL retorna a "/clientes" — a lista some da
    //    ordenação por nome e volta para "mais recentes". Recorte ABANDONADO.
    act(() => irPara("/clientes"));
    rerender(<TelaBuscaEOrdenacao />);

    // 4. Agora ele busca. Nenhuma navegação está em voo. Relógio parado em
    //    zero de propósito: quem fecha aqui é o consumo no destino.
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

    // O commit re-renderiza (é o que consome a intenção)…
    rerender(
      <SortHeaderLink
        coluna="name"
        hrefInicial={buildSortHref(estadoDoServidor(), "name")}
        direcao="none"
      >
        Cliente
      </SortHeaderLink>,
    );

    // …e então o usuário VOLTA: o servidor renderiza de novo em createdAt desc,
    // e o cabeçalho volta a anunciar "não ordenado por mim".
    act(() => irPara("/clientes"));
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
    // Aqui quem fecha é a limpeza no MOUNT: sair da rota desmonta a lista.
    cleanup();
    act(() => {
      irPara("/clientes/org_abc");
      irPara("/clientes");
    });

    render(<SearchInput totalResultados={40} />);
    digitar("aurora");
    act(() => vi.advanceTimersByTime(350));

    expect(ultimoDestino()).toBe("/clientes?q=aurora");
  });

  it("a paginação também herda o recorte abandonado", () => {
    const { rerender } = render(<TelaOrdenacaoEPaginacao />);

    act(() => fireEvent.click(screen.getByRole("link", { name: /Cliente/ })));
    act(() => commitar());
    rerender(<TelaOrdenacaoEPaginacao />);
    act(() => irPara("/clientes"));
    rerender(<TelaOrdenacaoEPaginacao />);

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

  it("uma navegação LENTA mas legítima não é atropelada pelo teto", () => {
    // O teto começou em 1,5s e cortava aqui: 1,6s de round-trip é plausível na
    // primeira busca da sessão (conexão fria + INSERT de auditoria), e o termo
    // digitado era descartado justamente quando a tela demorava.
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
    act(() => vi.advanceTimersByTime(1_600)); // servidor lento, nada commitou
    act(() => fireEvent.click(screen.getByRole("link", { name: /Cliente/ })));

    expect(ultimoDestino()).toContain("q=aurora");
    expect(ultimoDestino()).toContain("sort=name");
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
    act(() => vi.advanceTimersByTime(11_000)); // além do TTL
    act(() => fireEvent.click(screen.getByRole("link", { name: /Cliente/ })));

    expect(ultimoDestino()).not.toContain("q=aurora");
  });
});
