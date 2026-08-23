import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { QuebraDeConsumo } from "@repo/contracts";

/**
 * ☠️ A DIFERENÇA ENTRE ESTIMADO E MEDIDO **É** A INFORMAÇÃO (sprint 7, feature
 * 7.2 — D116).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * A DOUTRINA É ANTERIOR A ESTE SPRINT, e até agora ela era aspiracional
 *
 * O `company-cost.ts` já dizia, com estas palavras: *"a DIFERENÇA entre eles é
 * que diz se a estimativa ainda serve"*. A frase existia desde o sprint 12 do
 * admin e não podia ser verdade — só existia UM dos dois lados. O `AiCallUsage`
 * do sprint 2 criou o outro.
 *
 * ⛔ Por isso o `AC-7.2.1` proíbe FUNDIR os dois, e o `AC-7.2.2` proíbe remover o
 * aviso do B244 "porque agora temos o medido". Os dois são a mesma regra vista
 * de dois lados: apagar qualquer uma das origens apaga a diferença, e a
 * diferença é o produto.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O QUE ESTE ARQUIVO NÃO COBRE
 *
 * A ORIGEM do estimado (o aviso do B244 em si) tem arquivo próprio —
 * `custo-origem-na-tela.test.tsx`, escrito no sprint 12 do admin. Aqui prova-se
 * que ele CONTINUA no ar depois da coluna nova, e não o conteúdo dele.
 */

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const { ApiCostBlock } = await import(
  "@/app/(admin)/clientes/[tenantId]/_components/api-cost-block"
);

afterEach(cleanup);

type Resultado = Parameters<typeof ApiCostBlock>[0]["current"];

function estimado(over: { total?: number; disponivel?: boolean; vemDaEnv?: boolean } = {}): Resultado {
  if (over.disponivel === false) {
    return { ok: true, data: { available: false, period: "2026-08", aiConsultsCount: 120 } } as Resultado;
  }
  return {
    ok: true,
    data: {
      available: true,
      period: "2026-08",
      aiConsultsCount: 120,
      avgCostCentsPerConsult: 85,
      estimatedTotalCents: over.total ?? 10_200,
      avgCostVemDaEnv: over.vemDaEnv ?? false,
    },
  } as Resultado;
}

function medido(over: Partial<QuebraDeConsumo> = {}): QuebraDeConsumo {
  return {
    chave: "t1",
    chamadas: 120,
    chamadasSemPreco: 0,
    custoMicros: 120_000_000, // R$ 120,00
    inputTokens: 10_000,
    outputTokens: 4_000,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    thinkingTokens: 0,
    ...over,
  };
}

