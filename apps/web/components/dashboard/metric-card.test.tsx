import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MetricCard } from "./metric-card";

/**
 * O `MetricCard` RENDERIZADO (AC-6.1.5).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ESTE ARQUIVO EXISTE PORQUE O `evaluator` REPROVOU O SPRINT 6 POR AQUI
 *
 * Ele varreu `apps` e `packages` e achou: **o `MetricCard` nunca era renderizado
 * em teste nenhum**. As duas travas do `AC-6.1.5` eram `toMatch` sobre a string
 * do arquivo, e ele derrubou as duas com mutações que **preservam o trecho
 * procurado e mudam o que a tela mostra**:
 *
 *   M-F — apagar `{hint}` de DENTRO do ramo `{acao && hint ? …}`, mantendo o
 *         ternário. O `InfoHint` **some do cartão**; a regex `/\{acao && hint \?/`
 *         continua casando. Suíte: 860 passed.
 *   M-G — trocar `{acao ?? (icon && …)}` por `{acao ?? null}{(icon && …)}`. Ação
 *         e ícone renderizam **juntos** — dois quadrados de 32px num cabeçalho
 *         de `min-w-44`, a densidade que o `??` existe para impedir. A regex
 *         `/\{acao\s*\?\?/` continua casando. Suíte: 860 passed.
 *
 * ⚠️ A REGRA DO "NÃO REPETIR" NÃO MANDA ABANDONAR O TESTE DE FONTE — ela diz que
 * ele guarda a ESTRUTURA que a medição escolheu, e continua valendo. O que
 * faltava era o outro lado: um caso que RENDERIZE e olhe o DOM. As duas
 * perguntas são diferentes, e o critério precisava das duas.
 *
 * ⛔ E nenhum caso aqui mede GEOMETRIA: jsdom não faz layout. Quem mede pixel é
 * o gate `conserta-design-ruim`, com a folha compilada. Aqui se mede
 * **quantos elementos existem e onde**, que é o que M-F e M-G quebram.
 */

afterEach(cleanup);

const HINT = <span data-testid="hint">?</span>;
const ACAO = (
  <button type="button" data-testid="acao" aria-label="Pedir ajuda com a receita de agosto" />
);
const ICONE = <svg data-testid="icone" />;

/**
 * O cabeçalho do cartão — a fileira `justify-between` com rótulo à esquerda e
 * um elemento à direita. O valor mora FORA dela, e é essa distinção que os
 * casos abaixo medem.
 *
 * ⚠️ A primeira versão deste helper subia DOIS níveis a partir do rótulo e
 * chegava no cartão inteiro — então "o hint não está no cabeçalho" olhava um nó
 * que contém o cabeçalho E o valor, e reprovava o código certo. Ancorar na
 * classe que define a fileira é o que torna a asserção sobre o que ela diz.
 */
function cabecalho(container: HTMLElement): HTMLElement {
  const cab = container.querySelector<HTMLElement>(".justify-between");
  if (!cab) throw new Error("cabeçalho do MetricCard não encontrado");
  return cab;
}

describe("com `acao` e `hint`, o hint sai do cabeçalho (AC-6.1.5)", () => {
  it("@spec:AC-6.1.5 ☠️ o hint continua NA TELA — some do rótulo e aparece uma vez só", () => {
    /*
     * ☠️ ESTE CASO MATA A M-F. Apagar o `{hint}` do ramo do número deixava o
     * `InfoHint` sumir do cartão sem nenhum teste acender — e é a ajuda que o
     * Épico 16 pôs ali de propósito, a mesma que a medição do gate se recusou a
     * sacrificar para caber o botão.
     */
    const { container } = render(
      <MetricCard label="Recebido no período" value="R$ 12.400,00" hint={HINT} acao={ACAO} />,
    );

    /* Existe, e existe UMA vez: duplicá-lo seria o outro jeito de errar. */
    expect(screen.getAllByTestId("hint")).toHaveLength(1);
    /* E NÃO está no cabeçalho — é isso que devolve a segunda linha ao rótulo. */
    expect(within(cabecalho(container)).queryByTestId("hint")).toBeNull();
  });

  it("@spec:AC-6.1.5 ☠️ o cabeçalho tem UM só elemento à direita do rótulo", () => {
    /*
     * ☠️ ESTE CASO MATA A M-G. Com ação e ícone renderizando juntos, o cabeçalho
     * ganha dois quadrados de 32px — a densidade que o `??` existe para impedir,
     * e que a 375px empurra o número para baixo.
     */
    const { container } = render(
      <MetricCard
        label="Recebido no período"
        value="R$ 12.400,00"
        icon={ICONE}
        acao={ACAO}
        hint={HINT}
      />,
    );

    const cab = cabecalho(container);
    expect(within(cab).getByTestId("acao")).toBeTruthy();
    expect(within(cab).queryByTestId("icone"), "a ação SUBSTITUI o ícone").toBeNull();
    /* Dois filhos: o rótulo e a ação. Nada além disso cabe nesta fileira. */
    expect(cab.children).toHaveLength(2);
  });
});

