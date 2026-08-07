import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Pagination } from "../src/pagination";

afterEach(() => {
  cleanup();
});

/**
 * B58 — o rodapé afirmava "no filtro" mesmo sem filtro nenhum.
 *
 * Achado quando o sprint 7 do admin baixou `pageSize` de 50 para 10: com 50
 * a `<Pagination>` nunca renderizava na base de teste (uma página só), então
 * ninguém tinha visto o texto. Com 10 ela passou a aparecer em toda visita, e
 * o cabeçalho da mesma tela — que distingue recorte de base inteira — dizia
 * uma coisa diferente do rodapé a poucas centenas de pixels de distância.
 */
describe("Pagination — rótulo do total (B58)", () => {
  const hrefFor = (p: number) => `/lista?p=${p}`;

  it("por padrão continua dizendo 'no filtro' — comportamento anterior preservado", () => {
    render(
      <Pagination page={1} totalPages={3} hrefFor={hrefFor} label="clientes" total={22} />,
    );
    expect(screen.getByText(/22 clientes no filtro/)).toBeTruthy();
  });

  it("filtered=false NÃO afirma 'no filtro' — é a correção do B58", () => {
    render(
      <Pagination
        page={1}
        totalPages={3}
        hrefFor={hrefFor}
        label="clientes"
        total={22}
        filtered={false}
      />,
    );
    expect(screen.getByText(/Página 1 de 3 · 22 clientes/)).toBeTruthy();
    expect(screen.queryByText(/no filtro/)).toBeNull();
  });

  it("filtered=true diz 'no filtro', explicitamente", () => {
    render(
      <Pagination
        page={1}
        totalPages={2}
        hrefFor={hrefFor}
        label="clientes"
        total={13}
        filtered={true}
      />,
    );
    expect(screen.getByText(/13 clientes no filtro/)).toBeTruthy();
  });

  it("sem total nenhum, filtered não tem o que qualificar", () => {
    render(<Pagination page={1} totalPages={2} hrefFor={hrefFor} label="clientes" filtered={false} />);
    expect(screen.getByText("Página 1 de 2")).toBeTruthy();
  });
});
