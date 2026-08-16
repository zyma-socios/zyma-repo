import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * O EDITOR DE FAIXAS E O DIÁLOGO DE CUSTO (Sprint 12).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE ARQUIVO NASCE JUNTO COM A TELA
 *
 * O sprint 9 entregou uma feature inteira sem chamador e ninguém notou, porque
 * a suíte cobria as duas pontas e não o fio. A lição ficou: tela sem trava é
 * feature ausente que parece pronta.
 *
 * O que se prova aqui não é aparência. É que o editor torna a tabela quebrada
 * IMPROVÁVEL — buraco entre faixas e faixa sobreposta são as duas falhas
 * silenciosas ao salvar e caras no fechamento do mês.
 *
 * ⚠️ "IMPROVÁVEL", E NÃO "IMPOSSÍVEL" — a primeira versão deste docblock dizia
 * a segunda palavra, e ela é FALSA (B225). Digitando os começos 1, 500 e 200 a
 * faixa do meio termina antes de começar, e quem recusa é o `FaixasSchema`, não
 * a tela. Três docblocks afirmavam a garantia forte; um deles concluía que o
 * contrato "nunca precisa recusar por esses dois motivos" — o que faria quem
 * fosse simplificar o schema um dia apagar um ramo VIVO.
 */

const enviados: unknown[] = [];

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/lib/actions/costs", () => ({
  salvarCustoAction: async (input: unknown) => {
    enviados.push(input);
    return { ok: true, data: { ruleId: "r1" } };
  },
}));

type LinhaDeFaixa = { id: string; minQty: string; preco: string };

const { EditorDeFaixas, novaLinhaDeFaixa } = await import(
  "@/app/(admin)/financeiro/custos/_components/editor-de-faixas"
);
const { CustoDialog } = await import(
  "@/app/(admin)/financeiro/custos/_components/custo-dialog"
);

afterEach(() => {
  cleanup();
  enviados.length = 0;
});

