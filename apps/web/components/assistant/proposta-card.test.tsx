import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  confirmar: vi.fn(),
  rejeitar: vi.fn(),
}));

vi.mock("@/lib/actions/assistant", () => ({
  confirmAssistantProposal: h.confirmar,
  rejectAssistantProposal: h.rejeitar,
}));

const { CartaoDeProposta } = await import("./proposta-card");

/**
 * O CARTÃO DE PROPOSTA (Sprint 5, feature 5.3 — D104).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ESTE É O ÚLTIMO LUGAR ONDE UM ERRO AINDA É BARATO
 *
 * Depois do clique, o mundo mudou: a consulta está na agenda, o recebimento no
 * caixa. O cartão é a última tela em que a pessoa pode ver que a assistente
 * entendeu errado — e por isso ele tem de dizer o que VAI acontecer, com nome de
 * gente, e nunca confirmar por acidente.
 *
 * ⚠️ `fireEvent` e não `user-event`: o `apps/web` não tem a segunda como
 * dependência, e acrescentar biblioteca no meio de um sprint de risco alto é
 * decisão que não é minha. O mesmo caminho do `assistant-fab.test.tsx`.
 *
 * ⚠️ O RELÓGIO ENTRA POR PARÂMETRO em todos os casos. Um cartão que lesse
 * `Date.now()` por dentro faria o teste da contagem regressiva concordar com o
 * código: as duas pontas leriam o mesmo relógio e a asserção passaria por
 * construção — a lição das três reincidências (B388, B351, B402).
 */

const AGORA = new Date("2026-08-23T14:00:00.000Z");

const PROPOSTA = {
  propostaId: "prop-1",
  tool: "agendar_consulta",
  resumo: "Agendar consulta de Maria com Joana em 27/08/2026 14:00.",
  expiraEmISO: "2026-08-23T14:10:00.000Z",
  aviso: null,
};

afterEach(cleanup);
beforeEach(() => {
  h.confirmar.mockReset();
  h.rejeitar.mockReset();
  h.confirmar.mockResolvedValue({ ok: true, href: "/agenda", resumo: PROPOSTA.resumo });
  h.rejeitar.mockResolvedValue({ ok: true });
});

