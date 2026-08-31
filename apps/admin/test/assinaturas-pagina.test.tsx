import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminActionResult } from "@/lib/actions/clients";
import type {
  ConsumoDeAssinaturasDoTenant,
  KpisDeAssinaturas,
} from "@/lib/business-data-access";

/**
 * A página de consumo de assinaturas LIGA os widgets (feature 5.2).
 *
 * É o arquivo-irmão do `financeiro-pagina-liga.test.tsx`, pela mesma razão
 * (B141/B190/B303/B329: a peça existir não prova a LIGAÇÃO): renderiza o
 * server component `async` com as actions dubladas e afirma o que chega à
 * tela — a hierarquia (AC-5.2.1), o período único (AC-5.2.2) e a independência
 * de falha entre os widgets (AC-5.2.3).
 */

const h = vi.hoisted(() => ({
  kpis: { ok: true, data: {} } as AdminActionResult<KpisDeAssinaturas>,
  porTenant: { ok: true, data: [] } as AdminActionResult<ConsumoDeAssinaturasDoTenant[]>,
  periodoDosKpis: null as unknown,
  periodoDoDetalhe: null as unknown,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));

vi.mock("@/lib/actions/signatures", () => ({
  getKpisDeAssinaturas: async (periodo: unknown) => {
    h.periodoDosKpis = periodo;
    return h.kpis;
  },
  getConsumoDeAssinaturasPorTenant: async (periodo: unknown) => {
    h.periodoDoDetalhe = periodo;
    return h.porTenant;
  },
}));

const { default: AssinaturasPage } = await import(
  "@/app/(admin)/financeiro/assinaturas/page"
);

afterEach(cleanup);
beforeEach(() => {
  h.kpis = {
    ok: true,
    data: { periodo: "2026-08", assinaturas: 12, bytesTransferidos: 0, linhasSemMedicao: 0 },
  };
  h.porTenant = {
    ok: true,
    data: [
      {
        tenantId: "org_a",
        nome: "Clínica Ipê",
        plano: "SOLO",
        assinaturas: 12,
        teto: 200,
        porExcecao: false,
      },
    ],
  };
  h.periodoDosKpis = null;
  h.periodoDoDetalhe = null;
});

const abrir = async (qs: Record<string, string> = {}) =>
  render(await AssinaturasPage({ searchParams: Promise.resolve(qs) }));

describe("hierarquia: KPIs antes do detalhe por tenant (AC-5.2.1)", () => {
  it("a ordem no documento é filtro → indicadores → consumo por cliente @spec:icp-certillion:AC-5.2.1", async () => {
    const { container } = await abrir();

    const indicadores = container.querySelector('section[aria-label^="Indicadores de"]');
    const detalhe = container.querySelector('section[aria-label^="Consumo por cliente"]');
    expect(indicadores).not.toBeNull();
    expect(detalhe).not.toBeNull();

    // KPIs vêm ANTES do detalhe — "quanto consumi e quanto vai custar" sem rolar.
    expect(
      indicadores!.compareDocumentPosition(detalhe!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // E os dois números da pergunta estão NA região de indicadores.
    expect(indicadores!.textContent).toMatch(/Assinaturas no período/);
    expect(indicadores!.textContent).toMatch(/Custo estimado/);
    expect(indicadores!.textContent).toMatch(/Faixa de preço/);
  });

  it("o filtro de período está no cabeçalho, acima de tudo @spec:icp-certillion:AC-5.2.1", async () => {
    const { container } = await abrir();
    const seletor = screen.getByRole("combobox");
    const indicadores = container.querySelector('section[aria-label^="Indicadores de"]');
    expect(
      seletor.compareDocumentPosition(indicadores!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

describe("o período é UM para todos os widgets (AC-5.2.2)", () => {
  it("o ?periodo= da URL chega IGUAL às duas leituras @spec:icp-certillion:AC-5.2.2", async () => {
    // Um mês passado dentro da janela do seletor (6 meses): o anterior ao corrente.
    const opcoes = (await import("@/lib/period")).periodosDisponiveis();
    const passado = opcoes[1]!;

    await abrir({ periodo: passado });

    expect(h.periodoDosKpis).toBe(passado);
    expect(h.periodoDoDetalhe).toBe(passado);
  });

  it("URL torta cai no mês corrente PARA OS DOIS — nenhum widget congela noutro período @spec:icp-certillion:AC-5.2.2", async () => {
    const corrente = (await import("@/lib/period")).currentPeriodSaoPaulo();

    await abrir({ periodo: "banana" });

    expect(h.periodoDosKpis).toBe(corrente);
    expect(h.periodoDoDetalhe).toBe(corrente);
    expect(h.periodoDosKpis).toBe(h.periodoDoDetalhe);
  });
});

describe("a falha de um widget não derruba os demais (AC-5.2.3)", () => {
  it("KPIs caídos, detalhe de pé @spec:icp-certillion:AC-5.2.3", async () => {
    h.kpis = { ok: false, code: "internal", error: "Leitura dos KPIs falhou." };

    await abrir();

    expect(screen.getByText(/Não foi possível carregar os indicadores/)).toBeDefined();
    // O detalhe continua inteiro — com a linha da clínica na tela.
    expect(screen.getByText("Clínica Ipê")).toBeDefined();
  });

  it("detalhe caído, KPIs de pé @spec:icp-certillion:AC-5.2.3", async () => {
    h.porTenant = { ok: false, code: "internal", error: "Leitura por tenant falhou." };

    await abrir();

    expect(screen.getByText(/Não foi possível carregar o consumo por cliente/)).toBeDefined();
    // Os KPIs continuam inteiros — a contagem está na tela.
    expect(screen.getByText("12")).toBeDefined();
  });
});
