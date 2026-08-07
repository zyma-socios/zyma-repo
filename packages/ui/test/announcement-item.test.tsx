import * as React from "react";
import { render, screen, cleanup } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it } from "vitest";

import { AnnouncementItem } from "../src/announcement-item";

/**
 * TRAVAS DO ITEM DE AVISO (SPEC-ADMIN-OPERACAO 2.2/2.3, D56).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE ARQUIVO EXISTE
 *
 * Este componente renderiza texto escrito no painel administrativo dentro do
 * app de TODA a base de clientes. É o vetor de XSS armazenado de maior alcance
 * do produto, e a defesa inteira é uma escolha de implementação que não deixa
 * rastro nenhum quando é desfeita: usar filhos de JSX em vez de
 * `dangerouslySetInnerHTML`.
 *
 * Alguém pedindo negrito no corpo do aviso daqui a três meses conserta isso com
 * uma linha, e nenhum gate atual pegaria — o texto continuaria aparecendo, só
 * que interpretado. Estes testes existem para essa terça-feira.
 */

afterEach(cleanup);

const BASE = {
  kind: "MANUTENCAO" as const,
  title: "Manutenção programada",
  body: "O sistema fica fora do ar no domingo.",
  linkLabel: null,
};

describe("escape — o corpo é TEXTO, nunca marcação (D56)", () => {
  it("<script> no corpo aparece como texto, não vira elemento", () => {
    const { container } = render(
      <AnnouncementItem {...BASE} body={'<script>alert("xss")</script>'} />,
    );
    expect(container.querySelector("script")).toBeNull();
    expect(screen.getByText('<script>alert("xss")</script>')).toBeTruthy();
  });

  it("<img onerror> no corpo não vira imagem", () => {
    const { container } = render(
      <AnnouncementItem {...BASE} body={"<img src=x onerror=alert(1)>"} />,
    );
    expect(container.querySelector("img")).toBeNull();
  });

  it("marcação no TÍTULO também é escapada", () => {
    const { container } = render(
      <AnnouncementItem {...BASE} title={"<b>urgente</b><script>x()</script>"} />,
    );
    expect(container.querySelector("b")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
    expect(screen.getByText("<b>urgente</b><script>x()</script>")).toBeTruthy();
  });

  it("nenhum nó do item usa innerHTML cru — a trava estrutural", () => {
    // Se alguém trocar o parágrafo por `dangerouslySetInnerHTML`, os dois
    // primeiros testes quebram. Este cobre o caso em que o HTML injetado é
    // inerte (uma tag desconhecida) e mesmo assim indica que a porta abriu.
    const { container } = render(
      <AnnouncementItem {...BASE} body={"<zyma-custom>oi</zyma-custom>"} />,
    );
    expect(container.querySelector("zyma-custom")).toBeNull();
  });
});

describe("nada focável aqui dentro — a trava do gate de acessibilidade", () => {
  /*
   * O componente vive dentro de um `role="menu"` no sino. Link e botão soltos
   * ali ficam inalcançáveis por teclado (o Radix faz `preventDefault` no Tab e o
   * roving focus só percorre `MenuItem`), e o axe acusa `aria-required-children`
   * com impacto `critical`. Foi exatamente por isso que o gate reprovou a
   * primeira versão. Quem monta a âncora e o "Dispensar" é o chamador.
   */
  it("não renderiza âncora, nem com rótulo de link", () => {
    render(<AnnouncementItem {...BASE} linkLabel="Ver status" />);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("não renderiza botão", () => {
    render(<AnnouncementItem {...BASE} linkLabel="Ver status" />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("nenhum descendente é focável", () => {
    const { container } = render(<AnnouncementItem {...BASE} linkLabel="Ver status" />);
    expect(
      container.querySelectorAll("a, button, input, select, textarea, [tabindex]"),
    ).toHaveLength(0);
  });

  it("mostra o rótulo do link como afordância, avisando que abre em nova aba", () => {
    render(<AnnouncementItem {...BASE} linkLabel="Ver status" />);
    expect(screen.getByText("Ver status")).toBeTruthy();
    expect(screen.getByText("(abre em nova aba)")).toBeTruthy();
  });

  it("sem rótulo não há afordância de link — endereço cru nunca aparece", () => {
    render(<AnnouncementItem {...BASE} linkLabel={null} />);
    expect(screen.queryByText("(abre em nova aba)")).toBeNull();
  });
});

describe("o item se distingue de uma notificação de clínica", () => {
  it("carrega o rótulo do tipo, visível", () => {
    render(<AnnouncementItem {...BASE} kind="NOVIDADE" />);
    expect(screen.getByText("Novidade")).toBeTruthy();
  });

  it("cada tipo tem o seu rótulo", () => {
    for (const [kind, rotulo] of [
      ["NOVIDADE", "Novidade"],
      ["MANUTENCAO", "Manutenção"],
      ["AVISO", "Aviso"],
    ] as const) {
      cleanup();
      render(<AnnouncementItem {...BASE} kind={kind} />);
      expect(screen.getByText(rotulo)).toBeTruthy();
    }
  });
});

describe("acessibilidade", () => {
  it("sem violação do axe dentro de um role=menu, que é onde ele vive", async () => {
    // O contexto importa: o gate reprovou justamente por `aria-required-children`
    // do menu. Renderizar solto num `<main>` não teria pego.
    const { container } = render(
      <main>
        <div role="menu" aria-label="Notificações">
          <div role="menuitem" tabIndex={-1}>
            <AnnouncementItem {...BASE} linkLabel="Ver status" meta="há 2h" />
          </div>
          <div role="menuitem" tabIndex={-1}>
            Dispensar
          </div>
        </div>
      </main>,
    );
    const resultado = await axe.run(container);
    expect(resultado.violations).toEqual([]);
  });
});
