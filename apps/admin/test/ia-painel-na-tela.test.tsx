import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { QuebraDeConsumo } from "@repo/contracts";

/**
 * ☠️ "R$ 0,00" É MENTIRA COM CARA DE NÚMERO — as três respostas do painel de IA
 * (sprint 7, feature 7.1).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O DEFEITO QUE ESTE ARQUIVO EXISTE PARA IMPEDIR, E POR QUE ELE É MUDO
 *
 * O custo de uma chamada sem preço cadastrado é gravado como **0** (D110: o
 * custo é carimbado na escrita, e sem régua não há o que carimbar). Somado, esse
 * zero é indistinguível de "não gastou". Uma tela que não separe os dois afirma,
 * com a autoridade de um número formatado em reais, que a IA foi de graça no mês
 * em que ninguém cadastrou preço.
 *
 * Nada quebra. A suíte fica verde, o build passa, o número aparece bem
 * formatado — e a decisão de repasse entre sócios sai errada.
 *
 * A distinção já está cravada no `api-cost-block.tsx` desde o B244, e o
 * `AC-7.1.2` manda esta tela HERDÁ-LA em vez de reinventá-la.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ OS CASOS EXERCITAM O COMPONENTE DE PRODUÇÃO, não uma tabela montada aqui.
 *
 * É a pergunta de controle do `AGENTS.md` — *"ele exercita a INSTÂNCIA que o
 * critério nomeia, ou uma que eu construí?"*. Foi por falhar nela que o sprint 6
 * reprovou duas vezes: um teste afirmava que o botão ocupava a mesma caixa do
 * ícone, num cartão que não tinha ícone.
 */

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const { QuebraTabela } = await import(
  "@/app/(admin)/financeiro/ia/_components/quebra-tabela"
);
const { TabelaDePrecos } = await import(
  "@/app/(admin)/financeiro/ia/_components/tabela-de-precos"
);

afterEach(cleanup);

function linha(over: Partial<QuebraDeConsumo>): QuebraDeConsumo {
  return {
    chave: "scribe",
    chamadas: 0,
    chamadasSemPreco: 0,
    custoMicros: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    thinkingTokens: 0,
    ...over,
  };
}

function quebra(linhas: QuebraDeConsumo[]) {
  return render(
    <QuebraTabela
      titulo="Por tipo de chamada"
      descricao="De onde vem o gasto."
      rotuloDaChave="Tipo"
      linhas={linhas}
      vazio="Nenhuma chamada de IA registrada em agosto de 2026."
    />,
  );
}

