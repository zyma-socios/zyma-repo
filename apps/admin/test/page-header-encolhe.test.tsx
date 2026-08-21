import { render, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { PageHeader } from "../app/(admin)/_components/page-header";

/**
 * ✅ TRAVA — O CABEÇALHO CEDE ESPAÇO EM VEZ DE TRANSBORDAR (B330a).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ E A PRIMEIRA COISA A DIZER É O QUE ESTA TRAVA **NÃO** É
 *
 * Ela é prova de EXISTÊNCIA (as classes estão lá), **não de comportamento** (o
 * cabeçalho realmente quebra em 375px). jsdom não calcula geometria: nenhum
 * teste deste repositório consegue medir transbordo. Vender isto como garantia
 * de layout seria exatamente o que o **B343** registrou — prova que afirma um
 * literal e sobrevive a qualquer mutação de comportamento.
 *
 * O que ela entrega, e é útil o suficiente para existir: quem apagar o
 * `min-w-0` ou repuser o `shrink-0` — as duas coisas que um "limpar classes"
 * faria sem pensar — chega VERMELHO aqui em vez de chegar na tela do dono. A
 * conferência visual das seis telas continua sendo auditoria de navegador, e
 * está declarada como pendente na linha do B330.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O DEFEITO
 *
 * O slot de ações tinha `shrink-0`: ele não cedia um pixel. A partir da terceira
 * ação empurrava o título — que, sem `min-w-0`, também não cedia, porque item
 * flex tem largura mínima automática e `break-words` nunca chega a agir. O
 * resultado era transbordo em vez de quebra. O **B200** tratou o sintoma (limitar
 * a três ações); esta é a causa.
 */

afterEach(cleanup);

describe("PageHeader — B330a: título e ações cedem espaço", () => {
  it("o `<h1>` tem `min-w-0` — sem ele o `break-words` não age", () => {
    const { container } = render(<PageHeader title="Um título bem longo de clínica" />);

    const h1 = container.querySelector("h1");
    expect(h1).toBeTruthy();
    expect(h1!.className).toContain("min-w-0");
    /* `break-words` sozinho é o que estava lá quando o bug existia: ele depende
       de o elemento poder encolher, e sem `min-w-0` ele não pode. Os dois juntos
       ou nenhum. */
    expect(h1!.className).toContain("break-words");
  });

  it("o slot de ações NÃO tem `shrink-0` — é o que causava o transbordo", () => {
    const { getByText, container } = render(
      <PageHeader
        title="Financeiro"
        actions={
          <>
            <button>Uma</button>
            <button>Duas</button>
            <button>Três</button>
          </>
        }
      />,
    );

    const slot = getByText("Uma").parentElement!;
    expect(slot.className).not.toContain("shrink-0");
    /* E o `flex-wrap` PRECISA continuar: é ele que faz as ações descerem de
       linha agora que elas podem ceder. Tirar `shrink-0` sem `flex-wrap` trocaria
       transbordo por esmagamento. */
    expect(slot.className).toContain("flex-wrap");

    /* ⚠️ A guarda contra o teste virar tautologia: se o slot deixasse de existir
       (alguém renomeia a prop, o call-site muda), `slot` seria outro elemento e
       as asserções acima passariam por acaso. */
    expect(container.querySelectorAll("button")).toHaveLength(3);
  });

  it("sem ações, o cabeçalho não renderiza o slot — nada de div vazia", () => {
    const { container } = render(<PageHeader title="Clientes" />);
    expect(container.querySelectorAll("button")).toHaveLength(0);
  });
});
