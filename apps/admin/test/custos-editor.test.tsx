import { cleanup, render, screen } from "@testing-library/react";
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
 * O que se prova aqui não é aparência. É que o editor TORNA IMPOSSÍVEL produzir
 * a tabela quebrada — buraco entre faixas e faixa sobreposta são as duas falhas
 * silenciosas ao salvar e caras no fechamento do mês.
 */

const enviados: unknown[] = [];

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/lib/actions/costs", () => ({
  salvarCustoAction: async (input: unknown) => {
    enviados.push(input);
    return { ok: true, data: { ruleId: "r1" } };
  },
}));

const { EditorDeFaixas } = await import(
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
          { minQty: "1", preco: "1,50" },
          { minQty: "101", preco: "1,20" },
        ]}
        onChange={() => {}}
        porFaixa
        unidade="por documento assinado"
      />,
    );

    // Existem dois "a partir de" e nenhum campo de máximo.
    expect(screen.getAllByLabelText(/^a partir de/i)).toHaveLength(2);
    expect(screen.queryByLabelText(/até/i)).toBeNull();
    // O "até" da primeira aparece como TEXTO, calculado.
    expect(screen.getByText("até 100")).toBeDefined();
    expect(screen.getByText(/daí para cima/i)).toBeDefined();
  });

  it("a primeira faixa não é editável — ela começa em 1 por construção", () => {
    render(
      <EditorDeFaixas
        linhas={[{ minQty: "1", preco: "0,33" }]}
        onChange={() => {}}
        porFaixa
        unidade="por documento assinado"
      />,
    );

    expect((screen.getByLabelText(/^a partir de/i) as HTMLInputElement).disabled).toBe(true);
  });

  /**
   * Preço único é uma faixa só — não existem dois componentes nem dois
   * caminhos. Com `porFaixa` desligado sobra o campo de preço, que é
   * exatamente o formulário simples que o custo da IA precisa.
   */
  it("sem faixa, some a coluna de volume e sobra o preço", () => {
    render(
      <EditorDeFaixas
        linhas={[{ minQty: "1", preco: "0,85" }]}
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
        linhas={[{ minQty: "1", preco: "0,33" }]}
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
        linhas={[{ minQty: "1", preco: "1,50" }]}
        onChange={(l) => mudancas.push(l)}
        porFaixa
        unidade="por documento assinado"
      />,
    );

    await user.click(screen.getByRole("button", { name: /acrescentar faixa/i }));

    expect(mudancas[0]).toEqual([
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
          { minQty: "1", preco: "1,50" },
          { minQty: "101", preco: "1,20" },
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

    expect(mudancas[0]).toEqual([{ minQty: "1", preco: "1,20" }]);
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
        { minQty: "1", preco: "1,50" },
        { minQty: "101", preco: "1,20" },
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
          { minQty: "1", preco: "1,50" },
          { minQty: "500", preco: "1,20" },
          { minQty: "200", preco: "0,90" },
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
        linhas={[{ minQty: "1", preco: "0,33" }]}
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
    await user.clear(campos[1]!);
    await user.type(campos[1]!, "1001");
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