describe("estimado e medido coexistem, com a diferença visível", () => {
  it("os dois rótulos aparecem, e NÃO se fundem @spec:AC-7.2.1", () => {
    render(<ApiCostBlock current={estimado()} previous={estimado()} medido={medido()} />);

    expect(screen.getAllByText(/estimado/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Medido por chamada/i)).toBeDefined();
  });

  /**
   * ☠️ O RÓTULO DIZ A FONTE, E ISSO É A ARMADILHA Nº 1 DO SPRINT.
   *
   * Depois deste sprint existem DOIS números chamados "Medido" no painel, com
   * aritméticas diferentes, e os DOIS estão certos:
   *
   *   · `/financeiro/custos` — recarga de IA ÷ consultas: conferência contra a
   *     FATURA;
   *   · aqui — soma de `AiCallUsage.costMicros`: ATRIBUIÇÃO por cliente.
   *
   * Rótulo idêntico para números que discordam é como nasce o bug de número
   * errado que não tem número errado: ninguém consegue nem formular o defeito.
   */
  it("🔴 o rótulo diz 'por chamada' — nunca 'Medido' solto @spec:AC-7.2.1", () => {
    render(<ApiCostBlock current={estimado()} previous={estimado()} medido={medido()} />);

    const rotulo = screen.getByText(/Medido por chamada/i);
    expect(rotulo.textContent).toMatch(/por chamada/i);
  });

  it("a DIFERENÇA é calculada e exibida @spec:AC-7.2.1", () => {
    // Estimado R$ 102,00 (10.200 centavos) × medido R$ 120,00 → +R$ 18,00.
    render(<ApiCostBlock current={estimado({ total: 10_200 })} previous={estimado()} medido={medido()} />);

    expect(screen.getByText(/Diferença contra o estimado/i)).toBeDefined();
    expect(screen.getByText(/\+R\$\s?18,00/)).toBeDefined();
  });

  /**
   * 🔴 O SINAL APARECE, e esconder é o jeito de a estimativa nunca ser
   * corrigida.
   *
   * Medido ABAIXO do estimado significa que a régua está cara, e isso vale
   * dinheiro exatamente igual ao caso contrário. A única razão de alguém
   * preferir esconder é que o número "para baixo" parece boa notícia. Está no
   * caso alternativo do critério de propósito.
   */
  it("🔴 diferença NEGATIVA aparece com o sinal @spec:AC-7.2.1", () => {
    // Estimado R$ 200,00 × medido R$ 120,00 → −R$ 80,00.
    render(<ApiCostBlock current={estimado({ total: 20_000 })} previous={estimado()} medido={medido()} />);

    expect(screen.getByText(/−R\$\s?80,00/)).toBeDefined();
    expect(screen.getByText(/abaixo da régua/i)).toBeDefined();
  });

  /**
   * 🔴 `AC-7.2.2` — a trava contra mim mesmo.
   *
   * "Agora temos o medido, o aviso de origem do estimado não precisa mais" é uma
   * frase que soa razoável e destrói a feature: sem saber se a estimativa vem de
   * uma REGRA ou do `.env`, uma diferença de 40% não diz se a régua está errada
   * ou se o mês foi atípico.
   */
  it("🔴 o aviso do B244 CONTINUA no ar depois da coluna nova @spec:AC-7.2.2", () => {
    render(
      <ApiCostBlock
        current={estimado({ vemDaEnv: true })}
        previous={estimado({ vemDaEnv: true })}
        medido={medido()}
      />,
    );

    expect(screen.getByText(/configuração do servidor/i)).toBeDefined();
    const link = screen.getByRole("link", { name: /custos/i });
    expect(link.getAttribute("href")).toBe("/financeiro/custos");
  });

  it("cliente SEM medição no período diz isso — e o estimado segue como está @spec:AC-7.2.3", () => {
    render(
      <ApiCostBlock
        current={estimado()}
        previous={estimado()}
        medido={medido({ chamadas: 0, custoMicros: 0 })}
      />,
    );

    expect(screen.getByText(/Sem medição no período/i)).toBeDefined();
    // ⛔ E NÃO "R$ 0,00", que afirmaria que a IA desta clínica foi de graça.
    expect(screen.queryByText(/Diferença contra o estimado/i)).toBeNull();
    // O estimado continua inteiro ao lado.
    expect(screen.getAllByText(/estimado/i).length).toBeGreaterThan(0);
  });

  it("clínica COM chamadas e SEM preço: indisponível, com os tokens medidos @spec:AC-7.2.3", () => {
    render(
      <ApiCostBlock
        current={estimado()}
        previous={estimado()}
        medido={medido({ chamadas: 7, chamadasSemPreco: 7, custoMicros: 0 })}
      />,
    );

    expect(screen.getByText("Indisponível")).toBeDefined();
    expect(screen.getByText(/nenhuma\s+com preço cadastrado/i)).toBeDefined();
  });

  /**
   * 🔴 ESTES TRÊS CASOS NASCERAM DO SENSOR MECÂNICO, e o do meio é o que importa.
   *
   * A campanha de mutação do gate `testar-sistema:features` derrubou o
   * `estado === "parcial"` e a suíte ficou VERDE: a marca de PISO sumia, e o
   * número — que é menor que a verdade, porque parte das chamadas não tinha
   * preço — passava a ser lido como TOTAL. É a mesma família do "R$ 0,00 com
   * cara de número", num lugar onde ninguém olha duas vezes.
   *
   * ⚠️ Os outros dois são concordância de número. Parecem cosméticos e são o
   * tamanho exato do que atravessa revisão: ninguém relê "1 chamadas ao modelo".
   */
  it("🔴 medição PARCIAL é marcada como piso, com a contagem @spec:AC-7.2.1", () => {
    render(
      <ApiCostBlock
        current={estimado()}
        previous={estimado()}
        medido={medido({ chamadas: 120, chamadasSemPreco: 8 })}
      />,
    );

    expect(screen.getByText(/piso: 8 sem preço cadastrado/i)).toBeDefined();
  });

  it("medição completa NÃO ganha a marca de piso @spec:AC-7.2.1", () => {
    render(<ApiCostBlock current={estimado()} previous={estimado()} medido={medido()} />);
    expect(screen.queryByText(/piso/i)).toBeNull();
  });

  it("o texto concorda em número — 1 chamada, 120 chamadas @spec:AC-7.2.1", () => {
    const { unmount } = render(
      <ApiCostBlock
        current={estimado()}
        previous={estimado()}
        medido={medido({ chamadas: 1 })}
      />,
    );
    expect(screen.getByText(/1 chamada ao modelo/)).toBeDefined();
    unmount();

    render(<ApiCostBlock current={estimado()} previous={estimado()} medido={medido()} />);
    expect(screen.getByText(/120 chamadas ao modelo/)).toBeDefined();
  });

  it("o texto de indisponível também concorda em número @spec:AC-7.2.3", () => {
    const { unmount } = render(
      <ApiCostBlock
        current={estimado()}
        previous={estimado()}
        medido={medido({ chamadas: 1, chamadasSemPreco: 1, custoMicros: 0 })}
      />,
    );
    expect(screen.getByText(/1 chamada medida/)).toBeDefined();
    unmount();

    render(
      <ApiCostBlock
        current={estimado()}
        previous={estimado()}
        medido={medido({ chamadas: 7, chamadasSemPreco: 7, custoMicros: 0 })}
      />,
    );
    expect(screen.getByText(/7 chamadas medidas/)).toBeDefined();
  });

  /**
   * 🔴 A DIFERENÇA EXATAMENTE ZERO É "+", NÃO "−".
   *
   * O sensor derrubou o `>= 0` para `> 0` e a suíte ficou verde: com medido
   * IGUAL ao estimado, a tela passava a imprimir "−R$ 0,00 — o medido está
   * abaixo da régua" sobre dois números idênticos. É o off-by-one de sempre, e
   * ele cai justamente no caso em que a estimativa está PERFEITA — o único em
   * que alguém poderia parar de mexer nela.
   */
  it("🔴 diferença ZERO não vira negativa @spec:AC-7.2.1", () => {
    // Estimado R$ 120,00 (12.000 centavos) × medido R$ 120,00 → exatamente 0.
    render(
      <ApiCostBlock current={estimado({ total: 12_000 })} previous={estimado()} medido={medido()} />,
    );

    expect(screen.getByText(/\+R\$\s?0,00/)).toBeDefined();
    expect(screen.queryByText(/abaixo da régua/i)).toBeNull();
    expect(screen.getByText(/acima da régua/i)).toBeDefined();
  });

  it("sem estimativa configurada, o medido fica e a diferença some @spec:AC-7.2.1", () => {
    render(
      <ApiCostBlock
        current={estimado({ disponivel: false })}
        previous={estimado({ disponivel: false })}
        medido={medido()}
      />,
    );

    expect(screen.getByText(/Sem estimativa configurada para comparar/i)).toBeDefined();
    // O medido não desaparece por falta do par: ele é medição de verdade.
    expect(screen.getByText(/Medido por chamada/i)).toBeDefined();
  });
});
