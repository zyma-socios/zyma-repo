import { cleanup, render, screen, within } from "@testing-library/react";
import { Wallet } from "lucide-react";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * ✅ TRAVA — OS COMPONENTES QUE O SPRINT 5 CRIOU (B121).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ELES NASCERAM NO REDESENHO E NÃO TINHAM UM ÚNICO TESTE
 *
 * `PageHeader`, `KpiCard` e `KpiGrid` são o vocabulário visual de SETE telas do
 * painel, e a suíte ficava 🟢 com 723 testes sem tocar em nenhum deles.
 *
 * ⚠️ E é LITERALMENTE por isso que o `<li>` dentro de `<li>` do breadcrumb
 * chegou a existir: `BreadcrumbItem` e `BreadcrumbSeparator` são os dois `<li>`,
 * e aninhá-los produz HTML inválido que o React reporta como erro de hidratação.
 * O molde certo já existia no `apps/web`; esta versão deveria tê-lo espelhado
 * desde o começo, e nada acusava.
 *
 * O que se prova aqui é ESTRUTURA e DECISÃO, não aparência: jsdom não faz
 * layout, e as medidas de verdade estão nos relatórios de gate. O que este
 * arquivo pega é a remoção acidental e a regressão de forma — que é o modo de
 * falha real destes três.
 */

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const { PageHeader } = await import("@/app/(admin)/_components/page-header");
const { KpiCard, KpiGrid } = await import("@/app/(admin)/_components/kpi-card");

afterEach(cleanup);

/* ══════════════════════════════════════════════════════════════════════════
 * PageHeader — o breadcrumb, e o defeito que já aconteceu
 * ══════════════════════════════════════════════════════════════════════════ */