describe("a quebra do consumo separa as três respostas", () => {
  it("período sem chamada nenhuma diz 'sem consumo', e não mostra tabela @spec:AC-7.1.1", () => {
    quebra([]);
    expect(screen.getByText(/Nenhuma chamada de IA registrada/i)).toBeDefined();
    expect(screen.queryByRole("table")).toBeNull();
  });

  /**
   * 🔴 A TRAVA CENTRAL DO `AC-7.1.2`.
   *
   * Sem ela, trocar o `estadoDoCusto` por `formatBRL(0)` devolve o defeito
   * inteiro e nada acende — o número aparece, formatado, e ninguém desconfia.
   */
  it("🔴 tudo sem preço: TOKENS visíveis e custo indisponível, NUNCA R$ 0,00 @spec:AC-7.1.2", () => {
    quebra([
      linha({ chave: "assistant", chamadas: 12, chamadasSemPreco: 12, inputTokens: 4_000, outputTokens: 1_000 }),
    ]);

    const tabela = screen.getByRole("table");
    // O custo NÃO é um valor em reais.
    expect(within(tabela).queryByText(/R\$/)).toBeNull();
    // Os tokens continuam medidos: é a medição que sobreviveu à falta de régua.
    expect(within(tabela).getByText("5.000")).toBeDefined();
    // E a tela DIZ por quê, acima da tabela.
    expect(screen.getByText(/sem preço cadastrado/i)).toBeDefined();
  });

  it("parte sem preço: o número aparece MARCADO COMO PISO, com a contagem @spec:AC-7.1.2", () => {
    quebra([linha({ chave: "scribe", chamadas: 10, chamadasSemPreco: 3, custoMicros: 4_120_000 })]);

    const tabela = screen.getByRole("table");
    expect(within(tabela).getByText(/piso/i)).toBeDefined();
    expect(within(tabela).getByText(/3 sem preço/i)).toBeDefined();
    // Sem "piso", este 4,12 passaria por total — e ele é menor que a verdade.
    expect(within(tabela).getByText(/4,12/)).toBeDefined();
  });

  it("tudo com preço: o número, sem ressalva nenhuma @spec:AC-7.1.1", () => {
    quebra([linha({ chave: "scribe", chamadas: 10, chamadasSemPreco: 0, custoMicros: 4_120_000 })]);

    expect(within(screen.getByRole("table")).getByText(/4,12/)).toBeDefined();
    expect(screen.queryByText(/sem preço cadastrado/i)).toBeNull();
    expect(screen.queryByText(/piso/i)).toBeNull();
  });

  /**
   * ☠️ O CASO QUE O DADO REAL ENSINOU, e ele não estava na SPEC.
   *
   * O gasto medido no banco de dev em 21/08/2026 era de **1.994 micros** —
   * R$ 0,001994. `Intl` imprime isso como `R$ 0,00`, que é o MESMO texto de "não
   * gastou". A tela toda foi construída para separar as duas coisas; deixar o
   * formatador refundi-las por arredondamento reabriria a classe pela porta de
   * trás, e por um caminho onde ninguém procura.
   */
  it("🔴 gasto real menor que meio centavo NÃO vira R$ 0,00 @spec:AC-7.1.1", () => {
    quebra([linha({ chave: "assistant", chamadas: 3, custoMicros: 1_994 })]);

    const tabela = screen.getByRole("table");
    expect(within(tabela).getByText(/menos de/i)).toBeDefined();
    expect(within(tabela).queryByText("R$ 0,00")).toBeNull();
  });

  /**
   * ⚠️ ESTE CASO NASCEU DO SENSOR MECÂNICO, NÃO DA MINHA LISTA.
   *
   * A campanha de mutação do gate `testar-sistema:features` inverteu o
   * `semPrecoNoTodo === 1` do aviso e a suíte ficou VERDE — o texto passava a
   * dizer "1 chamadas" (ou "12 chamada") sem nada acender. É pequeno e é
   * exatamente o tamanho do que atravessa uma revisão: ninguém relê a
   * concordância de um aviso que só aparece quando falta preço.
   *
   * ⚠️ É a lição do sprint 6 repetindo: as dez mutações que o coder escolheu à
   * mão passaram TODAS de primeira, e os achados vieram do sensor.
   */
  it("o aviso concorda em número — 1 chamada, 12 chamadas @spec:AC-7.1.2", () => {
    const { unmount } = quebra([linha({ chave: "assistant", chamadas: 5, chamadasSemPreco: 1 })]);
    expect(screen.getByText(/1 chamada deste período/)).toBeDefined();
    unmount();

    quebra([linha({ chave: "assistant", chamadas: 12, chamadasSemPreco: 12 })]);
    expect(screen.getByText(/12 chamadas deste período/)).toBeDefined();
  });

  it("a linha por tipo pode estar num estado e a outra em outro @spec:AC-7.1.2", () => {
    quebra([
      linha({ chave: "scribe", chamadas: 10, chamadasSemPreco: 0, custoMicros: 4_120_000 }),
      linha({ chave: "assistant", chamadas: 5, chamadasSemPreco: 5 }),
    ]);

    const linhas = within(screen.getByRole("table")).getAllByRole("row");
    // Um cabeçalho dizendo "indisponível" sobre a tela inteira mentiria sobre a
    // primeira linha. A decisão é POR LINHA.
    expect(linhas.length).toBeGreaterThanOrEqual(3);
    expect(within(screen.getByRole("table")).getByText(/4,12/)).toBeDefined();
  });
});

