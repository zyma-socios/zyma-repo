import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ConsumoDeAssinaturasDoTenant } from "@/lib/business-data-access";

/**
 * O detalhe por tenant do consumo de assinaturas (feature 5.2, AC-5.2.7).
 *
 * O selo "perto do teto" é POR TENANT e responde a um gesto diferente do banner
 * global dos KPIs (ampliar o plano da clínica × subir o hard cap da
 * credencial) — os casos abaixo afirmam o texto de um e a AUSÊNCIA do texto do
 * outro, porque confundir os dois manda o dono ao gesto errado.
 *
 * ⚠️ O limiar esperado é calculado à mão (80% de 200 = 160), nunca chamando a
 * função de limiar do produto para gerar a fixture.
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const { DetalhePorTenant } = await import(
  "@/app/(admin)/financeiro/assinaturas/_components/detalhe-por-tenant"
);

afterEach(cleanup);

function linha(over: Partial<ConsumoDeAssinaturasDoTenant>): ConsumoDeAssinaturasDoTenant {
  return {
    tenantId: "org_a",
    nome: "Clínica Ipê",
    plano: "SOLO",
    assinaturas: 10,
    teto: 200,
    porExcecao: false,
    ...over,
  };
}

function montar(
  linhas: ConsumoDeAssinaturasDoTenant[],
  { ehPeriodoCorrente = true }: { ehPeriodoCorrente?: boolean } = {},
) {
  return render(
    <DetalhePorTenant
      resultado={{ ok: true, data: linhas }}
      periodoLabel="agosto de 2026"
      ehPeriodoCorrente={ehPeriodoCorrente}
    />,
  );
}

describe("o alerta por tenant (AC-5.2.7)", () => {
  it("tenant a 80% do PRÓPRIO teto ganha o selo 'perto do teto' @spec:icp-certillion:AC-5.2.7", () => {
    // 160/200 = exatamente 80%, à mão.
    montar([linha({ assinaturas: 160, teto: 200 })]);

    expect(screen.getByText("perto do teto")).toBeDefined();
    // ⚠️ É o alerta POR TENANT, não o global: o texto do banner da credencial
    // (AC-5.1.5) não aparece nesta tabela.
    expect(screen.queryByText(/credencial/i)).toBeNull();
    expect(screen.queryByText(/SIGNATURE_MONTHLY_HARD_CAP/)).toBeNull();
  });

  it("abaixo de 80% não há selo — alerta permanente deixa de alertar @spec:icp-certillion:AC-5.2.7", () => {
    // 159/200 < 80%.
    montar([linha({ assinaturas: 159, teto: 200 })]);
    expect(screen.queryByText("perto do teto")).toBeNull();
    expect(screen.queryByText("no teto")).toBeNull();
  });

  it("no teto (ou acima) o selo escala para 'no teto' @spec:icp-certillion:AC-5.2.7", () => {
    montar([linha({ assinaturas: 200, teto: 200 })]);
    expect(screen.getByText("no teto")).toBeDefined();
  });

  it("em período passado NÃO há selo: o teto exibido é a configuração de hoje @spec:icp-certillion:AC-5.2.7", () => {
    montar([linha({ assinaturas: 200, teto: 200 })], { ehPeriodoCorrente: false });
    expect(screen.queryByText("no teto")).toBeNull();
    expect(screen.queryByText("perto do teto")).toBeNull();
    // E a tabela diz o porquê, na descrição.
    expect(
      screen.getAllByText(/O teto exibido é a configuração de hoje/).length,
    ).toBeGreaterThan(0);
  });

  it("consumo com teto fail-closed (0) merece olhar — selo próprio", () => {
    montar([linha({ assinaturas: 3, teto: 0 })]);
    expect(screen.getByText("sem teto resolvido")).toBeDefined();
  });
});

describe("as colunas do detalhe", () => {
  it("teto vindo de exceção por tenant é marcado como exceção", () => {
    montar([linha({ teto: 50, porExcecao: true })]);
    const tabela = screen.getByRole("table");
    expect(within(tabela).getByText("50")).toBeDefined();
    expect(within(tabela).getByText(/· exceção/)).toBeDefined();
  });

  it("teto 'unlimited' aparece como 'sem teto', nunca como número inventado", () => {
    montar([linha({ teto: null })]);
    expect(screen.getByText("sem teto")).toBeDefined();
  });

  it("consumo e nome de cada clínica na tabela @spec:icp-certillion:AC-5.2.4", () => {
    montar([
      linha({ tenantId: "org_a", nome: "Clínica Ipê", assinaturas: 42 }),
      linha({ tenantId: "org_b", nome: "Clínica Aroeira", assinaturas: 7 }),
    ]);
    const tabela = screen.getByRole("table");
    expect(within(tabela).getByText("Clínica Ipê")).toBeDefined();
    expect(within(tabela).getByText("42")).toBeDefined();
    expect(within(tabela).getByText("Clínica Aroeira")).toBeDefined();
    expect(within(tabela).getByText("7")).toBeDefined();
  });
});

describe("os estados do widget (AC-5.2.3)", () => {
  it("período sem assinatura: estado vazio com texto próprio, sem tabela de zeros @spec:icp-certillion:AC-5.2.3", () => {
    montar([]);
    expect(
      screen.getByText(/Nenhuma clínica teve assinatura cobrada em agosto de 2026/),
    ).toBeDefined();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("erro fica no widget, com retry — sem linha inventada @spec:icp-certillion:AC-5.2.3", () => {
    render(
      <DetalhePorTenant
        resultado={{ ok: false, code: "internal", error: "Não foi possível carregar o consumo por cliente agora. Tente de novo." }}
        periodoLabel="agosto de 2026"
        ehPeriodoCorrente
      />,
    );
    // Ancorado no fim: casa o TÍTULO do alerta, não a mensagem da action
    // (que continua com "agora. Tente de novo.").
    expect(screen.getByText(/Não foi possível carregar o consumo por cliente$/)).toBeDefined();
    expect(screen.getByRole("button", { name: /tentar de novo/i })).toBeDefined();
    expect(screen.queryByRole("table")).toBeNull();
  });
});
