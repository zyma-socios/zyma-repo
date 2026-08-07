import * as React from "react";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A navegação da lista de AVISOS durante o round-trip.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE ARQUIVO EXISTE, SENDO QUE O DE CLIENTES JÁ EXISTE
 *
 * O mecanismo é o mesmo (`lib/navegacao-em-voo.ts`, extraído no sprint 2 do que
 * o sprint 1 construiu), mas cada lista o instancia com o SEU parser e o SEU
 * construtor de href — e é aí que mora o erro fácil: montar o destino com
 * `URLSearchParams` do zero, ou deixar um `<Link href>` renderizado no servidor
 * decidir para onde ir. Os dois apagam o que os outros controles escolheram,
 * em silêncio, e nenhum teste da lista de clientes veria isso.
 *
 * O mock separa INTENÇÃO de COMMIT: `push`/`replace` só registram, e
 * `commitar()` é o que escreve na URL. É a única forma honesta de modelar a
 * janela em que `window.location` ainda é a URL antiga — no Next 16 quem escreve
 * no history é um `useInsertionEffect` que só dispara no commit da transição, e
 * entre disparar e commitar cabe o round-trip inteiro do servidor.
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

// As server actions do painel não podem ser importadas num runner sem banco.
vi.mock("@/lib/actions/announcements", () => ({
  listAnnouncements: async () => ({ ok: true, data: { rows: [], total: 0 } }),
  countAnnouncementReach: async () => ({ ok: true, data: { clinicasAlcancadas: 0 } }),
  saveAnnouncement: async () => ({ ok: true, data: {} }),
  publishAnnouncement: async () => ({ ok: true, data: {} }),
  archiveAnnouncement: async () => ({ ok: true, data: null }),
}));

import { SearchInput } from "@/app/(admin)/avisos/_components/search-input";
import { AnnouncementFilters } from "@/app/(admin)/avisos/_components/announcement-filters";
import { AnnouncementsPagination } from "@/app/(admin)/avisos/_components/announcements-pagination";
import {
  limparNavegacaoPendente,
  parseAnnouncementsState,
  type AnnouncementsListState,
} from "@/app/(admin)/avisos/_components/list-url";

/** Estado do servidor: o que o último render entregou — pode estar velho. */
function estadoDoServidor(): AnnouncementsListState {
  const p = new URLSearchParams(window.location.search);
  return parseAnnouncementsState((k) => p.get(k));
}

/** Commita a última navegação: é aqui que a URL do navegador finalmente muda. */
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
    fireEvent.change(screen.getByLabelText("Buscar aviso"), { target: { value: valor } });
  });
}