/* ═══════════════════════════════════════════════════════════════════════════
 * O EDITOR — o "até" derivado é o que fecha as duas falhas
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("o editor de faixas", () => {
  /**
   * ⚠️ A GARANTIA CENTRAL DO COMPONENTE.
   *
   * Quem digita os DOIS lados de cada faixa produz "até 100" seguido de "de
   * 200" (buraco: volume 150 sem preço) ou "até 100" seguido de "de 50"
   * (sobreposição: dois preços para o mesmo volume, e a conta passa a depender
   * da ordem de leitura do banco). Aqui só se digita onde a faixa COMEÇA.
   */
  it("não oferece campo de 'até' — ele é derivado da faixa seguinte", () => {
    render(
      <EditorDeFaixas
        linhas={[
          novaLinhaDeFaixa({ minQty: "1", preco: "1,50" }),
          novaLinhaDeFaixa({ minQty: "101", preco: "1,20" }),
        ]}
        onChange={() => {}}
        porFaixa
        unidade="por documento assinado"
      />,
    );

    /*
     * ⚠️ UM campo, e não dois: a primeira faixa deixou de ser `<input>` (B315).
     * Ela sempre começa em 1 por construção do formulário, então o campo nascia
     * e morria `disabled` — com asterisco de obrigatório, instruindo a preencher
     * o que ninguém pode preencher. Virou texto.
     */
    expect(screen.getAllByLabelText(/^a partir de/i)).toHaveLength(1);
    expect(screen.queryByLabelText(/até/i)).toBeNull();
    /* E o intervalo de cada faixa é TEXTO, fechado dos dois lados (B265). */
    expect(screen.getByText("de 1 a 100")).toBeDefined();
    expect(screen.getByText(/de 101 daí para cima/i)).toBeDefined();
  });

  /**
   * ☠️ COMENTÁRIO DE JSX FORA DE CHAVES VIRA TEXTO NA TELA — e passou por 82
   * testes sem acender nada.
   *
   * Um bloco `/* … *\/` escrito direto entre irmãos de JSX não é comentário: é
   * conteúdo de texto. A tela do B312 ficou, por um commit, com o parágrafo
   * inteiro do docblock impresso ao lado do botão de apagar. Nenhum teste olhava
   * o texto CRU do componente — todos consultavam por papel e por rótulo, que
   * continuam certos com o lixo no meio.
   *
   * ⚠️ Esta trava é da CLASSE, não do caso: ela roda sobre o editor inteiro em
   * suas duas formas, e qualquer comentário que vazar de novo cai aqui.
   */
  it("⚠️ nenhum comentário de código vaza para o texto da tela", () => {
    for (const porFaixa of [true, false]) {
      const { container, unmount } = render(
        <EditorDeFaixas
          linhas={[
            novaLinhaDeFaixa({ minQty: "1", preco: "1,50" }),
            novaLinhaDeFaixa({ minQty: "101", preco: "1,20" }),
          ]}
          onChange={() => {}}
          porFaixa={porFaixa}
          unidade="por documento assinado"
        />,
      );

      const texto = container.textContent ?? "";
      expect(texto, `porFaixa=${porFaixa}`).not.toMatch(/\/\*|\*\//);
      expect(texto, `porFaixa=${porFaixa}`).not.toMatch(/\bB\d{2,3}\b/);
      expect(texto, `porFaixa=${porFaixa}`).not.toMatch(/WCAG|className|aria-/);
      unmount();
    }
  });

  /**
   * ☠️ B263 — VERMELHO NÃO É MENSAGEM.
   *
   * A linha fora de ordem pintava o texto de apoio de `text-danger` e só. Cor
   * como único portador de informação é a 1.4.1; e o campo continuava anunciado
   * como válido para quem usa leitor de tela, que é a 3.3.1.
   */
  it("a faixa fora de ordem marca o CAMPO como inválido, não só a cor do texto", () => {
    render(
      <EditorDeFaixas
        linhas={[
          novaLinhaDeFaixa({ minQty: "1", preco: "1,50" }),
          novaLinhaDeFaixa({ minQty: "500", preco: "1,20" }),
          novaLinhaDeFaixa({ minQty: "200", preco: "1,10" }),
        ]}
        onChange={() => {}}
        porFaixa
        unidade="por documento assinado"
      />,
    );

    /* A 1ª faixa não é campo (B315), então o índice 0 é a faixa 2. */
    const campos = screen.getAllByLabelText(/^a partir de/i);
    /* A de 500 é a que quebra: a seguinte começa em 200. */
    expect(campos[0]!.getAttribute("aria-invalid")).toBe("true");
    /* A de 200 é a última — não há seguinte, logo não há como estar fora de ordem. */
    expect(campos[1]!.getAttribute("aria-invalid")).toBeNull();
    /* E o texto que a descreve EXPLICA, em vez de exibir um "até" plausível. */
    expect(screen.getByText(/termina antes de começar/i)).toBeDefined();
    expect(screen.queryByText("até 199")).toBeNull();
  });

  /**
   * ☠️ B315 — A PRIMEIRA FAIXA NÃO É CAMPO, e a versão anterior deste teste
   * travava o contrário: ela afirmava `disabled === true` como se a garantia
   * fosse o campo existir apagado.
   *
   * O `disabled` nunca teve relação com o envio — a primeira faixa SEMPRE
   * começa em 1, por construção do formulário —, então o campo nascia e morria
   * inerte, com `required` e o `*` do `<Label>`: a tela instruía a preencher o
   * que ninguém pode preencher. E `disabled:opacity-40` levava a borda a 1,56:1
   * e o "1" a 2,48:1, que a 1.4.3 ISENTA — a isenção estava guardando o dado
   * que responde "a partir de quanto vale este preço?".
   */
  it("a primeira faixa é TEXTO, não um campo apagado", () => {
    const { container } = render(
      <EditorDeFaixas
        linhas={[
          novaLinhaDeFaixa({ minQty: "1", preco: "0,33" }),
          novaLinhaDeFaixa({ minQty: "500", preco: "0,22" }),
        ]}
        onChange={() => {}}
        porFaixa
        unidade="por documento assinado"
      />,
    );

    /* O "1" está na tela como dado legível, e o intervalo dele junto. */
    expect(screen.getByText("de 1 a 499")).toBeDefined();
    /* ⚠️ E não sobrou campo apagado nenhum — nem com asterisco de obrigatório. */
    expect(container.querySelectorAll("input:disabled")).toHaveLength(0);
    expect(screen.getAllByLabelText(/^a partir de/i)).toHaveLength(1);
  });

  /**
   * Preço único é uma faixa só — não existem dois componentes nem dois
   * caminhos. Com `porFaixa` desligado sobra o campo de preço, que é
   * exatamente o formulário simples que o custo da IA precisa.
   */
  it("sem faixa, some a coluna de volume e sobra o preço", () => {
    render(
      <EditorDeFaixas
        linhas={[novaLinhaDeFaixa({ minQty: "1", preco: "0,85" })]}
        onChange={() => {}}
        porFaixa={false}
        unidade="por consulta"
      />,
    );

    expect(screen.queryByLabelText(/^a partir de/i)).toBeNull();
    expect(screen.getByLabelText(/^preço/i)).toBeDefined();
    // A unidade não se perdeu: ela foi para a linha de apoio, onde qualifica
    // um número concreto em vez de engordar o rótulo (B269).
    expect(screen.getByText(/por consulta/i)).toBeDefined();
    expect(screen.queryByRole("button", { name: /acrescentar faixa/i })).toBeNull();
  });

  it("a prévia lê o preço de volta, com a unidade junto", () => {
    render(
      <EditorDeFaixas
        linhas={[novaLinhaDeFaixa({ minQty: "1", preco: "0,33" })]}
        onChange={() => {}}
        porFaixa
        unidade="por documento assinado"
      />,
    );

    expect(screen.getByText(/R\$\s*0,33 por documento assinado/i)).toBeDefined();
  });

  /**
   * A faixa nova começa DEPOIS da última — é o único lugar onde ela pode
   * começar sem produzir buraco nem sobreposição.
   */
  it("acrescentar faixa sugere o ponto que não quebra a reta", async () => {
    const user = userEvent.setup();
    const mudancas: unknown[] = [];
    render(
      <EditorDeFaixas
        linhas={[novaLinhaDeFaixa({ minQty: "1", preco: "1,50" })]}
        onChange={(l) => mudancas.push(l)}
        porFaixa
        unidade="por documento assinado"
      />,
    );

    await user.click(screen.getByRole("button", { name: /acrescentar faixa/i }));

    /*
      ⚠️ O `id` da linha é OPACO e sai da comparação (B264): ele existe para o
      React saber qual nó é qual, não para o teste afirmar um valor. Comparar o
      id acoplaria a suíte a um contador de módulo que muda com a ordem dos
      testes — flake garantido.
    */
    expect((mudancas[0] as LinhaDeFaixa[]).map((l) => ({ minQty: l.minQty, preco: l.preco }))).toEqual([
      { minQty: "1", preco: "1,50" },
      { minQty: "2", preco: "" },
    ]);
  });

  /**
   * Apagar a primeira faixa deixaria a tabela começando em 500 — e todo volume
   * abaixo disso sem preço. Em vez de recusar (o que exigiria explicar uma
   * regra), a que sobra no topo passa a começar em 1.
   */
  it("remover a primeira faixa faz a seguinte começar em 1", async () => {
    const user = userEvent.setup();
    const mudancas: unknown[] = [];
    render(
      <EditorDeFaixas
        linhas={[
          novaLinhaDeFaixa({ minQty: "1", preco: "1,50" }),
          novaLinhaDeFaixa({ minQty: "101", preco: "1,20" }),
        ]}
        onChange={(l) => mudancas.push(l)}
        porFaixa
        unidade="por documento assinado"
      />,
    );

    /*
     * ⚠️ ÂNCORA NO FIM DA STRING. "remover a faixa que começa em 1" também casa
     * com a que começa em 101 — o segundo botão. Regex sem `$` num nome que
     * termina em número é armadilha garantida.
     */
    await user.click(screen.getByRole("button", { name: /começa em 1$/i }));

    // O `id` sai da comparação — ver a nota acima.
    expect((mudancas[0] as LinhaDeFaixa[]).map((l) => ({ minQty: l.minQty, preco: l.preco }))).toEqual([
      { minQty: "1", preco: "1,20" },
    ]);
  });

  /**
   * ⚠️ O FOCO NÃO PODE CAIR NO `<body>` (B260).
   *
   * Removendo a penúltima faixa, TODOS os botões de remover somem — sobra uma
   * linha só, que não é removível. O foco estava no botão que acabou de
   * desaparecer, e sem destino ele cai no `<body>`: quem navega por teclado
   * volta ao começo do diálogo sem entender o que aconteceu.
   *
   * "Acrescentar faixa" é o destino certo: continua existindo, fica logo
   * abaixo, e é a ação inversa da que acabou de acontecer.
   */
  it("removendo a penúltima faixa, o foco vai para 'Acrescentar faixa'", async () => {
    const user = userEvent.setup();
    function Controlado() {
      const [l, setL] = useState([
        novaLinhaDeFaixa({ minQty: "1", preco: "1,50" }),
        novaLinhaDeFaixa({ minQty: "101", preco: "1,20" }),
      ]);
      return (
        <EditorDeFaixas linhas={l} onChange={setL} porFaixa unidade="por documento assinado" />
      );
    }
    render(<Controlado />);

    await user.click(screen.getByRole("button", { name: /começa em 101$/i }));

    await vi.waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: /acrescentar faixa/i }),
      );
    });
  });

  /**
   * A contraprova do "termina antes de começar": digitar fora de ordem produz
   * a tabela quebrada, e a tela precisa dizer NA HORA — o `Math.max` da versão
   * anterior exibia um "até" plausível e adiava a descoberta para o
   * salvamento (B225).
   */
  it("faixa fora de ordem fica marcada na hora, em vez de parecer certa", () => {
    render(
      <EditorDeFaixas
        linhas={[
          novaLinhaDeFaixa({ minQty: "1", preco: "1,50" }),
          novaLinhaDeFaixa({ minQty: "500", preco: "1,20" }),
          novaLinhaDeFaixa({ minQty: "200", preco: "0,90" }),
        ]}
        onChange={() => {}}
        porFaixa
        unidade="por documento assinado"
      />,
    );

    expect(screen.getByText(/termina antes de começar/i)).toBeDefined();
    // E nenhum "até" plausível é inventado para a faixa quebrada.
    expect(screen.queryByText("até 199")).toBeNull();
  });

  it("com uma faixa só não há o que remover", () => {
    render(
      <EditorDeFaixas
        linhas={[novaLinhaDeFaixa({ minQty: "1", preco: "0,33" })]}
        onChange={() => {}}
        porFaixa
        unidade="por documento assinado"
      />,
    );

    expect(screen.queryByRole("button", { name: /remover a faixa/i })).toBeNull();
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * O DIÁLOGO — a palavra que ensina o modelo, e o que vai para a action
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("o diálogo de custo", () => {
  async function abrir() {
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /definir/i }));
    return user;
  }

  /**
   * ⚠️ "EDITAR" SERIA MENTIRA, e a mentira é cara: quem lê "editar" espera que
   * o número mude em todo lugar, inclusive nos meses já fechados. É exatamente
   * o que NÃO acontece, e descobrir depois de decidir um repasse com o
   * relatório antigo custa confiança.
   */
  /**
   * ⚠️ O NOME E O CORPO MUDARAM JUNTOS (regra do B124). A frase antiga —
   * "não altera o que já passou" — mentia a três linhas do alerta que lista os
   * meses fechados que mudam, e o teste a consagrava (B298).
   */
  it("ensina o modelo ANTES de salvar: nada muda em silêncio", async () => {
    render(<CustoDialog chave="IA_POR_CONSULTA" faixasAtuais={[]} />);
    await abrir();

    /*
      O texto é partido por um `<strong>`, então o matcher olha o BLOCO inteiro
      em vez de um nó de texto — `getByText` com regex casa nó a nó, e frase
      com ênfase no meio nunca é um nó só.
    */
    const descricao = await screen.findByText(
      (_, el) =>
        el?.tagName === "P" && (el.textContent ?? "").includes("nada muda em silêncio"),
    );
    expect(descricao).toBeDefined();
    // A ênfase no "a partir" é o que carrega o modelo: vale DAQUI em diante.
    expect(descricao.querySelector("strong")?.textContent).toBe("a partir");
    // E o rótulo do campo diz a mesma coisa em outra forma.
    expect(screen.getByLabelText(/vale a partir de/i)).toBeDefined();
  });

  /**
   * Abrir em branco faria a pessoa redigitar a tabela inteira para mudar um
   * preço — e redigitar é onde o erro de digitação nasce.
   */
  it("nasce no que JÁ VALE, em vez de em branco", async () => {
    render(
      <CustoDialog
        chave="ASSINATURA_DIGITAL"
        faixasAtuais={[
          { minQty: 1, unitCents: 33 },
          { minQty: 1001, unitCents: 22 },
        ]}
      />,
    );
    await abrir();

    const precos = (await screen.findAllByLabelText(/^preço/i)) as HTMLInputElement[];
    expect(precos.map((p) => p.value)).toEqual(["0,33", "0,22"]);
  });

  /**
   * ⚠️ O TESTE QUE PROVA QUE O FIO EXISTE. O sprint 9 mostrou que cobrir as
   * duas pontas não prova o meio: aqui o clique precisa chegar à action, com o
   * `maxQty` DERIVADO da faixa seguinte e a última aberta.
   */
  it("o que vai para a action tem o 'até' derivado e a última faixa aberta", async () => {
    const user = userEvent.setup();
    render(<CustoDialog chave="ASSINATURA_DIGITAL" faixasAtuais={[]} />);
    await abrir();

    await user.type(await screen.findByLabelText(/^preço/i), "0,33");
    await user.click(screen.getByRole("button", { name: /acrescentar faixa/i }));

    /*
     * ⚠️ `/^a partir de/i`, ANCORADO NOS DOIS LADOS. O diálogo tem um campo
     * "Vale a partir de" (o mês da vigência), e ele casaria com um regex
     * frouxo — a primeira versão deste teste digitava no mês achando que
     * digitava na faixa, e o `minQty` chegava na action com o valor sugerido.
     * O teste ficava vermelho apontando para o código, que estava certo.
     */
    const campos = screen.getAllByLabelText(/^a partir de/i) as HTMLInputElement[];
    /* Índice 0 é a faixa 2: a primeira não é campo desde o B315. */
    await user.clear(campos[0]!);
    await user.type(campos[0]!, "1001");
    const precos = screen.getAllByLabelText(/^preço/i) as HTMLInputElement[];
    await user.type(precos[1]!, "0,22");

    await user.click(screen.getByRole("button", { name: /^salvar$/i }));

    await vi.waitFor(() => expect(enviados.length).toBe(1));
    expect(enviados[0]).toMatchObject({
      key: "ASSINATURA_DIGITAL",
      faixas: [
        { minQty: 1, maxQty: 1000, unitCents: 33 },
        { minQty: 1001, maxQty: null, unitCents: 22 },
      ],
    });
  });

  it("recusa salvar com preço em branco, e diz o que falta", async () => {
    const user = userEvent.setup();
    render(<CustoDialog chave="IA_POR_CONSULTA" faixasAtuais={[]} />);
    await abrir();

    await user.click(await screen.findByRole("button", { name: /^salvar$/i }));

    expect(await screen.findByText(/informe o preço de todas as faixas/i)).toBeDefined();
    expect(enviados).toHaveLength(0);
  });

  it("oferece CANCELAR no rodapé — o X do diálogo rola para fora em telas longas", async () => {
    render(<CustoDialog chave="IA_POR_CONSULTA" faixasAtuais={[]} />);
    await abrir();

    expect(await screen.findByRole("button", { name: /cancelar/i })).toBeDefined();
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * OS DOIS AVISOS DA D70 — a metade VISÍVEL da decisão
 *
 * ⚠️ ESTA SEÇÃO NÃO EXISTIA, E É A OBRIGAÇÃO CENTRAL DA D70.
 *
 * A decisão do dono diz, literalmente, que "a tela é obrigada a CALCULAR e
 * MOSTRAR quais meses mudam de valor" antes de salvar — é isso que separa
 * "preencher vazio" (livre) de "substituir o que já valia" (exige dizer o
 * quê). Havia trava para a aritmética em `packages/contracts` e nenhuma para
 * a tela.
 *
 * O gate `testar-sistema:features` mediu o buraco por mutação: trocar a
 * classificação da tela de `tinhaRegra` de volta para `antesCents !== null`
 * — o defeito exato do B296 — **sobrevivia às 917 travas do admin**, porque
 * as duas pontas estavam cobertas e o fio não.
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("os avisos da D70 na tela", () => {
  /** `mesCorrente()` é a data real: hoje é 2026-08, e os meses abaixo assumem isso. */
  /* O formulário nasce nas faixas VIGENTES, que não carregam `maxQty` — ele é
     derivado da faixa seguinte. O histórico carrega, porque já foi gravado. */
  const faixaUnica = (unitCents: number) => [{ minQty: 1, unitCents }];
  const faixaUnicaGravada = (unitCents: number) => [{ minQty: 1, maxQty: null, unitCents }];

  /**
   * ⚠️ `fireEvent.change` COM O VALOR INTEIRO, e não `clear` + `type`.
   *
   * Não é conveniência: é fidelidade. Um `<input type="month">` de verdade não
   * emite "2", "20", "202"… enquanto a pessoa digita — ele emite o mês
   * COMPLETO, ou string vazia. Digitar caractere a caractere simularia um
   * campo que não existe.
   *
   * ⚠️ E o caminho do `clear` derruba o diálogo hoje — `nomeDoMes("")` lança
   * `RangeError: Invalid time value`. Está registrado como **B302** pelo gate
   * `testar-sistema:features`; não é contornado aqui, é evitado por ser
   * simulação errada. A trava do B302 mora no relatório do gate até o conserto.
   */
  async function abrirEEscolher(mes: string) {
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /definir|corrigir/i }));
    const campo = await screen.findByLabelText(/vale a partir de/i);
    fireEvent.change(campo, { target: { value: mes } });
    return user;
  }

  /** O bloco do alerta, inteiro — a frase é partida por `<strong>`. */
  const blocoQueDiz = (trecho: string) =>
    screen.queryByText(
      (_, el) =>
        el?.tagName === "DIV" &&
        (el.textContent ?? "").includes(trecho) &&
        !Array.from(el.children).some((c) => (c.textContent ?? "").includes(trecho)),
    );

  it("mês SEM regra anterior: texto tranquilo, e nenhum alerta de mudança", async () => {
    render(<CustoDialog chave="IA_POR_CONSULTA" faixasAtuais={[]} regras={[]} />);
    await abrirEEscolher("2026-06");

    expect(await screen.findByText(/sem regra passam a ter uma/i)).toBeDefined();
    expect(screen.queryByText(/mudam de valor/i)).toBeNull();
  });

  it("mês COM regra anterior de faixa única: alerta com o preço que o mês tinha", async () => {
    render(
      <CustoDialog
        chave="IA_POR_CONSULTA"
        faixasAtuais={faixaUnica(33)}
        regras={[
          { id: "r_1", validFrom: "2026-01", corrigeId: null, faixas: faixaUnicaGravada(33) },
        ]}
      />,
    );
    await abrirEEscolher("2026-05");

    const alerta = await screen.findByText(/mudam de valor/i);
    expect(alerta).toBeDefined();
    // O parêntese existe porque HÁ um preço unitário a citar.
    expect(blocoQueDiz("era R$")).not.toBeNull();
    // E o texto tranquilo NÃO aparece: nenhum destes meses estava vazio.
    expect(screen.queryByText(/sem regra passam a ter uma/i)).toBeNull();
  });

  /**
   * ⚠️ A TRAVA QUE O GATE PEDIU (B296).
   *
   * Regra anterior MULTIFAIXA não tem "o preço do mês" — ele dependeu do
   * volume. Duas coisas precisam valer ao mesmo tempo, e é a combinação que o
   * defeito quebrava:
   *
   *   a) o mês continua sendo anunciado como mês que MUDA (`tinhaRegra`), e
   *   b) nenhum preço unitário é prometido entre parênteses (`antesCents`).
   *
   * Classificar por `antesCents` fazia (b) custar (a): o mês ia para o texto
   * que diz "nenhum relatório muda de valor" sendo um mês que muda. Trocar
   * mentira de centavo por mentira de consequência é o pior negócio possível
   * numa tela que decide rateio.
   */
  /* ═════════════════════════════════════════════════════════════════════════
   * ENTRADA PARCIAL NO CAMPO DE MÊS (B302)
   *
   * Dois caminhos reais levam lixo ao `validFrom` durante a renderização: em
   * Chrome o campo pode ser ESVAZIADO, e em Firefox/Safari iOS ele degrada para
   * texto livre (B278b). Antes do conserto, `""` lançava `RangeError` e
   * derrubava o diálogo com o formulário preenchido dentro; `"2026-"` produzia
   * "Dezembro de 2025" e a tela anunciava que aquele mês mudava de valor.
   *
   * O segundo é o pior dos dois: não quebra, MENTE — e mente exatamente no
   * bloco que existe para provar que ninguém foi pego de surpresa.
   * ═════════════════════════════════════════════════════════════════════════ */

  it("esvaziar o campo de mês não derruba o diálogo, e não inventa aviso", async () => {
    render(
      <CustoDialog
        chave="IA_POR_CONSULTA"
        faixasAtuais={faixaUnica(33)}
        regras={[
          { id: "r_1", validFrom: "2026-01", corrigeId: null, faixas: faixaUnicaGravada(33) },
        ]}
      />,
    );
    await abrirEEscolher("");

    /* O diálogo continua de pé: o campo e o envio ainda estão lá. */
    expect(await screen.findByLabelText(/vale a partir de/i)).toBeDefined();
    expect(screen.getByRole("button", { name: /^salvar$/i })).toBeDefined();
    /* E nenhum dos dois avisos é emitido sobre um mês que não existe. */
    expect(screen.queryByText(/mudam de valor/i)).toBeNull();
    expect(screen.queryByText(/sem regra passam a ter uma/i)).toBeNull();
  });

  /**
   * ⚠️ O CASO QUE MENTE EM SILÊNCIO. `"2026-"` parseia como mês 0, que o
   * `Date.UTC` remapeia para dezembro do ano anterior. Sem o conserto, a tela
   * afirmava que **dezembro de 2025** mudava de valor.
   */
  it("mês pela metade não vira o mês anterior, nem emite aviso", async () => {
    render(
      <CustoDialog
        chave="IA_POR_CONSULTA"
        faixasAtuais={faixaUnica(33)}
        regras={[
          { id: "r_1", validFrom: "2025-01", corrigeId: null, faixas: faixaUnicaGravada(33) },
        ]}
      />,
    );
    await abrirEEscolher("2026-");

    expect(screen.queryByText(/dezembro de 2025/i)).toBeNull();
    expect(screen.queryByText(/mudam de valor/i)).toBeNull();
  });

  it("mês COM regra anterior MULTIFAIXA: anuncia a mudança, sem prometer preço", async () => {
    render(
      <CustoDialog
        chave="ASSINATURA_DIGITAL"
        faixasAtuais={[{ minQty: 1, unitCents: 110 }]}
        regras={[
          {
            id: "r_1",
            validFrom: "2026-01",
            corrigeId: null,
            faixas: [
              { minQty: 1, maxQty: 100, unitCents: 33 },
              { minQty: 101, maxQty: null, unitCents: 22 },
            ],
          },
        ]}
      />,
    );
    await abrirEEscolher("2026-05");

    // (a) o mês MUDA, e a tela diz isso
    expect(await screen.findByText(/mudam de valor/i)).toBeDefined();
    expect(screen.queryByText(/sem regra passam a ter uma/i)).toBeNull();

    // (b) e não promete um preço unitário que não existe
    expect(blocoQueDiz("era R$")).toBeNull();
    expect(screen.queryByText(/0,33/)).toBeNull();
  });
});
