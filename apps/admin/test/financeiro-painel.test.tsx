import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { montarRelatorio, type LancamentoParaRelatorio } from "@repo/contracts";
import { RelatorioCard } from "@/app/(admin)/financeiro/_components/relatorio-card";

/**
 * A tela do financeiro (Sprint 9, feature 9.5).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE ARQUIVO NASCE JUNTO COM A TELA
 *
 * Duas telas deste painel foram entregues sem nenhum teste de render, e as duas
 * cobraram: o `<li>` dentro de `<li>` do breadcrumb passou por tsc, eslint,
 * build e 700 testes, e o beco cego da linha do tempo foi dado como consertado
 * sem ter sido — porque não havia o que ficar vermelho.
 *
 * Aqui o dinheiro é o conteúdo. Uma ressalva que não aparece faz o total mentir
 * por omissão, e o número sai plausível: ninguém desconfia.
 */

afterEach(cleanup);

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

const renderizar = (lancamentos: LancamentoParaRelatorio[]) =>
  render(
    <RelatorioCard
      titulo="Caixa (DFC)"
      pergunta="Sobrou dinheiro este mês?"
      explicacao="Conta pela data em que o dinheiro entrou ou saiu."
      relatorio={montarRelatorio(lancamentos, "2026-08", "caixa")}
    />,
  );

describe("o relatório na tela", () => {
  /**
   * ⚠️ A ressalva do ESTORNO não é enfeite: sem ela o total muda entre duas
   * aberturas da tela sem explicação — a diferença entre um número que caiu e
   * um número que caiu POR UM MOTIVO.
   */
  it("DIZ quando há lançamento estornado fora da conta", () => {
    renderizar([lanc(), lanc({ voidedAt: new Date() })]);

    expect(screen.getByText(/estornado\(s\) neste período não entram no total/i)).toBeDefined();
  });

  it("e não polui a tela quando não há estorno nenhum", () => {
    renderizar([lanc()]);

    expect(screen.queryByText(/estornado\(s\)/i)).toBeNull();
  });

  /**
   * ⚠️ A ressalva da MOEDA é a mais importante da tela. Somar moedas diferentes
   * é a mentira mais silenciosa que um relatório financeiro conta, porque o
   * número sai plausível. Se algo ficou de fora, quem lê precisa saber ANTES de
   * usar o total — e por isso ela é a única marcada como grave.
   */
  it("AVISA quando o total está incompleto por moeda", () => {
    renderizar([lanc(), lanc({ currency: "USD" })]);

    expect(screen.getByText(/ficaram de FORA — o total está incompleto/i)).toBeDefined();
  });

  /**
   * O sinal do resultado precisa estar no TEXTO, não só na cor: quem não
   * distingue verde de vermelho lê "sobrou" ou "faltou", e num relatório
   * financeiro essa é a informação que importa de longe (WCAG 1.4.1).
   */
  it("o resultado diz 'faltou' quando é negativo, não só pinta de vermelho", () => {
    renderizar([lanc({ amountCents: 40_000 })]);

    expect(screen.getByText("faltou")).toBeDefined();
    expect(screen.queryByText("sobrou")).toBeNull();
  });

  it("e diz 'sobrou' quando é positivo", () => {
    renderizar([lanc({ kind: "RECEITA", category: "ASSINATURA", amountCents: 90_000 })]);

    expect(screen.getByText("sobrou")).toBeDefined();
  });

  it("a categoria aparece por RÓTULO, nunca pelo código do enum", () => {
    // `IA_RECARGA` na tela seria vocabulário de banco vazando para quem lê.
    renderizar([lanc()]);

    expect(screen.getByText("Recarga de crédito de IA")).toBeDefined();
    expect(screen.queryByText("IA_RECARGA")).toBeNull();
  });

  it("mês sem lançamento diz isso, em vez de mostrar um quadro vazio", () => {
    renderizar([]);

    expect(screen.getByText(/nenhum lançamento neste mês/i)).toBeDefined();
  });
});
