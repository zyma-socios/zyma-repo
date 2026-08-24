import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QuebraDeConsumo } from "@repo/contracts";

/**
 * ☠️ O PAINEL FALAVA NO FUTURO SOBRE UM FATO DO PASSADO — o cruzamento do teto
 * na aba de IA (sprint 8, AC-8.2.3).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O DEFEITO, NA FORMA EXATA EM QUE ELE APARECIA NA TELA
 *
 * O sprint 7 entregou o KPI "Teto do mês" com o percentual consumido e, a
 * partir de 95%, a frase *"o assistente para em 100%"*. Não havia ramo para o
 * teto CRUZADO — então a 103% o painel dizia, literalmente:
 *
 *     "103,0% consumido — o assistente para em 100%."
 *
 * ...enquanto o assistente **já tinha parado**, para todas as clínicas, pela
 * D113. Quem abre esta tela com o teto estourado está quase sempre perguntando
 * uma coisa só ("o produto está no ar?") e lia a resposta errada exatamente na
 * hora em que ela mais importa.
 *
 * ⚠️ **Nada quebrava.** Nenhum teste ficava vermelho, o número estava certo, o
 * percentual estava certo, e só o TEMPO VERBAL mentia.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ POR QUE ESTE ARQUIVO RENDERIZA A PÁGINA DE PRODUÇÃO
 *
 * É a pergunta de controle do `AGENTS.md` — *"ele exercita a INSTÂNCIA que o
 * critério nomeia, ou uma que eu construí?"*. O critério fala do PAINEL, e a
 * decisão do tempo verbal mora na página; testar só o `estadoDoTeto` do
 * contrato provaria a régua e deixaria a frase sem trava, que é onde o defeito
 * morava. Componente `async` é awaitable: `render(await IaPage(...))`, o mesmo
 * caminho do `financeiro-pagina-liga.test.tsx`.
 *
 * ⚠️ **A ASSERÇÃO QUE DISCRIMINA É A NEGATIVA.** Afirmar que a tela diz "volta
 * no dia 1º" não separa o consertado do bugado se a frase velha continuar lá do
 * lado. Por isso todo caso de teto cruzado assere também a AUSÊNCIA de "para em
 * 100%" — é ela que fica vermelha se alguém reintroduzir o ramo único.
 */