describe("PageHeader — o breadcrumb", () => {
  /**
   * ☠️ O DEFEITO QUE ESTE TESTE EXISTE PARA IMPEDIR, e ele já aconteceu uma vez.
   *
   * Separador FILHO do item produz `<li><li>…</li></li>`. O React não quebra a
   * página: ele reporta erro de hidratação, que numa tela de painel vira um
   * aviso no console que ninguém lê.
   */
  it("o separador é IRMÃO do item — nunca filho", () => {
    const { container } = render(
      <PageHeader
        breadcrumb={[{ label: "Clientes", href: "/clientes" }, { label: "Clínica Alfa" }]}
        title="Clínica Alfa"
      />,
    );

    const itens = Array.from(container.querySelectorAll("li"));
    expect(itens.length).toBeGreaterThan(0);
    for (const li of itens) {
      expect(li.querySelector("li"), "<li> dentro de <li>").toBeNull();
    }
  });

  /** O último item é a página ATUAL, e traz `aria-current` de graça. */
  it("o último crumb é a página atual, não um link", () => {
    render(
      <PageHeader
        breadcrumb={[{ label: "Clientes", href: "/clientes" }, { label: "Clínica Alfa" }]}
        title="Clínica Alfa"
      />,
    );

    const nav = screen.getByRole("navigation");
    expect(within(nav).getByRole("link", { name: "Clientes" }).getAttribute("href")).toBe(
      "/clientes",
    );
    expect(within(nav).queryByRole("link", { name: "Clínica Alfa" })).toBeNull();
    expect(nav.querySelector('[aria-current]')).not.toBeNull();
  });

  /**
   * ⚠️ BREADCRUMB SÓ EM TELA DE FATO PROFUNDA — decisão 3 do componente. Com a
   * sidebar presente ele é redundante na listagem, e um `<nav>` a mais em toda
   * tela é ruído para quem navega por regiões.
   */
  it("sem `breadcrumb`, nenhuma navegação é desenhada", () => {
    render(<PageHeader title="Financeiro" />);

    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("o título é o `h1` da página", () => {
    render(<PageHeader title="Financeiro" description="Quanto entrou e quanto saiu." />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Financeiro");
  });

  /** As ações entram no slot; sem elas o cabeçalho não desenha caixa vazia. */
  it("o slot de ações recebe o que o call-site manda", () => {
    render(<PageHeader title="Clientes" actions={<button type="button">Convidar</button>} />);

    expect(screen.getByRole("button", { name: "Convidar" })).toBeDefined();
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * KpiCard — a variação, e as três armadilhas de leitura
 * ══════════════════════════════════════════════════════════════════════════ */

describe("KpiCard — a linha de variação", () => {
  /**
   * ⚠️ O SINAL VAI NO TEXTO, não só na seta: é o canal que sobrevive ao leitor
   * de tela e à impressão em preto e branco (WCAG 1.4.1).
   */
  it("a variação leva sinal, magnitude e BASE", () => {
    render(
      <KpiCard
        label="Gastos no mês"
        icon={Wallet}
        value="R$ 850,00"
        delta={{ atual: 120, anterior: 100, base: "vs julho de 2026", formato: "percentual", tone: "neutro" }}
      />,
    );

    expect(screen.getByText(/\+20%/)).toBeDefined();
    /* ☠️ Delta sem base ("+20%" de quê?) não informa nada. */
    expect(screen.getByText("vs julho de 2026")).toBeDefined();
  });

  /**
   * ☠️ BASE ZERO NÃO É "AUMENTO DE 100%" — é ausência de base. Um percentual
   * calculado contra zero é `Infinity`, e o card imprimiria "∞%" ou "NaN%".
   */
  it("base zero vira a frase, não um percentual", () => {
    render(
      <KpiCard
        label="Novos clientes"
        icon={Wallet}
        value="3"
        delta={{ atual: 3, anterior: 0, base: "vs julho de 2026", formato: "percentual", tone: "neutro" }}
      />,
    );

    expect(screen.getByText(/sem base de compara[çc]ão/i)).toBeDefined();
    expect(screen.queryByText(/Infinity|NaN|%/)).toBeNull();
  });

  /** Variação nula não é "+0%": é "estável", que é o que a pessoa quer ler. */
  it("variação nula é dita por extenso", () => {
    render(
      <KpiCard
        label="Repasses"
        icon={Wallet}
        value="R$ 0,00"
        delta={{ atual: 5, anterior: 5, base: "vs julho de 2026", formato: "absoluto", tone: "neutro" }}
      />,
    );

    expect(screen.getByText(/est[áa]vel/i)).toBeDefined();
  });

  /**
   * ⚠️ `semComparacao` DIZ POR QUE NÃO HÁ NÚMERO, em vez de mostrar um traço
   * mudo — e é mutuamente exclusivo com `delta`.
   */
  it("`semComparacao` explica a ausência", () => {
    render(
      <KpiCard
        label="Margem"
        icon={Wallet}
        value="—"
        valueMuted
        semComparacao="Sem receita no mês — margem não existe."
      />,
    );

    expect(screen.getByText(/sem receita no mês/i)).toBeDefined();
  });

  /**
   * ⚠️ O ÍCONE É DECORATIVO. Ele repete o que o rótulo já diz; anunciá-lo
   * duplicaria cada card na leitura de tela.
   */
  it("o ícone é `aria-hidden`", () => {
    const { container } = render(<KpiCard label="Gastos" icon={Wallet} value="R$ 1,00" />);

    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("aria-hidden")).toBe("true");
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * KpiGrid — o degrau que faltava (B205)
 * ══════════════════════════════════════════════════════════════════════════ */

describe("KpiGrid — os degraus da faixa", () => {
  /**
   * ☠️ B205 — Era `grid-cols-1 sm:grid-cols-4`: a partir de 640px a faixa
   * saltava direto para quatro colunas estreitas. O degrau de 2 é o que salva
   * a faixa entre 640 e 767px, e ele é fácil de perder num `cn` reescrito.
   */
  it("a faixa de 4 passa por 2 colunas antes de abrir", () => {
    const { container } = render(
      <KpiGrid columns={4}>
        <div />
      </KpiGrid>,
    );

    const classe = container.firstElementChild!.className;
    expect(classe).toContain("grid-cols-1");
    expect(classe).toContain("sm:grid-cols-2");
    /* ⚠️ Quatro colunas só no `xl`: o card tem delta + linha extra e NÃO cabe
       na variante compacta em ~165px. */
    expect(classe).toContain("xl:grid-cols-4");
  });

  it("a faixa de 3 também", () => {
    const { container } = render(
      <KpiGrid columns={3}>
        <div />
      </KpiGrid>,
    );

    const classe = container.firstElementChild!.className;
    expect(classe).toContain("sm:grid-cols-2");
    expect(classe).toContain("lg:grid-cols-3");
  });
});
