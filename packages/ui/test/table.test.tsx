import * as React from "react";
import { render, screen, cleanup, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableEmpty,
  TableHead,
  TableHeader,
  TableRow,
  TableSkeleton,
  tableRowTrigger,
  type SortDirection,
} from "../src/table";

/**
 * Travas do componente de tabela (D52).
 *
 * O foco aqui é o que a SPEC chama de "erro clássico": linha clicável sem
 * papel nem foco, ordenação sem `aria-sort`, vazio que não atravessa a
 * tabela e skeleton com o número errado de colunas. Cada um destes já nasceu
 * quebrado em algum admin — o teste existe para não renascer aqui.
 *
 * O que jsdom NÃO prova, e por isso continua na auditoria visual: o refluxo
 * em cards abaixo de 640px (não há layout), o cabeçalho fixo (não há scroll)
 * e a zebra (não há CSS externo).
 */

afterEach(cleanup);

function TabelaBase({ children }: { children: React.ReactNode }) {
  return (
    <Table label="Lista de clientes">
      <TableCaption>Clientes com plano e status.</TableCaption>
      {children}
    </Table>
  );
}

async function violacoes(ui: React.ReactElement) {
  const { container } = render(ui);
  const resultado = await axe.run(container, {
    // jsdom não aplica CSS: toda cor computada vira transparente (ver a
    // justificativa completa em a11y.test.tsx).
    rules: { "color-contrast": { enabled: false } },
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
  });
  return resultado.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length}x)`);
}

describe("Table — estrutura e papéis", () => {
  it("mantém os papéis de tabela mesmo com os papéis declarados à mão", async () => {
    // Os `role` explícitos existem porque o modo card troca o `display` e
    // apagaria os implícitos. Se essa declaração estiver errada, o axe acusa
    // em `aria-required-children`/`aria-required-parent`.
    expect(
      await violacoes(
        <TabelaBase>
          <TableHeader>
            <TableRow>
              <TableHead>Cliente</TableHead>
              <TableHead numeric>Membros</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell mobile="primary">Clínica Aurora</TableCell>
              <TableCell numeric label="Membros">
                12
              </TableCell>
            </TableRow>
          </TableBody>
        </TabelaBase>,
      ),
    ).toEqual([]);

    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.getAllByRole("columnheader")).toHaveLength(2);
    expect(screen.getAllByRole("cell")).toHaveLength(2);
  });

  it("a região rolável é alcançável por teclado e tem nome", () => {
    render(
      <TabelaBase>
        <TableBody>
          <TableRow>
            <TableCell>Clínica Aurora</TableCell>
          </TableRow>
        </TableBody>
      </TabelaBase>,
    );

    const regiao = screen.getByRole("region", { name: "Lista de clientes" });
    expect(regiao.getAttribute("tabindex")).toBe("0");
  });
});

describe("TableHead — ordenação", () => {
  it("emite aria-sort só nas colunas ordenáveis", () => {
    render(
      <TabelaBase>
        <TableHeader>
          <TableRow>
            <TableHead>Cliente</TableHead>
            <TableHead sortDirection="asc" onSort={() => {}}>
              Plano
            </TableHead>
            <TableHead sortDirection="desc" onSort={() => {}}>
              Status
            </TableHead>
            <TableHead sortDirection="none" onSort={() => {}}>
              Membros
            </TableHead>
          </TableRow>
        </TableHeader>
      </TabelaBase>,
    );

    const [cliente, plano, status, membros] = screen.getAllByRole("columnheader");
    // Coluna não ordenável não anuncia ordenação nenhuma — `aria-sort="none"`
    // em tudo faz o leitor de tela prometer o que a tela não faz.
    expect(cliente!.hasAttribute("aria-sort")).toBe(false);
    expect(plano!.getAttribute("aria-sort")).toBe("ascending");
    expect(status!.getAttribute("aria-sort")).toBe("descending");
    expect(membros!.getAttribute("aria-sort")).toBe("none");
  });

  it("valor de sortDirection fora do domínio vira 'none', não some", () => {
    // Vem de `?sort=` na URL com cast: o atributo sumir deixaria a seta
    // prometendo uma ordenação que o leitor de tela não anuncia.
    render(
      <TabelaBase>
        <TableHeader>
          <TableRow>
            <TableHead sortDirection={"ASC" as SortDirection} onSort={() => {}}>
              Plano
            </TableHead>
          </TableRow>
        </TableHeader>
      </TabelaBase>,
    );

    expect(screen.getByRole("columnheader").getAttribute("aria-sort")).toBe("none");
  });

  it("a coluna ordenável é ACIONÁVEL: botão real, Enter e Espaço", async () => {
    const user = userEvent.setup();
    const ordenar = vi.fn();

    render(
      <TabelaBase>
        <TableHeader>
          <TableRow>
            <TableHead sortDirection="none" onSort={ordenar}>
              Plano
            </TableHead>
          </TableRow>
        </TableHeader>
      </TabelaBase>,
    );

    const botao = screen.getByRole("button", { name: /Plano/ });
    await user.click(botao);
    expect(ordenar).toHaveBeenCalledTimes(1);

    botao.focus();
    await user.keyboard("{Enter}");
    await user.keyboard(" ");
    expect(ordenar).toHaveBeenCalledTimes(3);
  });

  it("sem onSort NÃO desenha seta — afordância órfã é pior que nenhuma", () => {
    // O modo em que o call-site traz o próprio acionador (link de URL). Se o
    // componente desenhasse a seta aqui, ela pareceria clicável sem sê-lo.
    render(
      <TabelaBase>
        <TableHeader>
          <TableRow>
            <TableHead>Cliente</TableHead>
            <TableHead sortDirection="asc">Plano</TableHead>
          </TableRow>
        </TableHeader>
      </TabelaBase>,
    );

    const [cliente, plano] = screen.getAllByRole("columnheader");
    expect(cliente!.querySelector("svg")).toBeNull();
    expect(plano!.querySelector("svg")).toBeNull();
    // ...mas o estado continua anunciado, porque o call-site ordena de fato.
    expect(plano!.getAttribute("aria-sort")).toBe("ascending");
  });
});

describe("TableRow — linha clicável", () => {
  it("a linha NÃO vira botão falso: sem role=button e sem tabindex no <tr>", () => {
    render(
      <TabelaBase>
        <TableBody>
          <TableRow interactive>
            <TableCell mobile="primary">
              <a href="/clientes/1" className={tableRowTrigger}>
                Clínica Aurora
              </a>
            </TableCell>
          </TableRow>
        </TableBody>
      </TabelaBase>,
    );

    const linha = screen.getByRole("row");
    expect(linha.getAttribute("role")).toBe("row");
    expect(linha.hasAttribute("tabindex")).toBe(false);
    // Quem carrega a interação é o acionador real dentro da célula.
    expect(within(linha).getByRole("link", { name: "Clínica Aurora" })).toBeTruthy();
  });

  it("acionador de botão responde a Tab, Enter e Espaço", async () => {
    const user = userEvent.setup();
    const abrir = vi.fn();

    render(
      <TabelaBase>
        <TableBody>
          <TableRow interactive>
            <TableCell mobile="primary">
              <button type="button" className={tableRowTrigger} onClick={abrir}>
                Clínica Aurora
              </button>
            </TableCell>
          </TableRow>
        </TableBody>
      </TabelaBase>,
    );

    // A região rolável é a primeira parada; o acionador é a segunda.
    await user.tab();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("button"));

    await user.keyboard("{Enter}");
    expect(abrir).toHaveBeenCalledTimes(1);

    await user.keyboard(" ");
    expect(abrir).toHaveBeenCalledTimes(2);
  });
});

describe("TableCell — rótulo do card e alinhamento", () => {
  it("o rótulo do card é texto REAL (o <thead> some no mobile)", () => {
    render(
      <TabelaBase>
        <TableBody>
          <TableRow>
            <TableCell label="Plano">Essencial</TableCell>
          </TableRow>
        </TableBody>
      </TabelaBase>,
    );

    const rotulo = screen.getByText("Plano");
    // Se fosse `aria-hidden`, no card o leitor de tela anunciaria "Essencial"
    // sem dizer de que coluna — e o cabeçalho está em display:none lá.
    expect(rotulo.getAttribute("aria-hidden")).toBeNull();
    expect(rotulo.className).toContain("sm:hidden");
  });

  it("alinhamento numérico vem da prop, não de classe no call-site", () => {
    render(
      <TabelaBase>
        <TableBody>
          <TableRow>
            <TableCell numeric label="Membros">
              12
            </TableCell>
          </TableRow>
        </TableBody>
      </TabelaBase>,
    );

    const celula = screen.getByRole("cell");
    expect(celula.className).toContain("sm:text-right");
    expect(celula.className).toContain("sm:tabular-nums");
  });
});

describe("Estados", () => {
  it("o vazio atravessa todas as colunas", () => {
    render(
      <TabelaBase>
        <TableBody>
          <TableEmpty colSpan={6}>Nenhum cliente cadastrado ainda.</TableEmpty>
        </TableBody>
      </TabelaBase>,
    );

    expect(screen.getByRole("cell").getAttribute("colspan")).toBe("6");
    expect(screen.getByText("Nenhum cliente cadastrado ainda.")).toBeTruthy();
  });

  it("o skeleton tem o número de colunas da tabela real", () => {
    render(
      <TabelaBase>
        <TableSkeleton columns={6} rows={3} />
      </TabelaBase>,
    );

    const corpo = screen.getByRole("rowgroup");
    expect(corpo.getAttribute("aria-busy")).toBe("true");
    // 3 linhas de dado + 1 linha sr-only que anuncia o carregamento.
    const linhas = corpo.querySelectorAll("tr");
    expect(linhas).toHaveLength(4);
    expect(linhas[1]!.querySelectorAll("td")).toHaveLength(6);
    expect(screen.getByRole("status").textContent).toBe("Carregando…");
  });
});
