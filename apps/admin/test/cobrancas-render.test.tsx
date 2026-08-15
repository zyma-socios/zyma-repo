import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { classificarCobrancas, formatBRL, type CobrancaLinha } from "@repo/contracts";
import {
  AvisoDeDuplicataNoTopo,
  HistoricoDeCobrancaBloco,
} from "@/app/(admin)/clientes/[tenantId]/_components/cobrancas";
import type { HistoricoDeCobrancaDoCliente } from "@/lib/business-data-access";

/**
 * ✅ A TELA DO HISTÓRICO DE COBRANÇA (Sprint 14) — os critérios 1, 2, 3, 4, 12
 * e 13, medidos por RENDER.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE POR RENDER, E NÃO LENDO A FONTE
 *
 * Porque trava textual não é trava (B321): `expect(ler("cobrancas.tsx"))
 * .toContain("duplicada")` fica verde com a string no arquivo e o alerta nunca
 * chegando à tela. E porque a lição que dominou a sessão anterior é que feature
 * só está entregue quando existe uma mutação que a APAGA da tela e reprova —
 * quatro vezes seguidas (B141, B190, B303, B320) o defeito foi a ligação sem
 * dono, não a peça.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O CRITÉRIO QUE ESTE ARQUIVO EXISTE PARA DEFENDER É O 4
 *
 * *"Uma tentativa recusada, sozinha, NÃO dispara o alerta de duplicata."*
 *
 * Falhar nele significa mandar a pessoa do suporte estornar dinheiro que nunca
 * saiu — que a D73 classifica como pior que não alertar. Ele está medido dos
 * dois lados: a ausência do alerta E a presença da palavra que explica.
 */

afterEach(cleanup);

const T = (iso: string) => new Date(iso);

let seq = 0;
function linha(over: Partial<CobrancaLinha> = {}): CobrancaLinha {
  seq += 1;
  return {
    id: `tc_${seq}`,
    kind: "SUCESSO",
    amountCents: 24_900,
    currency: "brl",
    stripeInvoiceId: "in_agosto",
    stripeChargeId: null,
    periodStart: T("2026-08-01T00:00:00Z"),
    periodEnd: T("2026-09-01T00:00:00Z"),
    failureCode: null,
    failureMessage: null,
    ocorridoEm: T("2026-08-01T13:00:00Z"),
    ...over,
  };
}

/** Monta o histórico como a camada de dados o entrega — classificado. */
function historico(
  linhas: CobrancaLinha[],
  over: Partial<HistoricoDeCobrancaDoCliente> = {},
): HistoricoDeCobrancaDoCliente {
  return {
    ...classificarCobrancas(linhas),
    total: linhas.length,
    truncado: false,
    registroDesde: T("2026-08-15T03:00:00Z"),
    ...over,
  };
}

const texto = () => document.body.textContent ?? "";
const alertas = () => screen.queryAllByRole("alert");

/* ══════════════════════════════════════════════════════════════════════════
 * Critério 1 — a paga e a recusada aparecem AS DUAS, com quando, quanto e qual
 * fatura; e a recusada diz por quê, em português.
 * ══════════════════════════════════════════════════════════════════════════ */

