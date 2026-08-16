import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ✅ TRAVA — A PÁGINA DO FINANCEIRO LIGA AS TRÊS AÇÕES (Sprint 9, 9.2 · 9.3 · 9.5).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * A QUINTA OCORRÊNCIA DA MESMA FORMA, E A PRIMEIRA QUE FICOU ABERTA
 *
 * *Feature só está entregue quando existe uma mutação que a APAGA da tela e
 * reprova.* Quatro vezes o defeito foi a LIGAÇÃO, não a peça: B141 (a busca de
 * receita sem chamador, 838 verdes), B190 (a faixa de ações, 973 verdes), B303
 * e B320 (a aba inteira em branco, 972 verdes). O B329 é a quinta, e ficou
 * aberta porque ninguém escreveu ESTE arquivo.
 *
 * `FinanceiroAcoes` existe justamente para dar um alvo renderizável — o
 * docblock dele diz isso com todas as letras. O alvo existia; faltava o teste.
 * Apagar
 *
 *     actions={<FinanceiroAcoes />}     →     (removido)
 *
 * de `financeiro/page.tsx` tirava as três escritas do painel — lançar, repassar
 * e importar receita — e deixava a suíte inteira verde.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ POR QUE ESTE ARQUIVO RENDERIZA O SERVER COMPONENT
 *
 * O irmão `timeline-pagina-liga.test.tsx` inspeciona as PROPS em vez de
 * renderizar, e explica por quê: montar um `ClientDetailData` completo traria
 * dezenas de campos alheios ao sprint. Aqui a conta é outra — o que precisa ser
 * provado é que os três BOTÕES chegam à tela, e prop nenhuma diz isso: elas
 * chegam dentro do slot `actions`, como JSX opaco. Um componente `async` É
 * awaitable: `render(await FinanceiroPage(...))` é o caminho direto, e é o que
 * o registro do B190 pede por extenso.
 *
 * O `Painel` é dublado porque ele é a tela inteira do mês e não tem nada a ver
 * com a pergunta daqui. Os três diálogos NÃO são dublados: são eles o objeto do
 * teste.
 */

const h = vi.hoisted(() => ({
  painel: { ok: true, data: {} } as {
    ok: boolean;
    data?: unknown;
    code?: string;
    error?: string;
  },
  periodoPedido: null as string | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

vi.mock("@/lib/actions/finance", async () => {
  const real = await vi.importActual<Record<string, unknown>>("@/lib/actions/finance");
  return {
    ...real,
    getPainelFinanceiro: async (periodo: string) => {
      h.periodoPedido = periodo;
      return h.painel;
    },
  };
});

/*
 * ⚠️ O `Painel` VAI FORA, e as AÇÕES ficam. Ele monta a barra de mês, os três
 * KPIs, os dois relatórios e as duas listas — nada disso responde "as escritas
 * chegam à tela?", e tudo isso quebraria este arquivo a cada mudança de layout.
 */
vi.mock("@/app/(admin)/financeiro/_components/painel-financeiro", () => ({
  Painel: () => <div data-testid="painel" />,
}));

const { default: FinanceiroPage } = await import("@/app/(admin)/financeiro/page");

afterEach(cleanup);
beforeEach(() => {
  h.painel = { ok: true, data: {} };
  h.periodoPedido = null;
});

const abrir = async (qs: Record<string, string> = {}) =>
  render(await FinanceiroPage({ searchParams: Promise.resolve(qs) }));

describe("a página do Financeiro põe as três escritas na tela", () => {
  /**
   * ☠️ A TRAVA DO B190 E DO B329. Remover `actions={<FinanceiroAcoes />}` da
   * página faz os três sumirem — e era isso que passava despercebido.
   */
  it("os três gatilhos de escrita existem", async () => {
    await abrir();

    expect(screen.getByRole("button", { name: /^lan[çc]ar$/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /repasse/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /buscar receita/i })).toBeDefined();
  });

  /**
   * ⚠️ B330(b) — A CONTAGEM DE AÇÕES DO CABEÇALHO É AFIRMADA.
   *
   * O B200 mediu o `<h1>` sendo desenhado POR CIMA do primeiro botão entre 640
   * e 668px, porque o slot `actions` do `PageHeader` é `shrink-0` e o título
   * não tem `min-w-0`. A causa mora num componente que seis telas usam; o que
   * cabe aqui é a rede: uma QUARTA ação chega vermelha neste teste em vez de
   * chegar em produção, e quem a acrescentar lê o porquê antes de seguir.
   */
  it("⚠️ e são TRÊS — a quarta ação reabre o B200 no cabeçalho", async () => {
    const { container } = await abrir();

    const cabecalho = container.querySelector("header") ?? container.firstElementChild!;
    const gatilhos = Array.from(cabecalho.querySelectorAll("button"));
    expect(gatilhos.length).toBe(3);
  });

  /**
   * ⚠️ E AS AÇÕES NÃO DEPENDEM DA LEITURA DAR CERTO. O painel do mês pode
   * falhar — banco fora do ar, período recusado — e as três escritas continuam
   * sendo o que a pessoa foi ali fazer. Amarrá-las ao `resultado.ok` deixaria a
   * tela sem saída justamente no dia ruim.
   */
  it("a leitura falhando não tira as ações da tela", async () => {
    h.painel = { ok: false, code: "internal", error: "Não foi possível montar o financeiro." };

    await abrir();

    expect(screen.getByRole("button", { name: /^lan[çc]ar$/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /repasse/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /buscar receita/i })).toBeDefined();
    /* E o erro aparece, em vez de a página fingir que montou. */
    expect(screen.getByRole("heading", { name: /não foi possível montar o financeiro/i })).toBeDefined();
  });

  /**
   * ⚠️ URL TORTA CAI NO MÊS CORRENTE, e isso é decisão declarada na página: o
   * pior desfeito de um link velho é ver o mês de hoje, não um cartão vermelho.
   * O comentário já prometia isso uma vez enquanto o código repassava a string
   * crua — este teste é o que impede a promessa de se soltar do código de novo.
   */
  it("período inválido na URL não vira tela de erro", async () => {
    await abrir({ periodo: "agosto" });

    expect(h.periodoPedido).toMatch(/^\d{4}-\d{2}$/);
    expect(h.periodoPedido).not.toBe("agosto");
  });

  it("e período válido é respeitado", async () => {
    await abrir({ periodo: "2026-03" });

    expect(h.periodoPedido).toBe("2026-03");
  });
});
