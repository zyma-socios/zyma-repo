import * as React from "react";
import { render, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Button } from "../src/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../src/select";

/**
 * ✅ TRAVA — O FUNDO ESCONDIDO PELO `Select` NÃO PODE CONTINUAR FOCÁVEL (B63).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO NÃO USA O `axe`, sendo um teste de acessibilidade
 *
 * Porque no jsdom o axe daria **verde no código defeituoso**, e verde por
 * limitação de ambiente é pior que ausência de teste.
 *
 * Medido em 21/08/2026: com o popover aberto e o defeito de pé, o DOM tinha
 * `<div data-aria-hidden="true" aria-hidden="true">` envolvendo um `<button>`
 * — a violação `aria-hidden-focus` inteira, montada. E `axe.run` devolveu
 * **0 violações**. A razão é conhecida: a regra depende de o elemento ser
 * FOCÁVEL, e a checagem de foco do axe passa por visibilidade; jsdom não
 * calcula geometria, então nada é "visível" e a regra não se aplica a ninguém.
 * O `a11y.test.tsx` ao lado continua valendo para o que ele cobre — mas ele
 * NÃO pegaria este bug, e foi por isso que o bug atravessou dois sprints.
 *
 * Então aqui a asserção é sobre o MECANISMO, que é determinístico: todo
 * elemento que o Radix marcou como escondido tem de estar `inert`. Isso é o que
 * a regra pede, escrito de forma que o jsdom consegue medir.
 *
 * ⚠️ O que continua sendo auditoria de NAVEGADOR: a reexecução do axe numa tela
 * real do painel, que é onde os 6 e os 7 nós foram contados. Este arquivo trava
 * a causa; ele não substitui a medição.
 */

afterEach(cleanup);

function TelaComSelect({ aberto }: { aberto: boolean }) {
  return (
    <div>
      <Button>um botão focável no fundo</Button>
      <Select defaultOpen={aberto}>
        <SelectTrigger aria-label="Escolha uma opção">
          <SelectValue placeholder="Escolha" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="a">A</SelectItem>
          <SelectItem value="b">B</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

/**
 * ⚠️ A marcação é ASSÍNCRONA por construção, e o teste tem de respeitar isso.
 *
 * O conteúdo do `Select` vai por `Portal` e entra num commit POSTERIOR ao efeito
 * do wrapper — medido: quando o efeito roda, `[data-aria-hidden]` no documento
 * ainda é **0**. Por isso o conserto observa (`MutationObserver`) em vez de tirar
 * um instantâneo, e por isso aqui se espera um tick antes de afirmar. Um teste
 * síncrono reprovaria o conserto CERTO — e a tentação seria "consertar" o
 * componente para caber no teste.
 */
const tick = () => new Promise((r) => setTimeout(r, 0));

/** Os escondidos pelo Radix que NÃO são as sentinelas de foco dele. */
function fundoEscondido(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-aria-hidden="true"]')).filter(
    (el) => !el.hasAttribute("data-radix-focus-guard"),
  );
}

describe("Select — B63: `aria-hidden` no fundo só é verdade com `inert`", () => {
  it("com o popover ABERTO, o fundo escondido está inerte", async () => {
    render(<TelaComSelect aberto />);
    await tick();

    const escondidos = fundoEscondido();
    /*
     * ⚠️ Este `toBeGreaterThan` não é enfeite: sem ele, uma mudança que fizesse
     * o Radix parar de esconder o fundo (ou o seletor parar de casar) deixaria a
     * asserção de baixo verde sobre uma lista VAZIA — o modo de falha clássico
     * de trava por varredura, e o mesmo que a B379 pagou.
     */
    expect(escondidos.length).toBeGreaterThan(0);
    for (const el of escondidos) {
      expect(el.hasAttribute("inert"), `escondido sem inert: ${el.tagName}`).toBe(true);
    }
  });

  it("o botão do fundo está DENTRO da região inerte — é ele que era alcançável", async () => {
    /*
     * A asserção que amarra o conserto ao SINTOMA. Sem ela, marcar `inert` num
     * wrapper vazio qualquer passaria nos outros casos.
     */
    render(<TelaComSelect aberto />);
    await tick();

    const botao = Array.from(document.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("um botão focável no fundo"),
    );
    expect(botao).toBeTruthy();
    expect(botao!.closest("[inert]"), "o botão do fundo continua fora de região inerte").not.toBe(
      null,
    );
  });

  it("com o popover FECHADO, não sobra `inert` nenhum — a tela volta a aceitar clique", async () => {
    /*
     * ☠️ O CASO QUE IMPEDE O CONSERTO DE VIRAR UM BUG PIOR. `inert` esquecido é
     * tela viva que não responde a nada — e o sintoma não aponta para o Select:
     * aponta para "o painel travou". A limpeza preserva o que JÁ era inerte
     * antes (um `Select` dentro de um `Dialog` é o caso real disso).
     */
    render(<TelaComSelect aberto={false} />);
    await tick();
    expect(document.querySelectorAll("[inert]").length).toBe(0);
  });

  it("abrir e fechar não deixa resíduo", async () => {
    const { unmount } = render(<TelaComSelect aberto />);
    await tick();
    expect(document.querySelectorAll("[inert]").length).toBeGreaterThan(0);

    unmount();
    await tick();
    expect(document.querySelectorAll("[inert]").length).toBe(0);
  });
});
