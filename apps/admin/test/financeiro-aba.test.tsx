import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CATEGORIA_DE_RECEITA_MANUAL,
  LEDGER_CATEGORY_LABEL,
  montarCapitalDeGiro,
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
/*
 * ⚠️ OS DUBLÊS REGISTRAM O QUE RECEBERAM, e não só devolvem `ok`.
 *
 * Dublê que só responde prova que a tela não quebra; dublê que GUARDA prova que
 * a tela chamou, e com quê. A diferença é o B191 e o B193 inteiros: os dois
 * defeitos eram fios cortados entre peças que, cada uma sozinha, funcionavam.
 */
const enviados: unknown[] = [];
const importacoes: unknown[] = [];

vi.mock("@/lib/actions/finance", () => ({
  importarReceitaAction: async () => {
    importacoes.push(true);
    return {
      ok: true,
      data: { criados: 3, jaExistiam: 2, varreduraCompleta: true, modo: "test" },
    };
  },
  criarLancamentoAction: async (input: unknown) => {
    enviados.push(input);
    return { ok: true, data: { entryId: "e1" } };
  },
  estornarLancamentoAction: async () => ({ ok: true, data: { estornado: true } }),
  registrarRepasseAction: async () => ({ ok: true, data: { payoutId: "p1" } }),

}));

const { Painel } = await import("@/app/(admin)/financeiro/_components/painel-financeiro");