describe("critério 1 — a paga e a recusada, as duas na tela", () => {
  const umaPagaUmaRecusada = () =>
    historico([
      linha({
        kind: "FALHA",
        failureCode: "insufficient_funds",
        ocorridoEm: T("2026-08-01T13:00:00Z"),
      }),
      linha({ kind: "SUCESSO", ocorridoEm: T("2026-08-01T14:00:00Z") }),
    ]);

  it("as DUAS linhas aparecem, com os dois rótulos", () => {
    render(<HistoricoDeCobrancaBloco historico={umaPagaUmaRecusada()} />);

    expect(screen.getByText("Paga")).toBeTruthy();
    expect(screen.getByText("Recusada")).toBeTruthy();
  });

  it("cada linha carrega o VALOR e a DATA ao lado — não só no topo do grupo", () => {
    render(<HistoricoDeCobrancaBloco historico={umaPagaUmaRecusada()} />);

    // Duas movimentações, dois valores e duas datas com hora.
    //
    // A regex em vez da string literal: `formatBRL` usa espaço NÃO SEPARÁVEL
    // (U+00A0) entre "R$" e o número, e o normalizador do testing-library o
    // converte em espaço comum antes de comparar — a igualdade literal falharia
    // por um caractere invisível, que é o pior tipo de teste vermelho.
    expect(screen.getAllByText(/^R\$\s249$/)).toHaveLength(2);
    expect(screen.getAllByText(/01\/08\/2026, \d{2}:\d{2}/)).toHaveLength(2);
  });

  it("a fatura aparece — é o que o cliente confere no extrato", () => {
    render(<HistoricoDeCobrancaBloco historico={umaPagaUmaRecusada()} />);

    expect(screen.getByText("in_agosto")).toBeTruthy();
  });

  /** ☠️ Critério 13: `card_declined` cru não é resposta a quem não é o dono. */
  it("a recusa aparece em PORTUGUÊS, com o código cru ao lado para escalar", () => {
    render(<HistoricoDeCobrancaBloco historico={umaPagaUmaRecusada()} />);

    expect(texto()).toContain("Saldo ou limite insuficiente no cartão.");
    expect(screen.getByText("insufficient_funds")).toBeTruthy();
  });

  it("código sem tradução aparece CRU e se declara sem tradução — nunca vira frase inventada", () => {
    render(
      <HistoricoDeCobrancaBloco
        historico={historico([linha({ kind: "FALHA", failureCode: "codigo_do_futuro" })])}
      />,
    );

    expect(texto()).toContain("sem tradução");
    expect(screen.getByText("codigo_do_futuro")).toBeTruthy();
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * Critério 2 — o agrupamento é a informação, e ele é dito em PALAVRAS
 * ══════════════════════════════════════════════════════════════════════════ */

describe("critério 2 — 'uma cobrança e N tentativas', escrito", () => {
  /**
   * ☠️ Agrupamento que só existe visualmente não chega a quem usa leitor de
   * tela — e obriga quem enxerga a CONTAR linhas, que é exatamente o trabalho
   * que este sprint existe para tirar do suporte.
   */
  it("uma paga e duas recusadas da mesma fatura: a frase conta, sem ninguém contar", () => {
    render(
      <HistoricoDeCobrancaBloco
        historico={historico([
          linha({ kind: "FALHA", failureCode: "card_declined" }),
          linha({ kind: "FALHA", failureCode: "card_declined" }),
          linha({ kind: "SUCESSO" }),
        ])}
      />,
    );

    expect(texto()).toMatch(/Houve UMA cobrança e 3 tentativas/);
    expect(texto()).toMatch(/2 foram recusadas/);
  });

  it("e diz o que acontece com a autorização recusada — a pergunta seguinte do cliente", () => {
    render(
      <HistoricoDeCobrancaBloco
        historico={historico([
          linha({ kind: "FALHA", failureCode: "card_declined" }),
          linha({ kind: "SUCESSO" }),
        ])}
      />,
    );

    expect(texto()).toMatch(/cai sozinha do extrato/);
  });

  it("as linhas da MESMA fatura ficam no MESMO grupo do DOM", () => {
    render(
      <HistoricoDeCobrancaBloco
        historico={historico([
          linha({ kind: "FALHA", failureCode: "card_declined" }),
          linha({ kind: "SUCESSO" }),
        ])}
      />,
    );

    const grupo = screen.getByText("in_agosto").closest("li")!;
    expect(within(grupo).getByText("Paga")).toBeTruthy();
    expect(within(grupo).getByText("Recusada")).toBeTruthy();
  });

  it("faturas diferentes ficam em grupos diferentes", () => {
    render(
      <HistoricoDeCobrancaBloco
        historico={historico([
          linha({ stripeInvoiceId: "in_julho", ocorridoEm: T("2026-07-01T13:00:00Z") }),
          linha({ stripeInvoiceId: "in_agosto" }),
        ])}
      />,
    );

    const julho = screen.getByText("in_julho").closest("li")!;
    expect(within(julho).queryByText("in_agosto")).toBeNull();
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * A FRASE DE RESUMO, RAMO A RAMO — achado 🔵 A3 do `evaluator` (15/08/2026)
 *
 * `resumoDoGrupo` tem cinco ramos e só um estava travado. A mutação do
 * evaluator — trocar `g.sucessos >= 2` por `>= 3` no primeiro ramo — passou nas
 * 1080: a fatura paga DUAS vezes caía no último ramo e passava a dizer *"Só há
 * estorno registrado aqui"*, que é uma frase falsa sobre dinheiro, na tela que
 * responde uma disputa de dinheiro.
 *
 * O alerta continuava acendendo (o classificador é outro código), então nenhum
 * critério caía — e era exatamente por isso que ninguém veria.
 * ══════════════════════════════════════════════════════════════════════════ */

describe("a frase de resumo cobre os cinco ramos", () => {
  const frase = (linhas: CobrancaLinha[]) => {
    render(<HistoricoDeCobrancaBloco historico={historico(linhas)} />);
    return texto();
  };

  /** ☠️ A mutação A3 do evaluator: `>= 2` virando `>= 3`. */
  it("DUAS pagas na mesma fatura: a frase diz que foi paga duas vezes", () => {
    const t = frase([
      linha({ kind: "SUCESSO", ocorridoEm: T("2026-08-01T13:00:00Z") }),
      linha({ kind: "SUCESSO", ocorridoEm: T("2026-08-01T13:02:00Z") }),
    ]);

    expect(t).toMatch(/Esta fatura foi paga 2 vezes/);
    expect(t, "caiu no ramo do estorno solto").not.toMatch(/Só há estorno registrado/);
  });

  it("uma paga sem falha: aprovada na primeira tentativa", () => {
    expect(frase([linha({ kind: "SUCESSO" })])).toMatch(/aprovada na primeira tentativa/);
  });

  it("uma paga com falhas: uma cobrança e N tentativas", () => {
    const t = frase([
      linha({ kind: "FALHA", failureCode: "card_declined" }),
      linha({ kind: "SUCESSO" }),
    ]);

    expect(t).toMatch(/Houve UMA cobrança e 2 tentativas/);
  });

  it("só falhas: nenhum valor debitado", () => {
    expect(frase([linha({ kind: "FALHA", failureCode: "card_declined" })])).toMatch(
      /NENHUM valor foi debitado/,
    );
  });

  /** O ramo que a mutação sequestrava — ele existe e tem caso próprio. */
  it("só estorno no grupo: a cobrança original é anterior ao início do registro", () => {
    const t = frase([linha({ kind: "ESTORNO", stripeInvoiceId: "in_antiga" })]);

    expect(t).toMatch(/Só há estorno registrado aqui/);
  });

  it("o estorno é contado na frase de qualquer ramo", () => {
    const t = frase([
      linha({ kind: "SUCESSO", ocorridoEm: T("2026-08-01T13:00:00Z") }),
      linha({ kind: "ESTORNO", ocorridoEm: T("2026-08-03T13:00:00Z") }),
    ]);

    expect(t).toMatch(/Um estorno foi registrado/);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * Critérios 3 e 4 — o alerta, e a ausência dele
 * ══════════════════════════════════════════════════════════════════════════ */

describe("critério 3 — a duplicata SALTA, com palavra e tratamento próprios", () => {
  const duplicada = () =>
    historico([
      linha({ kind: "SUCESSO", ocorridoEm: T("2026-08-01T13:00:00Z") }),
      linha({ kind: "SUCESSO", ocorridoEm: T("2026-08-01T13:02:00Z") }),
    ]);

  it("o alerta existe, e usa a palavra DUPLICADA", () => {
    render(<HistoricoDeCobrancaBloco historico={duplicada()} />);

    const alerta = alertas();
    expect(alerta).toHaveLength(1);
    expect(alerta[0]!.textContent).toMatch(/duplicada/i);
  });

  it("o alerta manda ESTORNAR e diz quanto saiu", () => {
    render(<HistoricoDeCobrancaBloco historico={duplicada()} />);

    expect(texto()).toMatch(/estorne/i);
    expect(texto()).toContain(formatBRL(49_800));
  });

  /**
   * ☠️ Mata a mutação `<Alert>` → `<Alert variant="destructive">` virar o
   * mesmo tratamento da tentativa recusada. A distinção VISUAL é acceptance
   * criterion: as duas leituras levam a ações opostas.
   */
  it("o tratamento visual da duplicata é o de PERIGO — diferente do da recusada", () => {
    render(<HistoricoDeCobrancaBloco historico={duplicada()} />);
    const classeDoAlerta = alertas()[0]!.className;

    cleanup();
    render(
      <HistoricoDeCobrancaBloco
        historico={historico([linha({ kind: "FALHA", failureCode: "card_declined" })])}
      />,
    );
    const badgeDaRecusada = screen.getByText("Recusada").className;

    expect(classeDoAlerta).toMatch(/danger/);
    expect(badgeDaRecusada).not.toMatch(/danger/);
  });

  it("o alerta do topo aparece em QUALQUER aba, com caminho para o histórico", () => {
    render(<AvisoDeDuplicataNoTopo historico={duplicada()} />);

    expect(alertas()).toHaveLength(1);
    expect(screen.getByRole("link").getAttribute("href")).toBe("?tab=historico");
  });
});

describe("⚠️ critério 4 — tentativa recusada SOZINHA não vira alerta de duplicata", () => {
  const soRecusada = () =>
    historico([linha({ kind: "FALHA", failureCode: "card_declined", stripeInvoiceId: "in_x" })]);

  /**
   * ☠️ O teste mais importante da tela. Um alerta aqui faria o suporte devolver
   * dinheiro que nunca saiu.
   */
  it("nenhum alerta na tela", () => {
    render(<HistoricoDeCobrancaBloco historico={soRecusada()} />);

    expect(alertas()).toEqual([]);
    expect(texto()).not.toMatch(/duplicada/i);
  });

  it("nem no aviso do topo", () => {
    render(<AvisoDeDuplicataNoTopo historico={soRecusada()} />);

    expect(alertas()).toEqual([]);
  });

  it("e a tela diz, com todas as letras, que NENHUM valor foi debitado", () => {
    render(<HistoricoDeCobrancaBloco historico={soRecusada()} />);

    expect(texto()).toMatch(/NENHUM valor foi debitado/);
  });

  it("duas recusadas em faturas distintas também não alertam", () => {
    render(
      <HistoricoDeCobrancaBloco
        historico={historico([
          linha({ kind: "FALHA", stripeInvoiceId: "in_a", failureCode: "card_declined" }),
          linha({ kind: "FALHA", stripeInvoiceId: "in_b", failureCode: "card_declined" }),
        ])}
      />,
    );

    expect(alertas()).toEqual([]);
  });
});

describe("a duplicata JÁ ESTORNADA muda de palavra (D74)", () => {
  const estornada = () =>
    historico([
      linha({ kind: "SUCESSO", ocorridoEm: T("2026-08-01T13:00:00Z") }),
      linha({ kind: "SUCESSO", ocorridoEm: T("2026-08-01T13:02:00Z") }),
      linha({ kind: "ESTORNO", ocorridoEm: T("2026-08-03T13:00:00Z") }),
    ]);

  /** ☠️ Continuar mandando estornar aqui faz o suporte devolver duas vezes. */
  it("não manda estornar — manda NÃO estornar de novo", () => {
    render(<HistoricoDeCobrancaBloco historico={estornada()} />);

    expect(texto()).toMatch(/Não estorne de novo/);
    expect(texto()).not.toMatch(/estorne o excedente/i);
  });

  it("continua aparecendo, com os dois números (o que saiu e o que voltou)", () => {
    render(<HistoricoDeCobrancaBloco historico={estornada()} />);

    expect(texto()).toMatch(/duplicada/i);
    expect(texto()).toContain(formatBRL(49_800));
    expect(texto()).toContain(formatBRL(24_900));
  });

  it("e some do aviso do topo, que é reservado ao que ainda exige ação", () => {
    render(<AvisoDeDuplicataNoTopo historico={estornada()} />);

    expect(alertas()).toEqual([]);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * Critério 12 — a lista vazia NÃO pode calar
 * ══════════════════════════════════════════════════════════════════════════ */

describe("critério 12 — lista vazia diz DESDE QUANDO o registro existe", () => {
  /**
   * ☠️ Em produção, no primeiro dia, TODA lista estará vazia por construção.
   * Sem esta frase, a tela responde "nunca foi cobrado" — e o suporte repete
   * isso ao cliente.
   */
  it("vazia com data: a data aparece", () => {
    render(<HistoricoDeCobrancaBloco historico={historico([])} />);

    expect(texto()).toContain("15/08/2026");
    expect(texto()).toMatch(/ausência aqui não quer dizer que não houve cobrança/i);
  });

  it("vazia SEM data conhecida: a tela diz que não sabe, em vez de inventar um dia", () => {
    render(
      <HistoricoDeCobrancaBloco historico={historico([], { registroDesde: null })} />,
    );

    expect(texto()).toMatch(/Não foi possível determinar desde quando/);
    expect(texto()).toMatch(/confira no Stripe/i);
  });

  /** A frase vale também com lista CHEIA: o corte existe nos dois casos. */
  it("com movimentações, a data continua na tela", () => {
    render(<HistoricoDeCobrancaBloco historico={historico([linha()])} />);

    expect(texto()).toContain("15/08/2026");
  });

  it("falha de leitura NÃO vira lista vazia — ela se declara falha", () => {
    render(<HistoricoDeCobrancaBloco historico={null} />);

    expect(texto()).toMatch(/Não foi possível carregar o histórico de cobrança/);
    expect(texto()).not.toMatch(/Nenhuma cobrança registrada/);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * O teto FALA (DIV9)
 * ══════════════════════════════════════════════════════════════════════════ */

describe("o teto de leitura não é silencioso", () => {
  it("quando corta, a tela diz — e avisa que a detecção só enxerga o que está aqui", () => {
    render(
      <HistoricoDeCobrancaBloco
        historico={historico([linha()], { total: 340, truncado: true })}
      />,
    );

    expect(texto()).toContain("340");
    expect(texto()).toMatch(/detecção de duplicata só enxerga o que está aqui/);
  });

  it("quando não corta, não há aviso de corte", () => {
    render(<HistoricoDeCobrancaBloco historico={historico([linha()])} />);

    expect(texto()).not.toMatch(/mais recentes de/);
  });
});
