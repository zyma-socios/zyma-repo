import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { KpisDeAssinaturas } from "@/lib/business-data-access";

/**
 * Os KPIs do consumo de assinaturas (SPEC-ICP-CERTILLION, feature 5.2).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ OS ESPERADOS SÃO LITERAIS CALCULADOS À MÃO a partir da tabela da proposta
 * (SPEC, `contexto_do_fornecedor.preco`) — nunca chamando as funções de
 * `@repo/contracts` para produzir o esperado (regra da fixture independente,
 * B388/B402): 120 assinaturas na Flex custam 120 × R$0,33 = R$ 39,60, e para a
 * Essencial faltam 1.000 − 120 = 880.
 *
 * ⚠️ Os casos exercitam o COMPONENTE DE PRODUÇÃO (`KpisDeConsumo`), com o
 * resultado da action como fixture — a pergunta de controle do AGENTS.md.
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const { KpisDeConsumo } = await import(
  "@/app/(admin)/financeiro/assinaturas/_components/kpis-de-consumo"
);

afterEach(cleanup);

function kpis(over: Partial<KpisDeAssinaturas> = {}): KpisDeAssinaturas {
  return {
    periodo: "2026-08",
    assinaturas: 0,
    bytesTransferidos: 0,
    linhasSemMedicao: 0,
    ...over,
  };
}

function montar(
  data: KpisDeAssinaturas,
  {
    ehPeriodoCorrente = true,
    hardCap = 200,
  }: { ehPeriodoCorrente?: boolean; hardCap?: number } = {},
) {
  return render(
    <KpisDeConsumo
      resultado={{ ok: true, data }}
      periodoLabel="agosto de 2026"
      ehPeriodoCorrente={ehPeriodoCorrente}
      hardCap={hardCap}
    />,
  );
}

describe("período sem assinatura: estado vazio com texto próprio", () => {
  it("diz 'sem consumo' em texto próprio e NUNCA um custo em reais @spec:icp-certillion:AC-5.2.3", () => {
    montar(kpis());

    expect(screen.getByText("Sem consumo")).toBeDefined();
    expect(screen.getByText(/Nenhuma assinatura ICP-Brasil cobrada em agosto de 2026/)).toBeDefined();
    expect(screen.getByText(/não há custo a estimar/i)).toBeDefined();
    // ⛔ Zero inventado: nenhum número de dinheiro num mês sem assinatura.
    expect(screen.queryByText(/R\$/)).toBeNull();
  });

  it("sem consumo a faixa não é inventada — a tela diz por quê @spec:icp-certillion:AC-5.2.3", () => {
    montar(kpis());
    expect(screen.getByText(/sem consumo, sem faixa/i)).toBeDefined();
  });
});

describe("com consumo: custo estimado, faixa e distância", () => {
  it("todo número de custo é ESTIMATIVA, com a data da proposta ao lado @spec:icp-certillion:AC-5.2.6", () => {
    montar(kpis({ assinaturas: 120 }));

    // O valor: 120 × R$0,33 = R$ 39,60 (à mão, da proposta).
    expect(screen.getByText(/R\$\s?39,60/)).toBeDefined();
    // O rótulo de estimativa E a data da proposta, na mesma frase do número.
    const rotulo = screen.getByText(/Estimativa \(proposta de agosto\/2026\)/);
    expect(rotulo.textContent).toMatch(/120 equivalentes × R\$\s?0,33 na faixa Flex/);
    expect(rotulo.textContent).toMatch(/A fatura real pode divergir/);
  });

  it("faixa atual e distância para a próxima exibidas @spec:icp-certillion:AC-5.2.5", () => {
    montar(kpis({ assinaturas: 120 }));

    expect(screen.getByText(/Flex · R\$\s?0,33/)).toBeDefined();
    // 1.000 − 120 = 880, à mão.
    expect(screen.getByText(/Faltam 880 para a faixa Essencial \(R\$\s?0,22\/assinatura\)/)).toBeDefined();
  });

  it("na última faixa a tela diz que não há próxima, em vez de inventar @spec:icp-certillion:AC-5.2.5", () => {
    montar(kpis({ assinaturas: 30_000 }));
    expect(screen.getByText(/Última faixa da tabela da proposta/)).toBeDefined();
  });

  it("a contagem é apresentada como soma direta do banco @spec:icp-certillion:AC-5.2.4", () => {
    montar(kpis({ assinaturas: 120 }));
    expect(screen.getByText("120")).toBeDefined();
    expect(screen.getByText(/Soma direta do banco no instante da exibição/)).toBeDefined();
    // E o que se conta está dito: ato cobrado, não status.
    expect(screen.getByText(/Atos cobrados — inclui tentativa com erro que já foi paga/)).toBeDefined();
  });
});

describe("a transferência contra a franquia de 200 KB", () => {
  it("excedente vira assinatura equivalente e ENTRA no custo estimado", () => {
    // 10 assinaturas: franquia = 10 × 204.800 = 2.048.000 bytes. Transferido
    // 2 MB a mais (2 × 1.048.576) → 12 equivalentes → 12 × R$0,33 = R$ 3,96.
    montar(kpis({ assinaturas: 10, bytesTransferidos: 2_048_000 + 2_097_152 }));

    expect(screen.getByText(/R\$\s?3,96/)).toBeDefined();
    expect(screen.getByText(/\+2 assinaturas equivalentes/)).toBeDefined();
  });

  it("linha cobrada sem medição faz a transferência virar PISO, dito na tela", () => {
    montar(kpis({ assinaturas: 5, bytesTransferidos: 100_000, linhasSemMedicao: 2 }));
    expect(screen.getByText(/Piso — 2 de 5 cobradas sem medição de transferência/)).toBeDefined();
  });

  it("dentro da franquia a tela diz o que está incluso, sem alarme", () => {
    montar(kpis({ assinaturas: 3, bytesTransferidos: 3 * 204_800 }));
    expect(screen.getByText(/Dentro da franquia de 200 KB por assinatura/)).toBeDefined();
    expect(screen.queryByText(/Piso/)).toBeNull();
  });
});

describe("o banner do disjuntor global (80% do hard cap)", () => {
  it("aparece no período corrente quando o consumo cruza 80%", () => {
    // 160/200: 160×5 = 800 ≥ 200×4 = 800 — exatamente o limiar.
    montar(kpis({ assinaturas: 160 }), { hardCap: 200 });
    expect(screen.getByText(/perto do teto da credencial/i)).toBeDefined();
    expect(screen.getByText(/recusadas para todas as/)).toBeDefined();
  });

  it("NÃO aparece abaixo do limiar (159/200)", () => {
    montar(kpis({ assinaturas: 159 }), { hardCap: 200 });
    expect(screen.queryByText(/perto do teto da credencial/i)).toBeNull();
  });

  it("NÃO aparece em período passado — o cruzamento é história, não risco de agora", () => {
    montar(kpis({ assinaturas: 200 }), { hardCap: 200, ehPeriodoCorrente: false });
    expect(screen.queryByText(/perto do teto da credencial/i)).toBeNull();
  });
});

describe("erro do widget fica no widget", () => {
  it("erro mostra a mensagem e um caminho de retry — nenhum número inventado @spec:icp-certillion:AC-5.2.3", () => {
    render(
      <KpisDeConsumo
        resultado={{ ok: false, code: "internal", error: "Não foi possível carregar o consumo de assinaturas agora. Tente de novo." }}
        periodoLabel="agosto de 2026"
        ehPeriodoCorrente
        hardCap={200}
      />,
    );

    expect(screen.getByText(/Não foi possível carregar os indicadores/)).toBeDefined();
    expect(screen.getByRole("button", { name: /tentar de novo/i })).toBeDefined();
    expect(screen.queryByText(/R\$/)).toBeNull();
  });
});
