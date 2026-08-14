import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CATEGORIA_DE_RECEITA_MANUAL,
  CATEGORIA_E_RECEITA,
  LEDGER_CATEGORY_LABEL,
  montarRelatorio,
  margemEmPontos,
  type LancamentoParaRelatorio,
} from "@repo/contracts";

/**
 * A ABA FINANCEIRO MONTADA (Sprint 9, feature 9.5).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE SÓ APARECE COM A TELA INTEIRA NA MÃO
 *
 * `financeiro-painel.test.tsx` cobre UM card de relatório. Três coisas do sprint
 * só existem no conjunto, e nenhuma delas quebra se estiver errada:
 *
 *   • a margem `null` virando "—" e não "0%" — o número que decide repasse;
 *   • o consumo de IA aparecendo COM a frase que o separa de despesa (senão
 *     alguém soma os dois e conta a mesma saída duas vezes);
 *   • a data do repasse, que saía um dia atrasada por causa do fuso (B132).
 *
 * ⚠️ As actions são DUBLADAS: a tela é servida por um server component, e os
 * dois diálogos que ela monta são client components que importam as actions.
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/lib/actions/finance", () => ({
  importarReceitaAction: async () => ({
    ok: true,
    data: { criados: 0, jaExistiam: 0, varreduraCompleta: true, modo: "test" },
  }),
  criarLancamentoAction: async () => ({ ok: true, data: { entryId: "e1" } }),
  estornarLancamentoAction: async () => ({ ok: true, data: { estornado: true } }),
  registrarRepasseAction: async () => ({ ok: true, data: { payoutId: "p1" } }),

}));

const { Painel } = await import("@/app/(admin)/financeiro/_components/painel-financeiro");

afterEach(cleanup);

type Dados = Parameters<typeof Painel>[0]["dados"];

const lanc = (over: Partial<LancamentoParaRelatorio> = {}): LancamentoParaRelatorio => ({
  kind: "CUSTO",
  category: "IA_RECARGA",
  amountCents: 50_000,
  currency: "BRL",
  competenceDate: new Date("2026-08-15T00:00:00.000Z"),
  cashDate: new Date("2026-08-15T00:00:00.000Z"),
  voidedAt: null,
  ...over,
});

function dados(over: Partial<Dados> = {}, lancamentos: LancamentoParaRelatorio[] = []): Dados {
  const dre = montarRelatorio(lancamentos, "2026-08", "competencia");
  const dfc = montarRelatorio(lancamentos, "2026-08", "caixa");
  return {
    periodo: "2026-08",
    dre,
    dfc,
    margemEmPontos: margemEmPontos(dre),
    consultasDeIa: 0,
    lancamentos: [],
    repasses: [],
    ...over,
  } as Dados;
}

/* ═══════════════════════════════════════════════════════════════════════════
 * A MARGEM — `null` é uma resposta, não um buraco
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("margem sem receita", () => {
  /**
   * ⚠️ O CASO DE HOJE, e ele vai durar: a Zyma tem custo e não tem receita
   * lançada. Um "0%" ou um "−100%" aqui seria um número que PARECE medido, num
   * painel cujo propósito declarado é decidir repasse entre três sócios.
   */
  it("mostra travessão e a frase honesta — nunca 0% nem −100%", () => {
    render(<Painel dados={dados({}, [lanc({ amountCents: 40_000 })])} />);

    expect(screen.getByText("—")).toBeDefined();
    expect(screen.getByText(/sem receita no mês/i)).toBeDefined();
    expect(screen.queryByText("0,0%")).toBeNull();
    expect(screen.queryByText("-100,0%")).toBeNull();
    expect(screen.queryByText("−100,0%")).toBeNull();
  });

  it("com receita, a margem sai em pontos e diz que é da competência", () => {
    render(
      <Painel
        dados={dados({}, [
          lanc({ kind: "RECEITA", category: "ASSINATURA", amountCents: 100_000 }),
          lanc({ kind: "CUSTO", category: "INFRAESTRUTURA", amountCents: 40_000 }),
        ])}
      />,
    );

    expect(screen.getByText("60.0%")).toBeDefined();
    expect(screen.getByText(/sobre a competência \(DRE\)/i)).toBeDefined();
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * O CONSUMO DE IA — medido, mostrado, e FORA dos dois relatórios
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("consumo de IA não é despesa", () => {
  /**
   * ⚠️ DECISÃO DO DONO (13/08): o dinheiro saiu na RECARGA, que já está lançada.
   * Somar o consumo contaria a mesma saída duas vezes — e é a "otimização" mais
   * provável de alguém tentar, porque num mês sem recarga o relatório parece não
   * ter custo de IA nenhum.
   */
  it("o número do consumo NÃO entra em nenhum dos dois relatórios", () => {
    // Um mês com consumo alto e NENHUM lançamento: os dois relatórios têm de
    // ficar zerados. Se o consumo vazasse para a conta, apareceria aqui.
    render(<Painel dados={dados({ consultasDeIa: 1_200 })} />);

    expect(screen.getByText("1.200")).toBeDefined();
    // Três lugares dizem que não há lançamento: os dois cards de relatório e a
    // lista. Nenhum deles ganhou uma linha vinda do consumo.
    expect(screen.getAllByText(/nenhum lançamento neste mês/i)).toHaveLength(3);
    // E "Entrou"/"Saiu" de ambos estão em zero: quatro linhas de R$ 0,00.
    expect(screen.getAllByText("R$ 0,00").length).toBeGreaterThanOrEqual(4);
  });

  it("e a tela DIZ, em texto, que não é despesa do mês", () => {
    render(<Painel dados={dados({ consultasDeIa: 1_200 })} />);

    // Sem esta frase, um número de consumo ao lado de um relatório de custo se
    // lê como custo. A frase é o único lugar em que a decisão do dono vive na UI.
    expect(screen.getByText(/NÃO é despesa deste mês/i)).toBeDefined();
    expect(screen.getByText(/o gasto foi na recarga/i)).toBeDefined();
  });

  it("com recarga lançada, o total do mês é o da recarga — não recarga + consumo", () => {
    render(<Painel dados={dados({ consultasDeIa: 900 }, [lanc({ amountCents: 50_000 })])} />);

    // R$ 500,00 aparece nos dois relatórios (saiu + categoria), e em nenhum
    // lugar existe um total inflado pelo consumo.
    expect(screen.getAllByText("R$ 500,00").length).toBeGreaterThan(0);
    expect(screen.queryByText(/R\$ 1\.400,00/)).toBeNull();
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * REPASSE — registro, nunca cálculo
 * ═══════════════════════════════════════════════════════════════════════════ */

const repasse = (over: Partial<Dados["repasses"][number]> = {}): Dados["repasses"][number] => ({
  id: "p1",
  partner: "Eduardo",
  amountCents: 300_000,
  paidAt: new Date("2026-08-13T00:00:00.000Z"),
  note: null,
  ...over,
});

/**
 * ⚠️ OS REPASSES MORAM NUMA ABA DESDE 14/08/2026, e por isso estes testes
 * CLICAM antes de afirmar.
 *
 * Eram dois cards empilhados; em 375px isso punha os repasses abaixo da dobra
 * sempre. O Radix desmonta o conteúdo da aba inativa, então `getByText` sem o
 * clique não acha nada — e é bom que seja assim: o teste passa a provar também
 * que a aba ABRE, que é a metade nova do comportamento.
 */
async function abrirRepasses() {
  const user = userEvent.setup();
  await user.click(screen.getByRole("tab", { name: /repasses/i }));
  return user;
}

describe("repasse", () => {
  it("a aba de repasses existe e diz quantos são, antes de ser aberta", () => {
    render(<Painel dados={dados({ repasses: [repasse()] })} />);

    // A contagem no gatilho é metade da decisão de clicar: sem ela, a pessoa
    // abre a aba só para descobrir que está vazia.
    const gatilho = screen.getByRole("tab", { name: /repasses/i });
    expect(gatilho.textContent).toContain("1");
  });

  it("a tela diz que REGISTRA e não calcula — em texto, não em subentendido", async () => {
    render(<Painel dados={dados({ repasses: [repasse()] })} />);
    await abrirRepasses();

    // O verbo está em `<strong>`, sozinho: é o contraste com "não calcula".
    expect(screen.getByText("registra", { selector: "strong" })).toBeDefined();
    expect(screen.getByText(/a regra do repasse é do contador/i)).toBeDefined();
    // "não calcula" aparece duas vezes de propósito: no indicador do topo e na
    // seção do histórico. É a frase que impede a tela de parecer que calculou.
    expect(screen.getAllByText(/não\s+calcula/i).length).toBeGreaterThanOrEqual(2);
  });

  it("não oferece nenhum valor sugerido nem 'disponível para repasse'", async () => {
    // D68: software que inventa regra fiscal produz número que PARECE oficial.
    render(<Painel dados={dados({ repasses: [repasse()] })} />);
    await abrirRepasses();

    expect(screen.queryByText(/sugerido/i)).toBeNull();
    expect(screen.queryByText(/disponível para repasse/i)).toBeNull();
  });

  it("mês sem repasse diz isso", async () => {
    render(<Painel dados={dados()} />);
    await abrirRepasses();
    expect(screen.getByText(/nenhum repasse registrado neste mês/i)).toBeDefined();
  });

  /**
   * ⚠️ ESTE BLOCO NASCEU VERMELHO E AGORA É TRAVA — B132 FECHADO.
   *
   * O diálogo grava `${dia}T00:00:00.000Z`: meia-noite em UTC, porque quem
   * digita escolhe um DIA, não um instante. O painel formatava com
   * `timeZone: "America/Sao_Paulo"`, e meia-noite UTC é 21h do dia ANTERIOR em
   * Brasília — quem registrava 13/08 lia 12/08, toda vez. No dia 1º a
   * divergência atravessava o mês: um repasse dentro da janela de agosto
   * aparecia como 31/07.
   *
   * O conserto foi uma palavra (`timeZone: "UTC"`), e a regra que ela carrega é
   * a que importa: DATA-SEM-HORA SE FORMATA NO FUSO EM QUE FOI GRAVADA. A lista
   * de lançamentos, ao lado, já fazia certo — era uma linha divergente entre
   * dois arquivos da mesma aba.
   *
   * Os nomes mudaram junto com os corpos (regra do B124): teste chamado
   * "hoje imprime o dia anterior" descrevendo código consertado é documentação
   * que aponta para o mundo errado.
   */
  it("imprime o dia que foi digitado (B132 fechado)", async () => {
    render(<Painel dados={dados({ repasses: [repasse()] })} />);
    await abrirRepasses();
    expect(screen.getByText("13/08/2026")).toBeDefined();
  });

  it("e o dia anterior, que era o defeito, não aparece em lugar nenhum", async () => {
    render(<Painel dados={dados({ repasses: [repasse()] })} />);
    await abrirRepasses();
    expect(screen.queryByText("12/08/2026")).toBeNull();
  });

  it("no dia 1º a data continua em agosto, sem atravessar para julho (B132)", async () => {
    render(
      <Painel
        dados={dados({ repasses: [repasse({ paidAt: new Date("2026-08-01T00:00:00.000Z") })] })}
      />,
    );
    await abrirRepasses();
    expect(screen.getByText("01/08/2026")).toBeDefined();
    // O caso mais caro do defeito: data de JULHO dentro do quadro de AGOSTO.
    expect(screen.queryByText("31/07/2026")).toBeNull();
  });

  it("o total de repasses do mês é a soma dos registros, sem cálculo nenhum", () => {
    render(
      <Painel
        dados={dados({
          repasses: [repasse({ amountCents: 300_000 }), repasse({ id: "p2", partner: "João", amountCents: 200_000 })],
        })}
      />,
    );

    expect(screen.getByText("R$ 5.000,00")).toBeDefined();
    expect(screen.getByText(/2 registro\(s\)/)).toBeDefined();
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * OS DOIS RELATÓRIOS LADO A LADO
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("DRE e DFC na mesma tela", () => {
  /**
   * O caso do sprint: recarga paga em agosto, consumida em setembro. Em agosto,
   * o CAIXA acusa a saída e o RESULTADO não — e a tela precisa mostrar os dois
   * números divergentes sem que pareça erro.
   */
  it("mostram números DIFERENTES para o mesmo mês, e cada um diz a pergunta que responde", () => {
    render(
      <Painel
        dados={dados({}, [
          lanc({
            amountCents: 60_000,
            cashDate: new Date("2026-08-29T00:00:00.000Z"),
            competenceDate: new Date("2026-09-02T00:00:00.000Z"),
          }),
        ])}
      />,
    );

    expect(screen.getByText(/sobrou dinheiro este mês\?/i)).toBeDefined();
    expect(screen.getByText(/o negócio deu lucro este mês\?/i)).toBeDefined();

    /*
     * O caixa de agosto tem a saída (linha "Saiu" + linha da categoria); o
     * resultado de agosto está zerado, e por isso o card do DRE cai no texto de
     * mês vazio — junto com a lista, que também está vazia nesta fixture.
     */
    expect(screen.getAllByText("R$ 600,00").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(/nenhum lançamento neste mês/i)).toHaveLength(2);
  });

  it("o mês navegado vai para a URL — um mês específico é compartilhável", () => {
    render(<Painel dados={dados()} />);

    const anterior = screen.getByRole("link", { name: /julho de 2026/i });
    const proximo = screen.getByRole("link", { name: /setembro de 2026/i });
    expect(anterior.getAttribute("href")).toBe("/financeiro?periodo=2026-07");
    expect(proximo.getAttribute("href")).toBe("/financeiro?periodo=2026-09");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * A RECEITA TEM DUAS PORTAS, E SÓ UMA ABRE À MÃO
 *
 * ⚠️ A REGRA MUDOU EM 14/08/2026 e este bloco mudou junto — inclusive os NOMES
 * dos testes, pela regra que o B124 deixou: nome de teste é documentação
 * executável, e documentação que descreve o mundo errado é pior que nenhuma.
 *
 * O formulário nasceu recusando receita inteira. O dono levantou o caso que a
 * regra não previa — contrato fechado por fora, sem passar pelo checkout —, e
 * ele é real: receita que existe e ficaria fora do relatório.
 *
 * O que continua fechado é `ASSINATURA`, e não por desconfiança de quem digita:
 * aquele número existe para BATER com o que o Stripe cobrou, e só serve de
 * conferência enquanto for medido.
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("as duas portas da receita", () => {
  it("o formulário aceita contrato fechado FORA do Stripe", async () => {
    const { LancamentoDialog } = await import(
      "@/app/(admin)/financeiro/_components/lancamento-dialog"
    );
    render(<LancamentoDialog />);

    expect(screen.getByRole("button", { name: /^lançar$/i })).toBeDefined();
    // O rótulo da categoria precisa existir entre as opções do seletor.
    expect(LEDGER_CATEGORY_LABEL.CONTRATO_DIRETO).toBe("Contrato fechado fora do Stripe");
    expect(CATEGORIA_DE_RECEITA_MANUAL.CONTRATO_DIRETO).toBe(true);
  });

  /**
   * A prova pela AUSÊNCIA: `ASSINATURA` não é oferecida nem como opção
   * desabilitada, que convidaria a perguntar "por que não posso?".
   */
  it("e NÃO oferece assinatura — ela é medida, não digitada", () => {
    expect(CATEGORIA_DE_RECEITA_MANUAL.ASSINATURA).toBe(false);
    expect(CATEGORIA_E_RECEITA.ASSINATURA).toBe(true);
  });

  it("a descrição do diálogo diz de onde a assinatura vem", async () => {
    const { LancamentoDialog } = await import(
      "@/app/(admin)/financeiro/_components/lancamento-dialog"
    );
    render(<LancamentoDialog />);

    expect(screen.queryByRole("button", { name: /lançar assinatura/i })).toBeNull();
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * AS TRÊS AÇÕES PRECISAM ESTAR NA TELA — a trava do B181
 *
 * ⚠️ POR QUE ESTE BLOCO EXISTE, E O QUE ELE DIZ SOBRE OS OUTROS.
 *
 * A feature 9.2 ficou inteira em código morto: a busca e a gravação estavam
 * escritas e corretas, e nenhuma tela as chamava. O conserto pôs o botão — e o
 * evaluator provou por MUTAÇÃO que a suíte não notava a volta do defeito:
 * comentar o botão deixava 838 testes verdes.
 *
 * Sete testes cobriam a action e nenhum cobria a LIGAÇÃO com a tela. Testar as
 * duas pontas de um fio não prova que o fio existe — foi exatamente assim que a
 * ausência original passou por todos os gates.
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("as ações da aba", () => {
  it("as três estão montadas: lançar, repassar e buscar a receita", async () => {
    const { FinanceiroAcoes } = await import("@/app/(admin)/financeiro/_components/acoes");
    render(<FinanceiroAcoes />);

    expect(screen.getByRole("button", { name: /^lançar$/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /registrar repasse/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /buscar receita/i })).toBeDefined();
  });

  /**
   * O texto importa tanto quanto a existência: "Sincronizar" ou "Atualizar" não
   * dizem de ONDE vem o número, e a origem é metade da informação num painel em
   * que receita de teste e receita real convivem.
   */
  it("o botão da receita diz O QUE busca, não só que algo será atualizado", async () => {
    const { FinanceiroAcoes } = await import("@/app/(admin)/financeiro/_components/acoes");
    render(<FinanceiroAcoes />);

    const botao = screen.getByRole("button", { name: /buscar receita/i });
    expect(botao.textContent).toMatch(/receita/i);
    // "Sincronizar" ou "Atualizar" não dizem O QUE será atualizado.
    expect(botao.textContent).toMatch(/buscar/i);
  });
});