beforeEach(() => {
  push.mockClear();
  replace.mockClear();
  navegacoes.length = 0;
  limparNavegacaoPendente();
  irPara("/avisos");
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe("buscar e filtrar sem esperar o round-trip", () => {
  it("o termo sobrevive à troca de filtro de estado", () => {
    render(
      <>
        <SearchInput totalResultados={4} />
        <AnnouncementFilters />
      </>,
    );

    digitar("manutenção");
    act(() => fireEvent.blur(screen.getByLabelText("Buscar aviso")));
    expect(ultimoDestino()).toBe("/avisos?q=manuten%C3%A7%C3%A3o");

    // NADA commitou: a URL do navegador ainda é a original.
    expect(window.location.search).toBe("");

    // Trocar o filtro AGORA precisa preservar o termo em voo.
    act(() => {
      fireEvent.keyDown(screen.getByLabelText("Filtrar por estado"), { key: "Enter" });
    });
    act(() => {
      fireEvent.click(screen.getByRole("option", { name: "Publicado" }));
    });

    expect(ultimoDestino()).toContain("q=manuten%C3%A7%C3%A3o");
    expect(ultimoDestino()).toContain("estado=PUBLICADO");
  });

  it("o filtro de tipo enxerga o estado escolhido antes dele", () => {
    render(<AnnouncementFilters />);

    act(() => {
      fireEvent.keyDown(screen.getByLabelText("Filtrar por estado"), { key: "Enter" });
    });
    act(() => {
      fireEvent.click(screen.getByRole("option", { name: "Rascunho" }));
    });
    expect(ultimoDestino()).toBe("/avisos?estado=RASCUNHO");
    expect(window.location.search).toBe(""); // ainda em voo

    act(() => {
      fireEvent.keyDown(screen.getByLabelText("Filtrar por tipo"), { key: "Enter" });
    });
    act(() => {
      fireEvent.click(screen.getByRole("option", { name: "Manutenção" }));
    });

    expect(ultimoDestino()).toContain("estado=RASCUNHO");
    expect(ultimoDestino()).toContain("tipo=MANUTENCAO");
  });

  it("a paginação preserva o recorte em voo em vez do href congelado", () => {
    irPara("/avisos?estado=PUBLICADO");
    render(
      <>
        <SearchInput totalResultados={40} />
        <AnnouncementsPagination state={estadoDoServidor()} totalPages={3} total={40} />
      </>,
    );

    digitar("beta");
    act(() => fireEvent.blur(screen.getByLabelText("Buscar aviso")));
    expect(window.location.search).toBe("?estado=PUBLICADO"); // não commitou

    // O href do link da página 2 foi montado no render anterior e não conhece
    // o termo. O clique tem de remontar o destino.
    act(() => {
      fireEvent.click(screen.getByRole("link", { name: "Página 2" }));
    });

    expect(ultimoDestino()).toContain("q=beta");
    expect(ultimoDestino()).toContain("estado=PUBLICADO");
    expect(ultimoDestino()).toContain("p=2");
  });
});

describe("a intenção não é imortal — as três guardas", () => {
  it("consumida no commit: voltar à URL de origem não ressuscita o recorte", () => {
    const { rerender } = render(<AnnouncementFilters />);

    act(() => {
      fireEvent.keyDown(screen.getByLabelText("Filtrar por estado"), { key: "Enter" });
    });
    act(() => {
      fireEvent.click(screen.getByRole("option", { name: "Publicado" }));
    });
    const destino = ultimoDestino();

    /*
     * O commit real do Next é DUAS coisas: a URL muda E os componentes client
     * re-renderizam. É o re-render que dispara `useSincronizaListaUrl` e
     * consome a intenção. Simular só a troca de URL testaria um cenário que não
     * acontece — e foi assim que a primeira versão deste teste acusou uma falha
     * que não existe.
     */
    act(() => commitar());
    rerender(<AnnouncementFilters />);
    expect(window.location.search).toBe("?estado=PUBLICADO");

    // De volta à lista limpa (menu, ou "limpar filtros").
    act(() => irPara("/avisos"));
    rerender(<AnnouncementFilters />);
    navegacoes.length = 0;

    act(() => {
      fireEvent.keyDown(screen.getByLabelText("Filtrar por tipo"), { key: "Enter" });
    });
    act(() => {
      fireEvent.click(screen.getByRole("option", { name: "Aviso" }));
    });

    // O estado abandonado NÃO pode voltar de carona.
    expect(ultimoDestino()).toBe("/avisos?tipo=AVISO");
    expect(ultimoDestino()).not.toBe(destino);
  });

  it("popstate (voltar do navegador) mata a intenção na hora", () => {
    render(
      <>
        <SearchInput totalResultados={4} />
        <AnnouncementFilters />
      </>,
    );

    digitar("beta");
    act(() => fireEvent.blur(screen.getByLabelText("Buscar aviso")));
    expect(ultimoDestino()).toBe("/avisos?q=beta");

    // A pessoa aperta "voltar" antes de o round-trip terminar.
    act(() => {
      irPara("/avisos");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    navegacoes.length = 0;

    act(() => {
      fireEvent.keyDown(screen.getByLabelText("Filtrar por estado"), { key: "Enter" });
    });
    act(() => {
      fireEvent.click(screen.getByRole("option", { name: "Publicado" }));
    });

    expect(ultimoDestino()).toBe("/avisos?estado=PUBLICADO");
  });

  it("TTL: intenção velha demais é descartada", () => {
    render(
      <>
        <SearchInput totalResultados={4} />
        <AnnouncementFilters />
      </>,
    );

    digitar("beta");
    act(() => fireEvent.blur(screen.getByLabelText("Buscar aviso")));
    expect(ultimoDestino()).toBe("/avisos?q=beta");

    // Nenhuma das outras guardas viu nada: a URL não mudou e não houve
    // popstate. Passados os 10s, o backstop entra.
    act(() => {
      vi.advanceTimersByTime(11_000);
    });
    navegacoes.length = 0;

    act(() => {
      fireEvent.keyDown(screen.getByLabelText("Filtrar por estado"), { key: "Enter" });
    });
    act(() => {
      fireEvent.click(screen.getByRole("option", { name: "Publicado" }));
    });

    expect(ultimoDestino()).toBe("/avisos?estado=PUBLICADO");
  });
});

describe("mudar de recorte volta para a página 1", () => {
  it("filtrar a partir da página 7 não mantém ?p=7", () => {
    irPara("/avisos?p=7");
    render(<AnnouncementFilters />);

    act(() => {
      fireEvent.keyDown(screen.getByLabelText("Filtrar por estado"), { key: "Enter" });
    });
    act(() => {
      fireEvent.click(screen.getByRole("option", { name: "Publicado" }));
    });

    expect(ultimoDestino()).toBe("/avisos?estado=PUBLICADO");
  });

  it("buscar a partir da página 7 também", () => {
    irPara("/avisos?p=7");
    render(<SearchInput totalResultados={4} />);

    digitar("beta");
    act(() => fireEvent.blur(screen.getByLabelText("Buscar aviso")));

    expect(ultimoDestino()).toBe("/avisos?q=beta");
  });
});