describe("a tabela de preços é append-only, e diz de onde veio a cotação", () => {
  const preco = (over: Record<string, unknown> = {}) =>
    ({
      id: "prc_1",
      provider: "anthropic",
      model: "claude-sonnet-4-5-20250929",
      inputMicrosPerMTok: 15_000_000,
      outputMicrosPerMTok: 75_000_000,
      cacheWriteMicrosPerMTok: 0,
      cacheReadMicrosPerMTok: 0,
      usdToBrl: 5.1625,
      usdToBrlDate: new Date("2026-08-21T00:00:00.000Z"),
      usdToBrlSource: "ptax",
      effectiveFrom: new Date("2026-08-01T00:00:00.000Z"),
      createdByAdminId: "adm_1",
      createdAt: new Date("2026-08-01T12:00:00.000Z"),
      ...over,
    }) as never;

  /**
   * 🔴 `AC-7.1.3` — a tela NÃO OFERECE editar nem apagar.
   *
   * ⚠️ Este caso prova a metade da TELA. A outra metade é do BANCO: o
   * `zyma_admin` tem `SELECT, INSERT` e nem `UPDATE` nem `DELETE`
   * (`grant-admin-write.sql`), e quem prova aquilo é
   * `grants-dos-modulos-estreitos.test.ts`. ⛔ Não escreva "a garantia é do
   * GRANT" nem "a garantia é da tela": ela é das duas, e confiar só numa
   * produziu o B291 e o B243.
   */
  it("🔴 nenhum controle de editar ou apagar preço @spec:AC-7.1.3", () => {
    render(<TabelaDePrecos precos={[preco(), preco({ id: "prc_2" })]} />);

    for (const nome of [/editar/i, /apagar/i, /excluir/i, /remover/i]) {
      expect(screen.queryByRole("button", { name: nome })).toBeNull();
      expect(screen.queryByRole("link", { name: nome })).toBeNull();
    }
  });

  it("o histórico mostra a VIGÊNCIA de cada preço @spec:AC-7.1.3", () => {
    render(
      <TabelaDePrecos
        precos={[
          preco({ id: "prc_1", effectiveFrom: new Date("2026-08-01T00:00:00.000Z") }),
          preco({ id: "prc_2", effectiveFrom: new Date("2026-06-15T00:00:00.000Z") }),
        ]}
      />,
    );

    expect(screen.getByText(/desde 01\/08\/2026/)).toBeDefined();
    expect(screen.getByText(/desde 15\/06\/2026/)).toBeDefined();
  });

  /**
   * 🔴 `AC-7.1.6` — a lição do B244 aplicada a outro campo.
   *
   * Sem esta coluna, uma cotação vinda do Banco Central e uma digitada às
   * pressas são a MESMA linha na tela, e a diferença entre as duas é exatamente
   * a auditabilidade do preço que saiu delas.
   */
  it("🔴 a linha diz se a cotação foi BUSCADA ou DIGITADA @spec:AC-7.1.6", () => {
    const { unmount } = render(<TabelaDePrecos precos={[preco({ usdToBrlSource: "ptax" })]} />);
    expect(screen.getByText(/Banco Central/i)).toBeDefined();
    unmount();

    render(<TabelaDePrecos precos={[preco({ usdToBrlSource: "manual" })]} />);
    expect(screen.getByText(/digitada/i)).toBeDefined();
    expect(screen.queryByText(/Banco Central/i)).toBeNull();
  });

  it("a cotação vem com o DIA — o PTAX só sai em dia útil @spec:AC-7.1.4", () => {
    render(<TabelaDePrecos precos={[preco()]} />);
    // 21/08/2026 é sexta; o cadastro pode ser de domingo. A tela diz de que dia é.
    expect(screen.getByText(/de 21\/08\/2026/)).toBeDefined();
  });

  it("preço informado em real diz isso, em vez de um traço @spec:AC-7.1.6", () => {
    render(
      <TabelaDePrecos precos={[preco({ usdToBrl: null, usdToBrlDate: null, usdToBrlSource: null })]} />,
    );
    // "não precisou de cotação" ≠ "a cotação faltou".
    expect(screen.getByText(/informado em real/i)).toBeDefined();
  });

  it("sem preço nenhum, a tela diz que o custo fica indisponível — não R$ 0,00 @spec:AC-7.1.2", () => {
    render(<TabelaDePrecos precos={[]} />);
    expect(screen.getByText(/indisponível/i)).toBeDefined();
    expect(screen.getByText(/nunca R\$ 0,00/i)).toBeDefined();
  });
});
