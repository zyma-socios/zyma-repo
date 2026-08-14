import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * A LISTA DE LANÇAMENTOS — o critério literal do dono (Sprint 9, 9.3 e 9.5).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * "TRÊS RECARGAS DE IA NO MESMO MÊS APARECEM COMO TRÊS LANÇAMENTOS COM MOTIVO
 * E DATA — NUNCA SOMADAS"
 *
 * Este é o único lugar onde esse critério pode ser provado. `montarRelatorio`
 * COLAPSA as três numa linha de `porCategoria` — corretamente, porque é um
 * agregado. Se um dia a lista for "simplificada" para exibir o agregado (a
 * refatoração mais natural do mundo: "os dois quadros mostram a mesma coisa"),
 * nenhum teste de aritmética ficaria vermelho e o pedido de 07/08 desapareceria
 * da tela sem sintoma.
 *
 * ⚠️ A action é DUBLADA. O que está sob teste é o que a lista DESENHA; a action
 * real depende de sessão e de banco, e é exercitada em `financeiro-acoes.test.ts`.
 */

const h = vi.hoisted(() => ({ chamadas: [] as unknown[] }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/lib/actions/finance", () => ({
  estornarLancamentoAction: async (input: unknown) => {
    h.chamadas.push(input);
    return { ok: true, data: { estornado: true } };
  },
}));

const { ListaDeLancamentos } = await import(
  "@/app/(admin)/financeiro/_components/lista-de-lancamentos"
);

afterEach(cleanup);

type Linha = Parameters<typeof ListaDeLancamentos>[0]["lancamentos"][number];

const lanc = (over: Partial<Linha> = {}): Linha =>
  ({
    id: `e_${Math.random().toString(36).slice(2)}`,
    kind: "CUSTO",
    category: "IA_RECARGA",
    amountCents: 50_000,
    currency: "BRL",
    description: null,
    supplier: null,
    source: "MANUAL",
    competenceDate: new Date("2026-08-15T00:00:00.000Z"),
    cashDate: new Date("2026-08-15T00:00:00.000Z"),
    voidedAt: null,
    voidReason: null,
    stripeMode: null,
    ...over,
  }) as Linha;

/** As linhas da lista, na ordem em que o DOM as tem. */
const linhas = (container: HTMLElement) => [...container.querySelectorAll("li")];

