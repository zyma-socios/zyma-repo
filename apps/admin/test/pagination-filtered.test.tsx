import * as React from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * B58 — as duas telas que embrulham `<Pagination>` calculam `filtered`
 * corretamente.
 *
 * A regra em `packages/ui/test/pagination.test.tsx` prova o COMPONENTE (dado
 * `filtered`, o texto certo aparece). Este arquivo prova o CHAMADOR: que
 * `/clientes` e `/avisos` calculam `filtered` a partir do próprio estado da
 * URL, sem incluir `page` — folhear páginas não é filtrar.
 *
 * `apps/admin` não carrega `@testing-library/jest-dom` (`apps/web` carrega,
 * pelo `setup.ts`) — as asserções abaixo são de texto e atributo, não de
 * matcher extra.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

import { ClientsPagination } from "@/app/(admin)/clientes/_components/clients-pagination";
import { AnnouncementsPagination } from "@/app/(admin)/avisos/_components/announcements-pagination";
import type { ClientsListState } from "@/app/(admin)/clientes/_components/list-url";
import type { AnnouncementsListState } from "@/app/(admin)/avisos/_components/list-url";

beforeEach(() => {
  window.history.pushState({}, "", "/clientes");
});

afterEach(() => {
  cleanup();
});

function estadoClientes(over: Partial<ClientsListState> = {}): ClientsListState {
  return { status: null, search: "", sortBy: "createdAt", sortDir: "desc", page: 1, ...over };
}

function estadoAvisos(over: Partial<AnnouncementsListState> = {}): AnnouncementsListState {
  return { state: null, kind: null, q: "", ord: "recentes", page: 1, ...over };
}

describe("ClientsPagination — filtered não confunde página com filtro", () => {
  it("sem status nem busca, mesmo em página > 1: NÃO é 'no filtro'", () => {
    render(
      <ClientsPagination state={estadoClientes({ page: 2 })} totalPages={3} total={22} />,
    );
    expect(screen.getByText(/22 clientes$/)).toBeTruthy();
    expect(screen.queryByText(/no filtro/)).toBeNull();
  });

  it("com status ativo: É 'no filtro'", () => {
    render(
      <ClientsPagination
        state={estadoClientes({ status: "ACTIVE" })}
        totalPages={2}
        total={12}
      />,
    );
    expect(screen.getByText(/12 clientes no filtro/)).toBeTruthy();
  });

  it("com termo de busca: É 'no filtro'", () => {
    render(
      <ClientsPagination
        state={estadoClientes({ search: "aurora" })}
        totalPages={2}
        total={3}
      />,
    );
    expect(screen.getByText(/3 clientes no filtro/)).toBeTruthy();
  });
});

describe("AnnouncementsPagination — mesma régua", () => {
  it("sem state/kind/q, em página > 1: NÃO é 'no filtro'", () => {
    render(
      <AnnouncementsPagination state={estadoAvisos({ page: 2 })} totalPages={3} total={25} />,
    );
    expect(screen.getByText(/25 avisos$/)).toBeTruthy();
    expect(screen.queryByText(/no filtro/)).toBeNull();
  });

  it("com kind selecionado: É 'no filtro'", () => {
    render(
      <AnnouncementsPagination
        state={estadoAvisos({ kind: "MANUTENCAO" })}
        totalPages={2}
        total={7}
      />,
    );
    expect(screen.getByText(/7 avisos no filtro/)).toBeTruthy();
  });
});
