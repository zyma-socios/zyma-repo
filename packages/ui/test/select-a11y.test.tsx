import * as React from "react";
import { render, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Button } from "../src/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../src/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../src/select";

/**
 * ✅ TRAVA — O FUNDO ESCONDIDO PELO `Select` NÃO PODE CONTINUAR FOCÁVEL (B63),
 * **E FECHAR O SELECT NÃO PODE MATAR A TELA** (B401).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ESTE ARQUIVO EXISTE NA SEGUNDA VERSÃO, E A PRIMEIRA É A LIÇÃO
 *
 * A primeira versão testava `Select` SOZINHO, montando e desmontando. O
 * componente carregava um comentário dizendo que o caso de risco era
 * *"um `Select` dentro de um `Dialog`"* — **e esse caso não tinha teste**.
 *
 * O que aconteceu (B401): o conserto marcava o fundo como `inert` a partir de um
 * efeito que montava com o select FECHADO, e nunca desmontava. Num diálogo, a
 * sidebar morria ao ABRIR o diálogo, e depois de escolher um valor o diálogo
 * inteiro parava de aceitar clique **até recarregar a página**. A suíte inteira
 * ficou verde: `admin` 1223, `web` 577, `ui` 97, lint 7/7, types 8/8.
 *
 * **Trava que cobre o caso fácil e declara o difícil no comentário é a família
 * do B343** — e desta vez o custo não foi cobertura, foi o produto.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE NÃO USA `axe`, SENDO UM TESTE DE ACESSIBILIDADE
 *
 * Porque no jsdom o axe daria **verde no código defeituoso**. Medido: com o
 * popover aberto e o defeito de pé, o DOM tinha `<div aria-hidden="true">`
 * envolvendo um `<button>` — a violação inteira, montada — e `axe.run` devolveu
 * **0 violações**, porque a regra depende de o nó ser FOCÁVEL e a checagem de
 * foco passa por VISIBILIDADE, que jsdom não calcula.
 *
 * ⚠️ O defeito FOI medido em navegador, em `/clientes` do painel: com o Select
 * aberto, **18 nós focáveis e visíveis** dentro de 5 regiões `aria-hidden`.
 * Aqui a asserção é sobre o MECANISMO, que é determinístico e que o jsdom
 * consegue medir.
 */

afterEach(cleanup);

/** A marcação é assíncrona: o `hideOthers` do Radix entra num commit posterior. */
const tick = () => new Promise((r) => setTimeout(r, 0));

/** `open` CONTROLADO — `defaultOpen` é não-controlado e não fecha por rerender. */
function TelaComDialogo({ selectAberto }: { selectAberto: boolean }) {
  return (
    <div>
      <Button>sidebar</Button>
      <Dialog open>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar</DialogTitle>
          </DialogHeader>
          <Select open={selectAberto}>
            <SelectTrigger aria-label="Escolha">
              <SelectValue placeholder="Escolha" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="a">A</SelectItem>
            </SelectContent>
          </Select>
          <Button>salvar</Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function botao(texto: string) {
  return [...document.querySelectorAll("button")].find((b) => b.textContent?.includes(texto));
}

describe("Select — B63: o fundo escondido fica inerte", () => {
  it("com o popover ABERTO, todo escondido pelo Radix está inerte", async () => {
    render(
      <div>
        <Button>fundo</Button>
        <Select open>
          <SelectTrigger aria-label="Escolha">
            <SelectValue placeholder="Escolha" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="a">A</SelectItem>
          </SelectContent>
        </Select>
      </div>,
    );
    await tick();

    const escondidos = [
      ...document.querySelectorAll<HTMLElement>('[data-aria-hidden="true"]'),
    ].filter((el) => !el.hasAttribute("data-radix-focus-guard"));

    /* ⚠️ Sem este piso, a asserção de baixo ficaria verde sobre uma lista VAZIA
       — o modo de falha clássico de trava por varredura. */
    expect(escondidos.length).toBeGreaterThan(0);
    for (const el of escondidos) {
      expect(el.hasAttribute("inert"), `escondido sem inert: ${el.tagName}`).toBe(true);
    }
    expect(botao("fundo")!.closest("[inert]")).not.toBe(null);
  });

  it("com o popover FECHADO, não há inert nenhum", async () => {
    render(
      <div>
        <Button>fundo</Button>
        <Select open={false}>
          <SelectTrigger aria-label="Escolha">
            <SelectValue placeholder="Escolha" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="a">A</SelectItem>
          </SelectContent>
        </Select>
      </div>,
    );
    await tick();

    expect(document.querySelectorAll("[inert]").length).toBe(0);
  });
});

describe("☠️ B401 — Select DENTRO de Dialog: o caso que quebrou o painel", () => {
  it("com o diálogo aberto e o select FECHADO, nada está inerte", async () => {
    /*
     * ☠️ ESTE É O PRIMEIRO SINTOMA QUE O DONO VIU, e o mais fácil de não
     * procurar: a sidebar já nascia morta ao ABRIR o diálogo, antes de alguém
     * tocar no select. A causa era o efeito rodar com o select fechado.
     */
    render(<TelaComDialogo selectAberto={false} />);
    await tick();

    expect(document.querySelectorAll("[inert]").length).toBe(0);
    expect(botao("sidebar")!.closest("[inert]"), "sidebar morta com o select FECHADO").toBe(
      null,
    );
  });

  it("abrir e FECHAR o select devolve o diálogo — não fica morto até recarregar", async () => {
    /*
     * ☠️ O CASO QUE FALTAVA. Com o defeito da B401: `inert` sobrava no diálogo
     * depois de fechar o select, e o único caminho de saída era recarregar a
     * página. Reproduzido antes do conserto: `salvar` dentro de `[inert]` = true
     * DEPOIS de fechar.
     */
    const { rerender } = render(<TelaComDialogo selectAberto={false} />);
    await tick();

    rerender(<TelaComDialogo selectAberto />);
    await tick();
    /* Enquanto ABERTO, o diálogo estar inerte é CORRETO: o popover é modal, e é
       justamente o que a B63 pede. O defeito nunca foi este instante. */
    expect(botao("salvar")!.closest("[inert]")).not.toBe(null);

    rerender(<TelaComDialogo selectAberto={false} />);
    await tick();

    expect(botao("salvar")!.closest("[inert]"), "o diálogo ficou morto após fechar").toBe(null);
    expect(botao("sidebar")!.closest("[inert]"), "a sidebar ficou morta após fechar").toBe(null);
  });

  it("desmontar com o select aberto não deixa resíduo", async () => {
    const { unmount } = render(<TelaComDialogo selectAberto />);
    await tick();
    expect(document.querySelectorAll("[inert]").length).toBeGreaterThan(0);

    unmount();
    await tick();
    expect(document.querySelectorAll("[inert]").length).toBe(0);
  });
});