/* ═══════════════════════════════════════════════════════════════════════════
 * O PEDIDO DO DONO, LITERAL
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("três recargas de IA no mesmo mês", () => {
  const tres = [
    lanc({
      id: "e1",
      amountCents: 30_000,
      description: "Recarga inicial do mês",
      cashDate: new Date("2026-08-03T00:00:00.000Z"),
      competenceDate: new Date("2026-08-03T00:00:00.000Z"),
    }),
    lanc({
      id: "e2",
      amountCents: 45_000,
      description: "Estourou no meio do mês, demanda alta",
      cashDate: new Date("2026-08-17T00:00:00.000Z"),
      competenceDate: new Date("2026-08-17T00:00:00.000Z"),
    }),
    lanc({
      id: "e3",
      amountCents: 60_000,
      description: "Comprada em agosto para queimar em setembro",
      cashDate: new Date("2026-08-29T00:00:00.000Z"),
      competenceDate: new Date("2026-09-02T00:00:00.000Z"),
    }),
  ];

  it("são TRÊS linhas, nunca uma soma", () => {
    const { container } = render(<ListaDeLancamentos lancamentos={tres} />);

    expect(linhas(container)).toHaveLength(3);
    // E o valor somado (R$ 1.350,00) NÃO aparece em lugar nenhum: se aparecesse,
    // alguém teria trocado a lista pelo agregado.
    expect(screen.queryByText(/1\.350,00/)).toBeNull();
  });

  it("cada uma carrega o SEU motivo — é o que responde 'por que três vezes?'", () => {
    render(<ListaDeLancamentos lancamentos={tres} />);

    expect(screen.getByText("Recarga inicial do mês")).toBeDefined();
    expect(screen.getByText("Estourou no meio do mês, demanda alta")).toBeDefined();
    expect(screen.getByText("Comprada em agosto para queimar em setembro")).toBeDefined();
  });

  it("cada uma carrega a SUA data, e são datas diferentes", () => {
    const { container } = render(<ListaDeLancamentos lancamentos={tres} />);
    const [um, dois, tres_] = linhas(container);

    expect(within(um!).getByText(/pago em 03\/08\/2026/)).toBeDefined();
    expect(within(dois!).getByText(/pago em 17\/08\/2026/)).toBeDefined();
    expect(within(tres_!).getByText(/pago em 29\/08\/2026/)).toBeDefined();
  });

  it("e cada valor aparece inteiro, um por linha", () => {
    render(<ListaDeLancamentos lancamentos={tres} />);

    for (const v of [/300,00/, /450,00/, /600,00/]) {
      expect(screen.getByText(v)).toBeDefined();
    }
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * AS DUAS DATAS NA TELA
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("competência e caixa na linha", () => {
  /**
   * O caso do sprint inteiro: pagou em agosto, consumiu em setembro. A linha
   * precisa mostrar AS DUAS, senão quem lê o mês de agosto vê um custo que o
   * DRE de agosto não tem e não descobre por quê.
   */
  it("quando as datas DIFEREM, a linha mostra as duas", () => {
    render(
      <ListaDeLancamentos
        lancamentos={[
          lanc({
            cashDate: new Date("2026-08-29T00:00:00.000Z"),
            competenceDate: new Date("2026-09-02T00:00:00.000Z"),
          }),
        ]}
      />,
    );

    expect(screen.getByText(/pago em 29\/08\/2026/)).toBeDefined();
    expect(screen.getByText(/consumido em 02\/09\/2026/)).toBeDefined();
  });

  it("quando são iguais, a segunda não polui a linha", () => {
    render(<ListaDeLancamentos lancamentos={[lanc()]} />);

    expect(screen.getByText(/pago em 15\/08\/2026/)).toBeDefined();
    expect(screen.queryByText(/consumido em/)).toBeNull();
  });

  /**
   * ⚠️ A data é impressa em UTC, e isso está CERTO aqui: a janela do período
   * (`intervaloDoPeriodo`) também é UTC, e o formulário grava `T00:00:00.000Z`.
   * Formatar em São Paulo puxaria toda linha um dia para trás — que é
   * exatamente o defeito B132, aberto na lista de REPASSES.
   */
  it("o dia impresso é o dia gravado — sem deslocamento de fuso", () => {
    render(
      <ListaDeLancamentos lancamentos={[lanc({ cashDate: new Date("2026-08-01T00:00:00.000Z") })]} />,
    );
    expect(screen.getByText(/pago em 01\/08\/2026/)).toBeDefined();
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * RECEITA DE MODO DE TESTE — a obrigação da D68
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("o selo de modo de teste", () => {
  /**
   * "Painel financeiro mostrando receita de teste sem avisar é o pior tipo de
   * número errado — o que ninguém desconfia" (D68, textual).
   */
  it("receita vinda de fatura de TESTE é marcada como tal", () => {
    render(
      <ListaDeLancamentos
        lancamentos={[
          lanc({
            kind: "RECEITA",
            category: "ASSINATURA",
            source: "STRIPE",
            stripeMode: "test",
            amountCents: 12_900,
          }),
        ]}
      />,
    );

    expect(screen.getByText(/modo de teste/i)).toBeDefined();
    expect(screen.getByText(/do Stripe/i)).toBeDefined();
  });

  it("receita de modo real NÃO carrega o selo", () => {
    render(
      <ListaDeLancamentos
        lancamentos={[
          lanc({ kind: "RECEITA", category: "ASSINATURA", source: "STRIPE", stripeMode: "live" }),
        ]}
      />,
    );

    expect(screen.queryByText(/modo de teste/i)).toBeNull();
  });

  /**
   * ⚠️ O RAMO QUE FALHA FECHADO NÃO TINHA TRAVA — e é o ramo que importa.
   *
   * A primeira versão do selo perguntava `stripeMode === "test"`: avisava só
   * quando tinha CERTEZA. Campo nulo, ou valor que ninguém previu, passava
   * calado e a linha seguia exibindo "do Stripe" como se fosse dinheiro real.
   * O conserto inverteu a pergunta — `live` é o único valor que autoriza
   * silêncio —, mas os dois testes de então cobriam só `"test"` e `"live"`, os
   * dois casos em que a versão bugada também acertava.
   *
   * Ou seja: o conserto passou, e o defeito voltaria sem nada ficar vermelho.
   * Achado pela rerodada do gate de segurança (B175). Aviso que falha para o
   * lado silencioso é pior que aviso nenhum, porque cria confiança.
   */
  it("origem NÃO confirmada avisa, em vez de passar por dinheiro real", () => {
    for (const modo of [null, "", "sandbox", "LIVE", "desconhecido"]) {
      cleanup();
      render(
        <ListaDeLancamentos
          lancamentos={[
            lanc({
              kind: "RECEITA",
              category: "ASSINATURA",
              source: "STRIPE",
              stripeMode: modo as never,
              amountCents: 12_900,
            }),
          ]}
        />,
      );

      // Nenhum destes é `live`, e nenhum pode passar sem aviso.
      expect(screen.getByText(/origem não confirmada|modo de teste/i)).toBeDefined();
    }
  });

  it("receita entra com sinal de MAIS; custo com sinal de menos", () => {
    const { container } = render(
      <ListaDeLancamentos
        lancamentos={[
          lanc({ kind: "RECEITA", category: "ASSINATURA", source: "STRIPE", amountCents: 12_900 }),
          lanc({ kind: "CUSTO", amountCents: 5_000 }),
        ]}
      />,
    );
    const [receita, custo] = linhas(container);

    // O sinal está no TEXTO, não só na cor — mesma régua do resultado do card.
    expect(within(receita!).getByText(/\+/)).toBeDefined();
    expect(within(custo!).getByText(/−/)).toBeDefined();
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * ESTORNO — o que NÃO se apaga
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("lançamento estornado", () => {
  it("continua VISÍVEL, com o motivo do estorno à vista", () => {
    render(
      <ListaDeLancamentos
        lancamentos={[lanc({ voidedAt: new Date(), voidReason: "Valor digitado errado" })]}
      />,
    );

    expect(screen.getByText(/Estornado: Valor digitado errado/)).toBeDefined();
    expect(screen.getByText(/^estornado$/i)).toBeDefined();
  });

  it("aparece riscado — o desconto visual é o que separa do lançamento vivo", () => {
    const { container } = render(<ListaDeLancamentos lancamentos={[lanc({ voidedAt: new Date() })]} />);
    expect(container.innerHTML).toMatch(/line-through/);
  });

  it("não oferece estornar de novo", () => {
    render(<ListaDeLancamentos lancamentos={[lanc({ voidedAt: new Date() })]} />);
    expect(screen.queryByRole("button", { name: /estornar/i })).toBeNull();
  });

  /**
   * ⚠️ O QUE VEIO DO STRIPE NÃO SE ESTORNA AQUI. É reflexo de uma fatura paga;
   * estorná-lo faria o nosso relatório divergir do que foi cobrado, e o conserto
   * certo é no Stripe. Sem esta trava, um botão "padronizado" em toda linha
   * abriria esse caminho sem ninguém decidir.
   */
  it("lançamento do Stripe não oferece estorno pela tela", () => {
    render(
      <ListaDeLancamentos
        lancamentos={[lanc({ source: "STRIPE", kind: "RECEITA", category: "ASSINATURA" })]}
      />,
    );
    expect(screen.queryByRole("button", { name: /estornar/i })).toBeNull();
  });

  it("lançamento manual vivo oferece", () => {
    render(<ListaDeLancamentos lancamentos={[lanc()]} />);
    expect(screen.getByRole("button", { name: /estornar/i })).toBeDefined();
  });
});

describe("mês sem lançamento", () => {
  it("diz isso, em vez de mostrar uma lista vazia", () => {
    render(<ListaDeLancamentos lancamentos={[]} />);
    expect(screen.getByText(/nenhum lançamento neste mês/i)).toBeDefined();
  });
});

describe("vocabulário", () => {
  it("a categoria sai por RÓTULO, nunca pelo código do enum", () => {
    render(<ListaDeLancamentos lancamentos={[lanc({ category: "ICP_BRY" })]} />);

    expect(screen.getByText("Crédito de assinatura ICP (BRy)")).toBeDefined();
    expect(screen.queryByText("ICP_BRY")).toBeNull();
  });
});