describe("sem `acao`, nada muda — a não-regressão dos outros cartões", () => {
  it("@spec:AC-6.1.5 o hint fica JUNTO do rótulo, como sempre esteve", () => {
    /*
     * `MetricCard` é usado em telas sem botão nenhum (ficha do paciente, os
     * outros quatro do financeiro). A regra do sprint 6 só pode valer quando há
     * `acao`: um hint que descesse sempre mudaria essas telas sem que ninguém
     * tivesse pedido.
     */
    const { container } = render(
      <MetricCard label="Recebido no período" value="R$ 12.400,00" hint={HINT} />,
    );

    expect(within(cabecalho(container)).getByTestId("hint")).toBeTruthy();
    expect(screen.getAllByTestId("hint")).toHaveLength(1);
  });

  it("@spec:AC-6.1.5 o ícone decorativo continua aparecendo, e continua `aria-hidden`", () => {
    const { container } = render(<MetricCard label="Recebido no período" value="7" icon={ICONE} />);

    const cab = cabecalho(container);
    const icone = within(cab).getByTestId("icone");
    expect(icone).toBeTruthy();
    /* Decoração: quem anuncia é o rótulo do cartão, não o glifo. */
    expect(icone.parentElement!.getAttribute("aria-hidden")).toBe("true");
  });

  it("o valor aparece nos dois arranjos — a guarda anti-vácuo", () => {
    /*
     * Sem isto, um `MetricCard` que não renderizasse o número passaria em todos
     * os casos acima: eles olham o cabeçalho e o hint, não o que o cartão existe
     * para mostrar.
     */
    const { unmount } = render(<MetricCard label="Recebido no período" value="R$ 12.400,00" />);
    expect(screen.getByText("R$ 12.400,00")).toBeTruthy();
    unmount();

    render(
      <MetricCard label="Recebido no período" value="R$ 12.400,00" hint={HINT} acao={ACAO} />,
    );
    expect(screen.getByText("R$ 12.400,00")).toBeTruthy();
  });
});

/**
 * O RESPIRO LATERAL MENOR NO CELULAR (AC-6.1.5, régua de 360px).
 *
 * ☠️ Nasceu da 1ª rodada do `evaluator`: a 360px — a largura de Android mais
 * comum — o botão devolvia o rótulo para 3 linhas, os mesmos números do defeito
 * que o gate de design já tinha consertado a 375px. A margem lá era de ~7px de
 * cartão e 360 fica do lado errado dela.
 *
 * ⚠️ Estes casos NÃO medem pixel: jsdom não faz layout. Eles guardam a REGRA que
 * a medição escolheu — a mesma divisão de trabalho do resto deste arquivo.
 * Medido: 2 linhas de **344px** para cima; **320px continua com 3, declarado**.
 */
describe("o respiro lateral cai no celular quando há ação (AC-6.1.5)", () => {
  function cartao(container: HTMLElement): HTMLElement {
    return container.firstElementChild as HTMLElement;
  }

  it("@spec:AC-6.1.5 ☠️ com ação: 16px no celular, 24px do `sm` para cima", () => {
    const { container } = render(
      <MetricCard label="Recebido no período" value="R$ 12.400,00" acao={ACAO} />,
    );
    const classes = cartao(container).className;
    expect(classes).toContain("px-4");
    /* ⚠️ As DUAS metades: sem o `sm:px-6` o desktop encolheria junto, e nenhuma
       medição pediu isso. */
    expect(classes).toContain("sm:px-6");
  });

  it("@spec:AC-6.1.5 sem ação, o cartão NÃO encolhe — as outras telas não foram tocadas", () => {
    /*
     * `MetricCard` aparece na ficha do paciente e nos outros quatro cartões do
     * financeiro, nenhum deles com botão. Encolher todos seria mudar a densidade
     * do app inteiro para resolver um cartão.
     */
    const { container } = render(<MetricCard label="Recebido no período" value="7" />);
    expect(cartao(container).className).not.toContain("px-4");
  });
});

/**
 * O CARTÃO TEM NOME (N2 — achado da 2ª rodada do `evaluator`).
 *
 * ☠️ Ele apagou o `{label}` do cabeçalho e a suíte inteira ficou VERDE (871
 * passed, `tsc` limpo). Todo `MetricCard` do app passaria a renderizar **sem
 * título**: os oito KPIs do painel e os cinco do financeiro viram números
 * anônimos, e o cartão fica **sem nome acessível**.
 *
 * A causa é a mesma forma de sempre: os sete casos acima passam
 * `label="Recebido no período"` e **nenhum assere o texto**. Eles olham onde o
 * hint está, quantos filhos o cabeçalho tem e se o ícone é `aria-hidden` — e
 * todas as três continuam verdadeiras com o rótulo vazio.
 */
describe("o rótulo aparece — o cartão não vira número anônimo (N2)", () => {
  it("@spec:AC-6.1.5 o rótulo está NO CABEÇALHO, nos quatro arranjos", () => {
    for (const [nome, props] of [
      ["nu", {}],
      ["com hint", { hint: HINT }],
      ["com ícone", { icon: ICONE }],
      ["com ação e hint", { acao: ACAO, hint: HINT }],
    ] as const) {
      const { container, unmount } = render(
        <MetricCard label="Recebido no período" value="R$ 12.400,00" {...props} />,
      );
      /* ☠️ `within(cabecalho)` e não `screen`: o rótulo precisa estar na
         FILEIRA do cabeçalho, não em qualquer lugar do cartão. */
      expect(
        within(cabecalho(container)).getByText("Recebido no período"),
        `arranjo: ${nome}`,
      ).toBeTruthy();
      unmount();
    }
  });
});