const h = vi.hoisted(() => ({
  periodo: "2026-08",
  custoMicros: 0,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
  usePathname: () => "/financeiro/ia",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

/** Uma quebra com só o que a pergunta usa; o resto zerado. */
function quebra(over: Partial<QuebraDeConsumo> = {}): QuebraDeConsumo {
  return {
    chave: "total",
    chamadas: 120,
    chamadasSemPreco: 0,
    custoMicros: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    thinkingTokens: 0,
    ...over,
  };
}

vi.mock("@/lib/actions/ai", async () => {
  const real = await vi.importActual<Record<string, unknown>>("@/lib/actions/ai");
  return {
    ...real,
    getPainelDeIa: async () => ({
      ok: true,
      data: {
        painel: {
          periodo: h.periodo,
          total: quebra({ custoMicros: h.custoMicros }),
          porKind: [],
          porModelo: [],
        },
        precos: [],
      },
    }),
  };
});

const { default: IaPage } = await import("@/app/(admin)/financeiro/ia/page");
const { currentPeriodSaoPaulo, previousPeriod } = await import("@/lib/period");

/**
 * R$ 500,00 de teto = 50.000 centavos = 500.000.000 micros.
 *
 * ⚠️ O teto é escolhido para que os três estados caiam em percentuais que se
 * leem de relance e que NÃO se confundem entre si — 62%, 96% e 103%. O 103% é o
 * número do defeito original, de propósito.
 */
const TETO_CENTAVOS = "50000";
const TETO_MICROS = 50_000 * 10_000;

const MES_CORRENTE = currentPeriodSaoPaulo();
const MES_PASSADO = previousPeriod(MES_CORRENTE);

const tetoOriginal = process.env.ASSISTANT_MONTHLY_BUDGET_CENTS;

afterEach(() => {
  cleanup();
  process.env.ASSISTANT_MONTHLY_BUDGET_CENTS = tetoOriginal;
});

beforeEach(() => {
  process.env.ASSISTANT_MONTHLY_BUDGET_CENTS = TETO_CENTAVOS;
  h.periodo = MES_CORRENTE;
  h.custoMicros = 0;
});

const abrir = async (qs: Record<string, string> = {}) =>
  render(await IaPage({ searchParams: Promise.resolve(qs) }));

describe("o painel de IA mostra o CRUZAMENTO do teto", () => {
  /**
   * 🔴 A TRAVA DO DEFEITO. Com o ramo `cruzado` removido, a tela volta a dizer
   * "o assistente para em 100%" a 103% — e este caso fica vermelho nas duas
   * asserções.
   */
  it("🔴 teto cruzado no mês corrente: diz que o assistente ESTÁ parado, e não que vai parar @spec:AC-8.2.3", async () => {
    h.custoMicros = Math.round(TETO_MICROS * 1.03);
    const { container } = await abrir();

    const texto = container.textContent ?? "";
    expect(texto).toContain("103,0% consumido");
    expect(texto).toContain("volta no dia 1º");
    // A frase do sprint 7 NÃO pode sobreviver ao cruzamento.
    expect(texto).not.toContain("para em 100%");
  });

  it("🔴 e o cruzamento ganha um bloco próprio, acima dos números @spec:AC-8.2.3", async () => {
    h.custoMicros = Math.round(TETO_MICROS * 1.03);
    await abrir();

    const aviso = screen.getByRole("heading", { name: /o assistente está parado/i });
    expect(aviso).toBeDefined();
    expect(aviso.textContent).toBeTruthy();
  });

  /**
   * ☠️ O DEFEITO ESPELHADO, que o conserto ingênuo introduz.
   *
   * O seletor desta tela mostra seis meses. Dizer "o assistente está parado"
   * sobre JULHO seria trocar o futuro-sobre-o-passado por um
   * presente-sobre-o-passado — o mesmo erro com o sinal virado. Num mês que já
   * fechou, o cruzamento é história e a frase tem de estar no passado.
   */
  it("🔴 teto cruzado num mês PASSADO é história — não afirma que o produto está fora do ar @spec:AC-8.2.3", async () => {
    h.periodo = MES_PASSADO;
    h.custoMicros = Math.round(TETO_MICROS * 1.03);
    const { container } = await abrir();

    const texto = container.textContent ?? "";
    expect(texto).toContain("o teto foi cruzado neste período");
    expect(texto).not.toContain("está parado");
    expect(texto).not.toContain("para em 100%");
    expect(screen.queryByRole("heading", { name: /o assistente está parado/i })).toBeNull();
  });

  it("acima de 95% e ainda ABAIXO do teto: aí sim a frase é no futuro @spec:AC-8.2.3", async () => {
    h.custoMicros = Math.round(TETO_MICROS * 0.96);
    const { container } = await abrir();

    const texto = container.textContent ?? "";
    expect(texto).toContain("96,0% consumido");
    expect(texto).toContain("o assistente para em 100%");
    expect(screen.queryByRole("heading", { name: /o assistente está parado/i })).toBeNull();
  });

  it("consumo normal não avisa nada — nem no futuro nem no passado @spec:AC-8.2.3", async () => {
    h.custoMicros = Math.round(TETO_MICROS * 0.62);
    const { container } = await abrir();

    const texto = container.textContent ?? "";
    expect(texto).toContain("62,0% consumido");
    expect(texto).not.toContain("para em 100%");
    expect(texto).not.toContain("volta no dia 1º");
  });

  /**
   * ⚠️ SEM TETO NÃO HÁ CRUZAMENTO, e não há erro (D113/B417). Com a env ausente
   * a tela diz o que isso IMPLICA — não que alguém errou.
   */
  it("sem teto configurado não existe estado de cruzamento @spec:AC-8.2.3", async () => {
    delete process.env.ASSISTANT_MONTHLY_BUDGET_CENTS;
    h.custoMicros = TETO_MICROS * 5;
    const { container } = await abrir();

    const texto = container.textContent ?? "";
    expect(texto).toContain("não tem freio global");
    expect(texto).not.toContain("volta no dia 1º");
    expect(screen.queryByRole("heading", { name: /o assistente está parado/i })).toBeNull();
  });
});