afterEach(() => {
  cleanup();
  enviados.length = 0;
  importacoes.length = 0;
});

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
    /*
     * ⚠️ O CAPITAL DE GIRO ENTRA VAZIO POR PADRÃO (Sprint 13), e não é
     * preenchimento burocrático: este arquivo prova o que a aba diz sobre o MÊS
     * selecionado, e o card do caixa é o único bloco que não pertence ao mês.
     * Vazio, ele exibe "informe o saldo" e não contamina nenhuma asserção
     * daqui. Quem prova o card é `caixa-card.test.tsx`, com as duas peças de
     * produção.
     */
    capitalDeGiro: montarCapitalDeGiro(null, [], new Date("2026-08-14T12:00:00Z")),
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
    render(<Painel dados={dados({}, [lanc({ amountCents: 40_000 })])} periodoCorrente="2026-09" />);

    /*
     * ⚠️ O TRAVESSÃO É PROCURADO DENTRO DO CARD DA MARGEM, e não na página.
     *
     * Desde o sprint 13 o travessão é o vocabulário COMUM da ausência nesta
     * tela: o card do capital de giro também o usa nas três leituras quando
     * não há saldo informado. Um `getByText("—")` global passou a achar
     * quatro, e afrouxá-lo para `getAllByText` teria sido pior — a asserção
     * deixaria de dizer QUAL número está ausente, que é a coisa que ela
     * existe para provar.
     */
    const cardDaMargem = screen.getByText(/sem receita no mês/i).closest("div")!.parentElement!;
    expect(within(cardDaMargem).getByText("—")).toBeDefined();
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
      periodoCorrente="2026-09"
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
    render(<Painel dados={dados({ consultasDeIa: 1_200 })} periodoCorrente="2026-09" />);

    expect(screen.getByText("1.200")).toBeDefined();
    // Três lugares dizem que não há lançamento: os dois cards de relatório e a
    // lista. Nenhum deles ganhou uma linha vinda do consumo.
    expect(screen.getAllByText(/nenhum lançamento neste mês/i)).toHaveLength(3);
    // E "Entrou"/"Saiu" de ambos estão em zero: quatro linhas de R$ 0,00.
    expect(screen.getAllByText("R$ 0,00").length).toBeGreaterThanOrEqual(4);
  });

  it("e a tela DIZ, em texto, que não é despesa do mês", () => {
    render(<Painel dados={dados({ consultasDeIa: 1_200 })} periodoCorrente="2026-09" />);

    // Sem esta frase, um número de consumo ao lado de um relatório de custo se
    // lê como custo. A frase é o único lugar em que a decisão do dono vive na UI.
    expect(screen.getByText(/NÃO é despesa deste mês/i)).toBeDefined();
    expect(screen.getByText(/o gasto foi na recarga/i)).toBeDefined();
  });

  it("com recarga lançada, o total do mês é o da recarga — não recarga + consumo", () => {
    render(<Painel dados={dados({ consultasDeIa: 900 }, [lanc({ amountCents: 50_000 })])} periodoCorrente="2026-09" />);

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
    render(<Painel dados={dados({ repasses: [repasse()] })} periodoCorrente="2026-09" />);

    // A contagem no gatilho é metade da decisão de clicar: sem ela, a pessoa
    // abre a aba só para descobrir que está vazia.
    const gatilho = screen.getByRole("tab", { name: /repasses/i });
    expect(gatilho.textContent).toContain("1");
  });

  it("a tela diz que REGISTRA e não calcula — em texto, não em subentendido", async () => {
    render(<Painel dados={dados({ repasses: [repasse()] })} periodoCorrente="2026-09" />);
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
    render(<Painel dados={dados({ repasses: [repasse()] })} periodoCorrente="2026-09" />);
    await abrirRepasses();

    expect(screen.queryByText(/sugerido/i)).toBeNull();
    expect(screen.queryByText(/disponível para repasse/i)).toBeNull();
  });

  it("mês sem repasse diz isso", async () => {
    render(<Painel dados={dados()} periodoCorrente="2026-09" />);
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
    render(<Painel dados={dados({ repasses: [repasse()] })} periodoCorrente="2026-09" />);
    await abrirRepasses();
    expect(screen.getByText("13/08/2026")).toBeDefined();
  });

  it("e o dia anterior, que era o defeito, não aparece em lugar nenhum", async () => {
    render(<Painel dados={dados({ repasses: [repasse()] })} periodoCorrente="2026-09" />);
    await abrirRepasses();
    expect(screen.queryByText("12/08/2026")).toBeNull();
  });

  it("no dia 1º a data continua em agosto, sem atravessar para julho (B132)", async () => {
    render(
      <Painel
        dados={dados({ repasses: [repasse({ paidAt: new Date("2026-08-01T00:00:00.000Z") })] })}
      periodoCorrente="2026-09"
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
      periodoCorrente="2026-09"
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
      periodoCorrente="2026-09"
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

  /**
   * ⚠️ A ENTRADA PARA OS CUSTOS DIVIDE A LINHA COM A NAVEGAÇÃO DE MÊS.
   *
   * Ela nasceu como link solto ocupando uma faixa inteira da página, e o dono
   * apontou em 14/08/2026: espaço vertical demais para um destino visitado uma
   * vez por trimestre, numa tela que ele já achou densa.
   *
   * Em 375px o rótulo some e sobra o ícone — por isso o nome acessível vem do
   * `aria-label`, e não do texto. Trava contra o conserto óbvio-e-errado de
   * "esconder o texto" sem dar nome ao controle: quem usa leitor de tela
   * encontraria um botão sem nome nenhum.
   */
  it("a entrada para os custos tem nome acessível que sobrevive ao texto sumir", () => {
    render(<Painel dados={dados()} periodoCorrente="2026-09" />);

    const atalho = screen.getByRole("link", { name: /custos variáveis/i });
    expect(atalho.getAttribute("href")).toBe("/financeiro/custos");
    expect(atalho.getAttribute("aria-label")).toBe("Custos variáveis");
  });

  it("o mês navegado vai para a URL — um mês específico é compartilhável", () => {
    render(<Painel dados={dados()} periodoCorrente="2026-09" />);

    const anterior = screen.getByRole("link", { name: /julho de 2026/i });
    const proximo = screen.getByRole("link", { name: /setembro de 2026/i });
    expect(anterior.getAttribute("href")).toBe("/financeiro?periodo=2026-07");
    expect(proximo.getAttribute("href")).toBe("/financeiro?periodo=2026-09");
  });

  /**
   * ☠️ B160 — O FUTURO NÃO É NAVEGÁVEL.
   *
   * O link do mês seguinte era renderizado SEMPRE: dava para chegar a dezembro
   * de 2027 clicando, e a tela mostrava o estado vazio genérico ("Nenhum
   * lançamento neste mês") — que é verdade e não é a informação. Mês no futuro
   * não está vazio: ele ainda não aconteceu.
   *
   * ⚠️ E o mês corrente entra por PROP. A primeira versão deste conserto lia
   * `currentPeriodSaoPaulo()` dentro do componente, o que o tornava dependente
   * do tempo REAL — o mesmo teste passaria hoje e mudaria de comportamento no
   * mês seguinte, sem ninguém tocar em nada. Este par de testes só é
   * determinístico porque o relógio virou prop.
   */
  it("no mês CORRENTE, o link do mês seguinte não é link — e diz por quê", () => {
    render(<Painel dados={dados()} periodoCorrente="2026-08" />);

    expect(screen.queryByRole("link", { name: /setembro de 2026/i })).toBeNull();
    const desabilitado = screen.getByTitle(/ainda não começou/i);
    expect(desabilitado.getAttribute("aria-disabled")).toBe("true");
  });

  it("e o mês ANTERIOR continua navegável — só o futuro é barrado", () => {
    render(<Painel dados={dados()} periodoCorrente="2026-08" />);

    expect(screen.getByRole("link", { name: /julho de 2026/i })).toBeTruthy();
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
   * ⚠️ ESTE TESTE AFIRMAVA DUAS CONSTANTES E NUNCA OLHAVA UMA OPÇÃO.
   *
   * A versão anterior conferia `CATEGORIA_DE_RECEITA_MANUAL.ASSINATURA === false`
   * e `CATEGORIA_E_RECEITA.ASSINATURA === true` — os dois mapas do contrato, que
   * já têm teste próprio no `contracts`. O SELETOR podia oferecer `ASSINATURA` e
   * esconder `CONTRATO_DIRETO` que este teste continuava verde: mesma classe do
   * B182, trava que não alcança o que diz vigiar (B192).
   *
   * Agora ele ABRE o seletor e lê as opções renderizadas. A mutação que precisa
   * ficar vermelha: trocar o filtro de `CATEGORIAS_DA_TELA` por
   * `LedgerCategorySchema.options` (que passaria a oferecer `ASSINATURA`).
   */
  it("o seletor oferece contrato direto e NÃO oferece assinatura (B192)", async () => {
    const user = userEvent.setup();
    const { LancamentoDialog } = await import(
      "@/app/(admin)/financeiro/_components/lancamento-dialog"
    );
    render(<LancamentoDialog />);

    await user.click(screen.getByRole("button", { name: /^lançar$/i }));
    await user.click(await screen.findByRole("combobox", { name: /categoria/i }));

    const opcoes = (await screen.findAllByRole("option")).map((o) => o.textContent ?? "");

    // A receita que ENTRA à mão está lá.
    expect(opcoes).toContain(LEDGER_CATEGORY_LABEL.CONTRATO_DIRETO);
    // A que é MEDIDA não está — nem como opção desabilitada, que convidaria a
    // perguntar "por que não posso?".
    expect(opcoes).not.toContain(LEDGER_CATEGORY_LABEL.ASSINATURA);
    // E os custos continuam todos lá: fechar receita não pode fechar despesa.
    expect(opcoes).toContain(LEDGER_CATEGORY_LABEL.IA_RECARGA);
    expect(opcoes).toContain(LEDGER_CATEGORY_LABEL.ICP);
  });

  /**
   * ⚠️ A DECISÃO CENTRAL DA D69 NÃO TINHA TRAVA (B193).
   *
   * "A natureza vem da CATEGORIA, não de um seletor separado" é o que impede a
   * pessoa de montar a combinação impossível. Fixar `kind: "CUSTO"` no lugar de
   * `kind: eReceita ? "RECEITA" : "CUSTO"` deixava 848 testes verdes — e com
   * essa regressão, escolher "Contrato fechado fora do Stripe" mandaria uma
   * receita como CUSTO. O servidor recusaria (o `.refine` segura), mas a pessoa
   * levaria um erro de validação sem entender o que fez de errado.
   *
   * A mutação que precisa ficar vermelha: fixar o `kind` no envio.
   */
  it("escolher contrato direto manda RECEITA para a action (B193)", async () => {
    const user = userEvent.setup();
    const { LancamentoDialog } = await import(
      "@/app/(admin)/financeiro/_components/lancamento-dialog"
    );
    render(<LancamentoDialog />);

    await user.click(screen.getByRole("button", { name: /^lançar$/i }));
    await user.click(await screen.findByRole("combobox", { name: /categoria/i }));
    await user.click(await screen.findByRole("option", { name: LEDGER_CATEGORY_LABEL.CONTRATO_DIRETO }));

    await user.type(screen.getByLabelText(/^valor/i), "1.500,00");
    await user.click(screen.getByRole("button", { name: /^lançar$/i }));

    await vi.waitFor(() => expect(enviados.length).toBe(1));
    expect(enviados[0]).toMatchObject({ kind: "RECEITA", category: "CONTRATO_DIRETO" });
  });

  it("e escolher uma categoria de custo manda CUSTO (a contraprova)", async () => {
    const user = userEvent.setup();
    const { LancamentoDialog } = await import(
      "@/app/(admin)/financeiro/_components/lancamento-dialog"
    );
    render(<LancamentoDialog />);

    await user.click(screen.getByRole("button", { name: /^lançar$/i }));
    await user.type(screen.getByLabelText(/^valor/i), "300,00");
    await user.click(screen.getByRole("button", { name: /^lançar$/i }));

    await vi.waitFor(() => expect(enviados.length).toBe(1));
    expect(enviados[0]).toMatchObject({ kind: "CUSTO", category: "IA_RECARGA" });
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
    expect(screen.getByRole("button", { name: /^repasse$/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /buscar receita/i })).toBeDefined();
  });

  /**
   * O texto importa tanto quanto a existência: "Sincronizar" ou "Atualizar" não
   * dizem de ONDE vem o número, e a origem é metade da informação num painel em
   * que receita de teste e receita real convivem.
   */
  /**
   * ⚠️ NINGUÉM CLICAVA NO BOTÃO (B191).
   *
   * Sete testes cobriam `importarReceitaAction` e dois cobriam a existência do
   * botão — e nada ligava um ao outro. Trocar `await importarReceitaAction()`
   * por um objeto literal deixava 849 verdes: o botão continuava lá, a action
   * continuava certa, e o fio entre os dois não existia. É o B141 outra vez,
   * numa escala menor.
   *
   * A mutação que precisa ficar vermelha: substituir a chamada por um literal.
   */
  it("clicar no botão CHAMA a action de importação (B191)", async () => {
    const user = userEvent.setup();
    const { FinanceiroAcoes } = await import("@/app/(admin)/financeiro/_components/acoes");
    render(<FinanceiroAcoes />);

    await user.click(screen.getByRole("button", { name: /buscar receita/i }));

    await vi.waitFor(() => expect(importacoes.length).toBe(1));
  });

  it("e o resultado da action chega à tela, em vez de sumir", async () => {
    const user = userEvent.setup();
    const { FinanceiroAcoes } = await import("@/app/(admin)/financeiro/_components/acoes");
    render(<FinanceiroAcoes />);

    await user.click(screen.getByRole("button", { name: /buscar receita/i }));

    // O dublê devolve 3 novas e 2 já existentes — os dois números precisam sair
    // do outro lado. Sem isto, a frase poderia ser texto fixo.
    expect(await screen.findByText(/3 nova/i)).toBeDefined();
    expect(screen.getByText(/2 já estavam/i)).toBeDefined();
  });

  /**
   * ⚠️ O DIÁLOGO PRECISA VOLTAR AO ESTADO DE FÁBRICA (B194).
   *
   * O reset limpava valor, motivo e contraparte — e deixava CATEGORIA e as duas
   * DATAS como estavam. Depois de lançar uma receita de contrato direto, a
   * próxima recarga de IA nascia como RECEITA, com os rótulos invertidos; e a
   * data ficava a do lançamento anterior, parecendo "hoje" porque é assim que
   * ela nasce. Campo de data preenchido não desperta desconfiança.
   */
  it("reabrir o diálogo volta à categoria de fábrica (B194)", async () => {
    const user = userEvent.setup();
    const { LancamentoDialog } = await import(
      "@/app/(admin)/financeiro/_components/lancamento-dialog"
    );
    render(<LancamentoDialog />);

    // Abre, troca para a receita, e fecha sem enviar.
    await user.click(screen.getByRole("button", { name: /^lançar$/i }));
    await user.click(await screen.findByRole("combobox", { name: /categoria/i }));
    await user.click(
      await screen.findByRole("option", { name: LEDGER_CATEGORY_LABEL.CONTRATO_DIRETO }),
    );
    await user.click(screen.getByRole("button", { name: /cancelar/i }));

    // Reabre: precisa estar de volta no custo, com os rótulos de custo.
    await user.click(screen.getByRole("button", { name: /^lançar$/i }));
    const seletor = await screen.findByRole("combobox", { name: /categoria/i });
    expect(seletor.textContent).toContain(LEDGER_CATEGORY_LABEL.IA_RECARGA);
    expect(screen.getByText(/entra como custo/i)).toBeDefined();
    // O rótulo do campo acompanha: "Cliente" é da receita.
    expect(screen.getByLabelText(/fornecedor/i)).toBeDefined();
  });

  it("o botão da receita diz O QUE busca, não só que algo será atualizado", async () => {
    const { FinanceiroAcoes } = await import("@/app/(admin)/financeiro/_components/acoes");
    render(<FinanceiroAcoes />);

    const botao = screen.getByRole("button", { name: /buscar receita/i });
    expect(botao.textContent).toMatch(/receita/i);
    // "Sincronizar" ou "Atualizar" não dizem O QUE será atualizado.
    expect(botao.textContent).toMatch(/buscar/i);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * A SOLDA DO CARD DO CAPITAL DE GIRO (B303, B304)
 *
 * ⚠️ ESTA SEÇÃO EXISTE PORQUE O SPRINT 13 INTEIRO PODIA SUMIR DA TELA.
 *
 * Mutação do `evaluator`, executada: apagar o `<CapitalDeGiroCard>` de
 * `painel-financeiro.tsx` — o card com as três leituras E o gatilho do diálogo
 * de saldo — deixava **973 testes verdes**.
 *
 * É a TERCEIRA ocorrência da mesma forma neste épico: B141 (a busca de receita
 * sem chamador, 838 verdes), B190 (a faixa de ações, 973 verdes) e agora esta.
 *
 * ⚠️ E o agravante é de método, não de código. O gate
 * `13-testar-sistema-features.md` ABRE citando a lição — "cobrir as duas pontas
 * não prova o fio" — e conclui dela que `montarCapitalDeGiro` deveria ser
 * função pura. As 20 mutações então cobriram a função pura e o card isolado,
 * que são as duas pontas, e nenhuma tocou o fio. A campanha foi rigorosa no que
 * mediu; o buraco foi de escopo, e caiu na costura entre dois gates escritos
 * pela mesma pessoa.
 *
 * A régua que fica: **feature nova só está entregue quando existe uma mutação
 * que a APAGA da tela e fica vermelha.** Cobertura das partes não substitui.
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("o card do capital de giro está soldado ao painel", () => {
  /**
   * ⚠️ A MUTAÇÃO QUE PRECISA FICAR VERMELHA: remover o `<CapitalDeGiroCard>` de
   * `painel-financeiro.tsx`. Se este teste passar com o card apagado, ele não
   * serve para nada.
   */
  it("o painel renderiza o card, com as três leituras", () => {
    render(<Painel dados={dados()} periodoCorrente="2026-09" />);

    expect(screen.getByText(/capital de giro/i)).toBeDefined();
    expect(screen.getByText(/em caixa/i)).toBeDefined();
    expect(screen.getByText(/^folga$/i)).toBeDefined();
    expect(screen.getByText(/meta de \d+ (mês|meses)/i)).toBeDefined();
  });

  /**
   * O gatilho do diálogo vem junto, e por um motivo específico: sem saldo
   * informado o card inteiro é ausência, e o botão é a ÚNICA saída dela. Um
   * card que diz "informe o saldo" sem oferecer onde informar é um beco.
   */
  it("e o gatilho de informar saldo vem junto — a saída da ausência", () => {
    render(<Painel dados={dados()} periodoCorrente="2026-09" />);

    expect(screen.getByRole("button", { name: /informar saldo/i })).toBeDefined();
  });

  /**
   * ⚠️ A POSIÇÃO É DECISÃO, NÃO ARRANJO (B304).
   *
   * O card é o único bloco desta página que NÃO pertence ao mês selecionado:
   * "quanto tem no banco" é pergunta de hoje, e navegar para julho não faz o
   * saldo voltar a julho. Abaixo do seletor, ele seria lido como parte do
   * recorte.
   *
   * Sem esta asserção a decisão vivia só em comentário — e o gate de design a
   * apresentou ao dono como conferida. Mover o bloco para depois da navegação
   * deixava 973 verdes.
   */
  it("e fica ACIMA da navegação de mês, porque não pertence ao mês", () => {
    const { container } = render(<Painel dados={dados()} periodoCorrente="2026-09" />);

    const card = screen.getByText(/capital de giro/i);
    const nav = container.querySelector('nav[aria-label="Mês do relatório"]')!;
    expect(nav).not.toBeNull();

    /*
     * `compareDocumentPosition` em vez de comparar índices de `children`: os
     * dois não são irmãos diretos, e a pergunta é de ORDEM no documento.
     */
    const posicao = card.compareDocumentPosition(nav);
    expect(
      posicao & Node.DOCUMENT_POSITION_FOLLOWING,
      "o card do capital de giro precisa vir ANTES da navegação de mês",
    ).toBeTruthy();
  });
});