describe("o cartão pendente", () => {
  it("mostra o que vai acontecer, com NOME e não com id @spec:AC-5.3.3", () => {
    render(<CartaoDeProposta proposta={PROPOSTA} agora={AGORA} />);
    expect(screen.getByTestId("cartao-proposta")).toHaveTextContent("Maria");
    expect(screen.getByTestId("cartao-proposta")).not.toHaveTextContent("prop-1");
  });

  it("☠️ RECEBE O FOCO ao aparecer, e é anunciado @spec:AC-5.3.1", () => {
    /*
     * ☠️ Proposta que aparece sem avisar é proposta que se confirma sem ler. O
     * cartão nasce no fim do turno, dentro da região `aria-live` da conversa —
     * a inserção é UMA e vale um anúncio (o desenho da B406) —, e o foco vai
     * para ele para quem navega por teclado não ter de caçá-lo.
     *
     * ⚠️ `role="group"` e NÃO `role="dialog"`: a lição da B405 é que quem
     * anuncia um papel assume o contrato dele, e este cartão não é modal, não
     * prende foco e não fecha com Escape. Prometer `dialog` seria mentir de
     * novo, com o mesmo texto do bug anterior.
     */
    render(<CartaoDeProposta proposta={PROPOSTA} agora={AGORA} />);
    const cartao = screen.getByTestId("cartao-proposta");
    expect(cartao).toHaveFocus();
    expect(cartao).toHaveAttribute("role", "group");
    expect(cartao).toHaveAccessibleName();
  });

  it("☠️ Esc NÃO confirma @spec:AC-5.3.1", async () => {
    /*
     * Confirmação é clique explícito (D104). Um atalho que confirmasse é como
     * uma consulta nasce sem ninguém ter pedido — e o Escape é a tecla que a
     * pessoa aperta justamente quando quer SAIR.
     */
    render(<CartaoDeProposta proposta={PROPOSTA} agora={AGORA} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(h.confirmar).not.toHaveBeenCalled();
  });

  it("☠️ Enter no cartão também não confirma @spec:AC-5.3.1", async () => {
    /* A outra tecla de acidente. O foco está NO cartão ao aparecer: um
       `onKeyDown` que aceitasse Enter transformaria "li e apertei enter" em
       consulta agendada. */
    render(<CartaoDeProposta proposta={PROPOSTA} agora={AGORA} />);
    fireEvent.keyDown(screen.getByTestId("cartao-proposta"), { key: "Enter" });
    expect(h.confirmar).not.toHaveBeenCalled();
  });

  it("o clique confirma UMA vez e passa só o id @spec:AC-5.3.3", async () => {
    render(<CartaoDeProposta proposta={PROPOSTA} agora={AGORA} />);
    await act(async () => {
      fireEvent.click(screen.getByTestId("confirmar-proposta"));
    });

    await waitFor(() => expect(h.confirmar).toHaveBeenCalledTimes(1));
    expect(h.confirmar).toHaveBeenCalledWith("prop-1");
  });

  it("o aviso de dado de paciente aparece quando a proposta o carrega @spec:AC-5.2.6", () => {
    render(
      <CartaoDeProposta
        proposta={{ ...PROPOSTA, tool: "abrir_chamado_de_suporte", aviso: "Não escreva nome nem dado de paciente aqui." }}
        agora={AGORA}
      />,
    );
    expect(screen.getByTestId("cartao-proposta")).toHaveTextContent(
      /não escreva nome nem dado de paciente/i,
    );
  });
});

describe("a contagem regressiva e o vencimento", () => {
  it("mostra quanto falta, lido do prazo e não do relógio da máquina @spec:AC-5.3.2", () => {
    render(<CartaoDeProposta proposta={PROPOSTA} agora={AGORA} />);
    /* 14:00 → 14:10 são dez minutos. */
    expect(screen.getByTestId("contagem-regressiva")).toHaveTextContent("10:00");
  });

  it("☠️ VENCIDO: o botão SAI DO DOM, não fica `disabled` mentindo @spec:AC-5.3.2", () => {
    const depois = new Date("2026-08-23T14:10:00.000Z");
    render(<CartaoDeProposta proposta={PROPOSTA} agora={depois} />);

    /*
     * ☠️ `disabled` diria "ainda dá, só não agora" — e não dá mais: a
     * confirmação vencida é recusada no servidor de qualquer jeito. Botão
     * cinza é convite a clicar de novo e a achar que o produto travou.
     */
    expect(screen.queryByTestId("confirmar-proposta")).toBeNull();
    expect(screen.getByTestId("proposta-expirada")).toBeInTheDocument();
  });

  it("☠️ a contagem é VISUAL: o leitor de tela não a reanuncia a cada segundo @spec:AC-5.3.1", () => {
    /*
     * ☠️ ACHADO DO GATE `acessibilidade`, e é a armadilha da B406 uma camada
     * acima. O cartão vive dentro da região `aria-live="polite"` da conversa: um
     * texto que muda a cada segundo ali é anunciado A CADA SEGUNDO, por dez
     * minutos, por cima de tudo. Um relógio que grita não informa — impede.
     *
     * A informação não some: ela vira uma linha `sr-only` que NÃO muda, e por
     * isso é lida uma vez, junto com o cartão.
     */
    render(<CartaoDeProposta proposta={PROPOSTA} agora={AGORA} />);

    expect(screen.getByTestId("contagem-regressiva")).toHaveAttribute("aria-hidden", "true");
    const anunciado = screen.getByTestId("prazo-anunciado");
    expect(anunciado).not.toHaveAttribute("aria-hidden");
    expect(anunciado).toHaveTextContent(/10 minutos/);
  });

  it("a borda exata: prazo IGUAL a agora já venceu @spec:AC-5.3.2", () => {
    render(
      <CartaoDeProposta
        proposta={{ ...PROPOSTA, expiraEmISO: AGORA.toISOString() }}
        agora={AGORA}
      />,
    );
    expect(screen.queryByTestId("confirmar-proposta")).toBeNull();
  });
});

describe("os seis estados", () => {
  it("confirmado mostra o LINK para o resultado @spec:AC-5.3.3", async () => {
    render(<CartaoDeProposta proposta={PROPOSTA} agora={AGORA} />);
    await act(async () => {
      fireEvent.click(screen.getByTestId("confirmar-proposta"));
    });

    const link = await screen.findByTestId("proposta-resultado");
    expect(link).toHaveAttribute("href", "/agenda");
    /* E o botão de confirmar não volta: a decisão já foi tomada. */
    expect(screen.queryByTestId("confirmar-proposta")).toBeNull();
  });

  it("☠️ o foco não cai no `<body>` quando o botão sai do DOM @spec:AC-5.3.1", async () => {
    /*
     * ☠️ A B36 EM COMPONENTE NOVO. O foco está no BOTÃO quando a pessoa clica, e
     * o botão sai do DOM no mesmo commit — é o desenho do AC-5.3.2. Sem devolver
     * o foco, quem navega por teclado volta ao topo do documento e quem usa
     * leitor perde o lugar no instante em que precisa ouvir o que aconteceu.
     */
    render(<CartaoDeProposta proposta={PROPOSTA} agora={AGORA} />);
    const botao = screen.getByTestId("confirmar-proposta");

    /*
     * ☠️ O `focus()` À MÃO É O CONSERTO DE UM DETECTOR CEGO — achado do
     * `evaluator` na 1ª rodada, e ele estava certo.
     *
     * A primeira versão deste caso clicava e afirmava que o foco não caía no
     * `<body>`. Ele passava — pelo motivo ERRADO: sob jsdom, `fireEvent.click`
     * **não move o foco para o botão** (o navegador move, no mousedown; o jsdom
     * não). Quem satisfazia a asserção era o foco de MONTAGEM, e o efeito de
     * restauração — o que este caso existe para provar — nunca era exercitado.
     * Apagar o efeito de restauração deixava os 18 casos VERDES.
     *
     * Colocar o foco no botão antes é reproduzir o que o navegador faz. Provado
     * por mutação: sem o efeito de restauração, este caso agora MORRE.
     *
     * ⚠️ É a terceira vez que o jsdom decide diferente do navegador nesta base
     * (ver "Não repetir": foco, visibilidade e `disabled`), e as três com o
     * mesmo desfecho — o verde concordando com o código bugado.
     */
    botao.focus();
    expect(botao, "a bancada não colocou o foco no botão").toHaveFocus();

    await act(async () => {
      fireEvent.click(botao);
    });

    await screen.findByTestId("proposta-resultado");
    expect(document.body).not.toHaveFocus();
    expect(screen.getByTestId("cartao-proposta")).toHaveFocus();
  });

  it("rejeitado é estado próprio, e não chama a confirmação @spec:AC-5.3.3", async () => {
    render(<CartaoDeProposta proposta={PROPOSTA} agora={AGORA} />);
    await act(async () => {
      fireEvent.click(screen.getByTestId("rejeitar-proposta"));
    });

    expect(await screen.findByTestId("proposta-rejeitada")).toBeInTheDocument();
    expect(h.confirmar).not.toHaveBeenCalled();
    expect(h.rejeitar).toHaveBeenCalledWith("prop-1");
  });

  it("☠️ erro da action vira o MOTIVO DELA, nunca um genérico @spec:AC-5.3.3", async () => {
    h.confirmar.mockResolvedValue({
      ok: false,
      status: 422,
      error: "Já existe uma consulta nesse horário para este profissional.",
    });

    render(<CartaoDeProposta proposta={PROPOSTA} agora={AGORA} />);
    await act(async () => {
      fireEvent.click(screen.getByTestId("confirmar-proposta"));
    });

    const erro = await screen.findByTestId("proposta-erro");
    expect(erro).toHaveTextContent("Já existe uma consulta nesse horário");
    /*
     * ⚠️ A pessoa precisa saber O QUE deu errado para resolver na tela ao lado.
     * "Não foi possível" a obriga a adivinhar — e é a D125 quebrada no pior
     * momento, que é quando algo já falhou.
     */
    expect(erro).not.toHaveTextContent(/não foi possível concluir/i);
  });

  it("confirmando: o botão SAI do DOM, e o segundo clique não acha o que clicar @spec:AC-5.3.3", async () => {
    let liberar: (v: unknown) => void = () => {};
    h.confirmar.mockReturnValue(new Promise((r) => (liberar = r)));

    render(<CartaoDeProposta proposta={PROPOSTA} agora={AGORA} />);
    const botao = screen.getByTestId("confirmar-proposta");
    fireEvent.click(botao);
    fireEvent.click(botao);

    /*
     * ☠️ O clique duplo é o caso real: a pessoa clica, nada muda na tela por um
     * segundo, ela clica de novo. O servidor devolve 409 na segunda (a tomada é
     * condicional no UPDATE), mas deixar a interface disparar duas vezes já
     * custa uma chamada e mostra um erro a quem não fez nada errado.
     *
     * ☠️ O QUE ESTE CASO MEDE, DITO COM PRECISÃO — e a precisão veio de uma
     * MUTAÇÃO QUE SOBREVIVEU. Apagar o `if (situacao !== "pendente") return;`
     * do componente NÃO deixa este caso vermelho: o que de fato impede a segunda
     * chamada é o botão SAIR DO DOM assim que a situação muda para
     * "confirmando". O `if` é cinto, e este arquivo não o mede — quem o mediria
     * precisaria invocar o handler duas vezes antes de o React pintar, e não há
     * como fazer isso por `fireEvent`.
     *
     * ⚠️ Fica escrito em vez de fingido. Um caso que anunciasse "o guard segura
     * o segundo clique" seria detector cego — a classe de achado que o
     * `evaluator` encontrou quatro vezes no sprint 4.
     */
    expect(h.confirmar).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("proposta-confirmando")).toBeInTheDocument();
    /* A prova do que realmente protege: não há mais botão para clicar. */
    expect(screen.queryByTestId("confirmar-proposta")).toBeNull();
    liberar({ ok: true, href: "/agenda", resumo: PROPOSTA.resumo });
  });
});

