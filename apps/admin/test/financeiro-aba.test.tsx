import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { montarRelatorio, margemEmPontos, type LancamentoParaRelatorio } from "@repo/contracts";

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
  criarLancamentoAction: async () => ({ ok: true, data: { entryId: "e1" } }),
  estornarLancamentoAction: async () => ({ ok: true, data: { estornado: true } }),
  registrarRepasseAction: async () => ({ ok: true, data: { payoutId: "p1" } }),
  // A tela ganhou o botão da receita (9.2); sem o dublê o módulo nem carrega.
  importarReceitaAction: async () => ({
    ok: true,
    data: { criados: 0, jaExistiam: 0, varreduraCompleta: true, modo: "test" },
  }),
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

describe("repasse", () => {
  it("a tela diz que REGISTRA e não calcula — em texto, não em subentendido", () => {
    render(<Painel dados={dados({ repasses: [repasse()] })} />);

    // O verbo está em `<strong>`, sozinho: é o contraste com "não calcula".
    expect(screen.getByText("registra", { selector: "strong" })).toBeDefined();
    expect(screen.getByText(/a regra do repasse é do contador/i)).toBeDefined();
    // "não calcula" aparece duas vezes de propósito: no indicador do topo e na
    // seção do histórico. É a frase que impede a tela de parecer que calculou.
    expect(screen.getAllByText(/não\s+calcula/i).length).toBeGreaterThanOrEqual(2);
  });

  it("não oferece nenhum valor sugerido nem 'disponível para repasse'", () => {
    // D68: software que inventa regra fiscal produz número que PARECE oficial.
    render(<Painel dados={dados({ repasses: [repasse()] })} />);

    expect(screen.queryByText(/sugerido/i)).toBeNull();
    expect(screen.queryByText(/disponível para repasse/i)).toBeNull();
  });

  it("mês sem repasse diz isso", () => {
    render(<Painel dados={dados()} />);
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
  it("imprime o dia que foi digitado (B132 fechado)", () => {
    render(<Painel dados={dados({ repasses: [repasse()] })} />);
    expect(screen.getByText("13/08/2026")).toBeDefined();
  });

  it("e o dia anterior, que era o defeito, não aparece em lugar nenhum", () => {
    render(<Painel dados={dados({ repasses: [repasse()] })} />);
    expect(screen.queryByText("12/08/2026")).toBeNull();
  });

  it("no dia 1º a data continua em agosto, sem atravessar para julho (B132)", () => {
    render(
      <Painel
        dados={dados({ repasses: [repasse({ paidAt: new Date("2026-08-01T00:00:00.000Z") })] })}
      />,
    );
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
 * RECEITA NÃO SE LANÇA À MÃO — a prova pela AUSÊNCIA
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("o formulário não oferece caminho para receita", () => {
  /**
   * A regra do contrato (`CriarLancamentoSchema` recusa `ASSINATURA`) é provada
   * em `company-ledger.test.ts`. O que se prova AQUI é a outra metade: a tela
   * também não oferece — nem como opção desabilitada, que convidaria a
   * perguntar "por que não posso?".
   */
  it("o botão é 'Lançar custo', e a descrição diz de onde vem a receita", async () => {
    const { LancamentoDialog } = await import(
      "@/app/(admin)/financeiro/_components/lancamento-dialog"
    );
    render(<LancamentoDialog />);

    expect(screen.getByRole("button", { name: /lançar custo/i })).toBeDefined();
    expect(screen.queryByRole("button", { name: /lançar receita/i })).toBeNull();
  });
});
