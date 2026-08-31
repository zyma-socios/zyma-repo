import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * "0,85 DE ONDE?" — A PERGUNTA QUE ABRIU O SPRINT 12, NAS DUAS TELAS ONDE ELA
 * FOI FEITA (B244).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O DOCBLOCK AFIRMAVA UMA OBRIGAÇÃO QUE O PRÓPRIO COMMIT NÃO CUMPRIA
 *
 * `custoDeConsultaNoPeriodo` devolve `{ centavos, daEnv }`, e a prosa dela é
 * categórica: *"quem exibe é obrigado a dizer de onde veio, porque número sem
 * origem visível é indistinguível de número configurado"*. Os DOIS consumidores
 * criados no mesmo commit descartavam o flag na desestruturação — só a aba de
 * custos o usava.
 *
 * O resultado é o pior tipo de silêncio: "R$ 0,85" vindo do `.env` e "R$ 0,85"
 * vindo de uma regra do banco são a MESMA tela, e a diferença entre as duas é
 * a única coisa que a pessoa foi ali descobrir.
 *
 * ⚠️ ESTE ARQUIVO PROVA A TELA, não a função. A função já tinha trava
 * (`custos-fonte.test.ts`) e ela ficou VERDE o tempo todo — o flag estava certo,
 * ninguém o lia. É a forma do B141 e do B191: a peça existe, está certa, e nada
 * prova que ela é usada.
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

function periodo(over: { vemDaEnv: boolean; periodo?: string }): Resultado {
  return {
    ok: true,
    data: {
      available: true,
      period: over.periodo ?? "2026-08",
      aiConsultsCount: 120,
      avgCostCentsPerConsult: 85,
      estimatedTotalCents: 10_200,
      avgCostVemDaEnv: over.vemDaEnv,
    },
  };
}

/**
 * O consumo MEDIDO do mês — a coluna que o sprint 7 acrescentou (D116).
 *
 * ⚠️ Os casos deste arquivo são sobre a ORIGEM DO ESTIMADO (B244), então o
 * medido entra no estado mais neutro possível: com chamadas e com preço, para
 * não desviar a asserção para os ramos de ausência. Os ramos do medido têm
 * arquivo próprio (`medido-ao-lado-do-estimado.test.tsx`).
 */
function medido(over: Partial<Parameters<typeof ApiCostBlock>[0]["medido"]> = {}) {
  return {
    chave: "t1",
    chamadas: 120,
    chamadasSemPreco: 0,
    custoMicros: 102_000_000,
    inputTokens: 1_000,
    outputTokens: 500,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    thinkingTokens: 0,
    ...over,
  };
}

describe("a ficha do cliente diz de onde vem o custo", () => {
  /**
   * ☠️ A TRAVA CENTRAL. Sem ela, apagar `avgCostVemDaEnv` da tela devolve o
   * defeito inteiro e nada acende — foi exatamente assim que ele nasceu.
   */
  it("custo vindo do `.env` é declarado, com o caminho para mudá-lo", () => {
    render(
      <ApiCostBlock
        current={periodo({ vemDaEnv: true })}
        previous={periodo({ vemDaEnv: true, periodo: "2026-07" })}
        medido={medido()}
      />,
    );

    expect(screen.getByText(/configuração do servidor/i)).toBeDefined();
    const link = screen.getByRole("link", { name: /custos/i });
    expect(link.getAttribute("href")).toBe("/financeiro/custos");
  });

  /**
   * ⚠️ E O AVISO NÃO PODE SER PERMANENTE. Um aviso que aparece sempre deixa de
   * ser lido — e aqui ele estaria mentindo: com regra no banco, mexer na aba de
   * custos MUDA este número, que é o oposto do que o texto diz.
   */
  it("custo vindo de uma REGRA não leva aviso nenhum", () => {
    render(
      <ApiCostBlock
        current={periodo({ vemDaEnv: false })}
        previous={periodo({ vemDaEnv: false, periodo: "2026-07" })}
        medido={medido()}
      />,
    );

    expect(screen.queryByText(/configuração do servidor/i)).toBeNull();
  });

  /**
   * ⚠️ REGIÃO VIVA ASSERTIVA NÃO SERVE AQUI (B268). Isto vem do servidor e está
   * presente desde o load: `role="alert"` interromperia a leitura da página
   * para anunciar algo que já estava lá. `note` é conteúdo parentético — que é
   * exatamente o que uma ressalva permanente é.
   */
  it("a ressalva é `note`, não `alert`", () => {
    const { container } = render(
      <ApiCostBlock
        current={periodo({ vemDaEnv: true })}
        previous={periodo({ vemDaEnv: true, periodo: "2026-07" })}
        medido={medido()}
      />,
    );

    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.querySelector('[role="note"]')).not.toBeNull();
  });

  /**
   * ⚠️ E A CAIXA É A DO DESIGN SYSTEM. A versão anterior desenhava
   * `border-warning/40 bg-warning/10` à mão, com o ícone em `--warning` puro —
   * que sobre o fundo tingido dá 2,94:1 e reprova a 1.4.11 (a aritmética do
   * B122). A variante `warning` do `Alert` usa o `-strong` e já resolve isso.
   */
  it("usa a variante do design system, não uma caixa à mão", () => {
    const { container } = render(
      <ApiCostBlock
        current={periodo({ vemDaEnv: true })}
        previous={periodo({ vemDaEnv: true, periodo: "2026-07" })}
        medido={medido()}
      />,
    );

    const caixa = container.querySelector('[role="note"]')!;
    expect(caixa.className).toContain("bg-surface-warning");
    expect(caixa.className).toContain("text-warning-strong");
    expect(caixa.className).not.toMatch(/bg-warning\/\d/);
  });
});