/**
 * AC-5.3.4 — a 375px, lido do FONTE.
 *
 * ⚠️ jsdom não faz layout: perguntar largura a ele devolve zero, e um teste que
 * medisse assim passaria com qualquer CSS. O que dá para provar aqui é a
 * RELAÇÃO declarada nas classes — o mesmo método do AC-4.3.6, que pegou a
 * geometria errada do painel.
 *
 * ⛔ E a conferência VISUAL a 375px continua sendo do dono, no APARELHO: o
 * `env(safe-area-inset-bottom)` vale ZERO no DevTools, e foi só no aparelho que
 * a 🔴 do gate de design do sprint 4 apareceu.
 */
describe("geometria do cartão a 375px (AC-5.3.4)", () => {
  const FONTE = readFileSync(join(__dirname, "proposta-card.tsx"), "utf8");
  const semComentarios = FONTE.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

  it("@spec:AC-5.3.4 os campos EMPILHAM por padrão; lado a lado só a partir de `sm:`", () => {
    expect(semComentarios).toMatch(/flex-col/);
    /* `flex-row` sem prefixo de breakpoint é o que quebra a 375px. */
    expect(semComentarios).not.toMatch(/(?<!sm:|md:|lg:)\bflex-row\b/);
  });

  it("@spec:AC-5.3.4 ☠️ o cartão NÃO cria rolagem própria", () => {
    /*
     * Um `overflow-y-auto` aqui dentro esconderia o botão primário num scroll
     * ANINHADO dentro do painel que já rola — e "alcançável sem rolagem dentro
     * do painel" é exatamente o que o critério pede.
     */
    expect(semComentarios).not.toMatch(/overflow-(y|x)?-?(auto|scroll)/);
  });

  it("@spec:AC-5.3.4 os alvos de toque têm 44px", () => {
    /* WCAG 2.5.8 e a régua da casa: `min-h-11` = 44px. */
    const alvos = semComentarios.match(/min-h-11/g) ?? [];
    expect(alvos.length, "confirmar e rejeitar precisam de 44px").toBeGreaterThanOrEqual(2);
  });
});
