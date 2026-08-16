import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * 🔧 BANCADA DA GAVETA DO PLAYBOOK — para olhar o que os testes não olham.
 *
 * `playbook-na-tela.test.tsx` prova a SEMÂNTICA: os sintomas chegam, a busca
 * filtra, o vazio manda escalar. Nada disso responde "isto está legível numa
 * gaveta de 375px com sete blocos abertos" — jsdom não faz layout, e a gaveta
 * vive atrás de login com 2FA.
 *
 * Aqui a gaveta é ABERTA e o conteúdo do portal despejado, para ser casado com a
 * folha compilada do painel e aberto no navegador de verdade.
 *
 * ⚠️ O `Sheet` usa portal: a marcação NÃO está no `container` do render, está no
 * `document.body`. Despejar o container devolveria só o botão — e a bancada
 * ficaria verde mostrando nada, que é a forma de defeito que esta série
 * perseguiu do começo ao fim.
 */

vi.mock("server-only", () => ({}));

const { PlaybookSheet } = await import("@/app/(admin)/suporte/_components/playbook-sheet");

afterEach(cleanup);

const SAIDA = join(tmpdir(), "zyma-bancada-playbook.html");

describe("bancada da gaveta", () => {
  it("despeja a gaveta ABERTA, com todos os blocos expandidos", async () => {
    const u = userEvent.setup();
    render(<PlaybookSheet />);
    await u.click(screen.getByRole("button", { name: /playbook/i }));

    const gaveta = await screen.findByRole("dialog");

    /* Abre todos os `<details>`: a bancada existe para ver o conteúdo, e o
       estado fechado já se vê no primeiro parágrafo. */
    for (const d of Array.from(gaveta.querySelectorAll("details"))) {
      d.setAttribute("open", "");
    }

    const html = gaveta.outerHTML;
    writeFileSync(SAIDA, html, "utf8");

    /* ⚠️ AS AFIRMAÇÕES SÃO O QUE FAZ DISTO UM TESTE — sem elas a bancada ficaria
       verde despejando um `<div>` vazio. */
    expect(html).toContain("Playbook técnico");
    expect(html).toContain("Fui cobrado duas vezes");
    expect(html).toContain("Gravei a consulta e a IA não gerou o texto");
    expect(html.match(/<details/g) ?? []).toHaveLength(7);
    expect(html.length).toBeGreaterThan(20_000);

    console.log(`[bancada-playbook] marcação em ${SAIDA}`);
  });
});
