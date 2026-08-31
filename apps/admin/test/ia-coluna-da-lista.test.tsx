import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FranquiaDoAssistente } from "@/lib/business-data-access";

/**
 * ☠️ "412" NÃO DIZ NADA. "412 / 500" DIZ (sprint 7, feature 7.3 — D112).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * A COLUNA "IA (mês)" É FRANQUIA DE MENSAGENS, NÃO CUSTO — e esta é a leitura
 * mais fácil de errar do sprint inteiro.
 *
 * Ela se chama "IA (mês)" numa tela cujo assunto é dinheiro, num sprint chamado
 * "O painel enxerga o custo". Mas o `AC-7.3.2` é explícito — a célula mostra
 * **usadas / limite** — e o `AC-7.3.3` fala em "bateu o TETO". Os dois são a
 * franquia da D112 (`ai_assistant_messages_per_month`).
 *
 * ⚠️ A razão não é arbitrária: um numerador de CUSTO não tem denominador.
 * "R$ 4,12 / 500" não quer dizer nada. O que torna a coluna acionável é saber se
 * a clínica está confortável ou raspando o teto, que é a decisão que a D112 pede
 * para calibrar. O custo medido por chamada vive em `/financeiro/ia` e na ficha.
 *
 * ⚠️ DIVERGÊNCIA REGISTRADA: o `page_structure` da 7.3 lista como fonte
 * "agregação de AiCallUsage por tenant no mês". Os acceptance criteria mandam —
 * é o que o `evaluator` roda — e eles pedem a franquia.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O QUE ESTE ARQUIVO NÃO PROVA: A GEOMETRIA.
 *
 * O `AC-7.3.4` (coluna só a partir de `xl`, opção no `SortSelect` entre 640 e
 * 1280px) é medição de LARGURA, e trava de geometria lida do fonte aprova a
 * geometria errada — regra do "Não repetir", com lastro de TRÊS ocorrências.
 * Ele é provado na bancada, pelo gate de design, e o que fica aqui é só a metade
 * ESTRUTURAL: que a opção existe no seletor. A medição está no relatório do gate.
 */

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

/*
 * ⚠️ O `SortHeaderLink` usa `useRouter`/`useSearchParams` para a navegação em
 * voo, e sem o roteador montado o React lança
 * `invariant expected app router to be mounted`. O dublê é o mesmo dos outros
 * arquivos de tela deste painel.
 *
 * ⚠️ `useSearchParams` devolve VAZIO de propósito: os casos abaixo passam o
 * estado pela prop `state`, que é o que o server component faz. Um dublê que
 * devolvesse parâmetros criaria uma segunda fonte de verdade dentro do teste.
 */
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/clientes",
}));

const { ClientsTable } = await import("@/app/(admin)/clientes/_components/clients-table");
const { SORT_OPTIONS } = await import("@/app/(admin)/clientes/_components/sort-select");

afterEach(cleanup);

const ESTADO = {
  status: null,
  search: "",
  sortBy: "createdAt" as const,
  sortDir: "desc" as const,
  page: 1,
};

function cliente(over: Record<string, unknown> = {}) {
  return {
    tenantId: "t1",
    name: "Clínica Alfa",
    slug: "alfa",
    plan: "CLINICA",
    status: "ACTIVE",
    currentPeriodEnd: new Date("2026-09-01T00:00:00.000Z"),
    memberCount: 4,
    createdAt: new Date("2026-01-10T00:00:00.000Z"),
    ...over,
  } as never;
}

function tabela(franquia: Record<string, FranquiaDoAssistente>, itens = [cliente()]) {
  return render(
    <ClientsTable items={itens} state={ESTADO} suspensos={new Set()} franquia={franquia} />,
  );
}

describe("a célula 'IA (mês)' é acionável, ou é honesta sobre não ser", () => {
  /**
   * 🔴 A TRAVA CENTRAL DO `AC-7.3.2`.
   *
   * Sem o denominador, 412 não diz se a clínica está confortável ou raspando o
   * teto — e a coluna deixa de servir para o que existe: calibrar a franquia.
   * Quem "simplificar" para o número absoluto não quebra nada visível.
   */
  it("🔴 mostra USADAS / LIMITE, não o número solto @spec:AC-7.3.2", () => {
    tabela({ t1: { usadas: 412, limite: 500, porExcecao: false } });

    const tabelaEl = screen.getByRole("table");
    expect(within(tabelaEl).getByText("412 / 500")).toBeDefined();
  });

  /**
   * 🔴 A EXCEÇÃO POR TENANT MOSTRA O TETO **DELA**.
   *
   * Mostrar o do plano faria a célula afirmar que a clínica está raspando um
   * teto que não é o dela — e a decisão que sairia daí (subir a franquia de um
   * plano inteiro) seria tomada sobre um número errado.
   */
  it("🔴 exceção por tenant mostra o limite DA EXCEÇÃO @spec:AC-7.3.2", () => {
    tabela({ t1: { usadas: 412, limite: 2_000, porExcecao: true } });

    const tabelaEl = screen.getByRole("table");
    expect(within(tabelaEl).getByText("412 / 2000")).toBeDefined();
    // O plano CLINICA é 500 — ele NÃO pode aparecer como denominador.
    expect(within(tabelaEl).queryByText("412 / 500")).toBeNull();
  });

  it("clínica que bateu o teto aparece MARCADA @spec:AC-7.3.3", () => {
    tabela({ t1: { usadas: 500, limite: 500, porExcecao: false } });
    expect(screen.getByText(/no teto/i)).toBeDefined();
  });

  it("passar do teto também conta como bateu @spec:AC-7.3.3", () => {
    tabela({ t1: { usadas: 517, limite: 500, porExcecao: false } });
    expect(screen.getByText(/no teto/i)).toBeDefined();
  });

  it("clínica confortável NÃO ganha marca — senão o sinal vira ruído @spec:AC-7.3.3", () => {
    tabela({ t1: { usadas: 120, limite: 500, porExcecao: false } });
    expect(screen.queryByText(/no teto/i)).toBeNull();
  });

  /**
   * 🔴 `AC-7.3.5` — zero e ausência de dado são coisas diferentes.
   *
   * Um `0 / 500` numa coluna ordenável convida a ler "esta clínica tentou e não
   * conseguiu". "—" diz o que é verdade: não usou.
   */
  it("🔴 cliente sem consumo mostra '—', nunca zero @spec:AC-7.3.5", () => {
    tabela({ t1: { usadas: 0, limite: 500, porExcecao: false } });

    const tabelaEl = screen.getByRole("table");
    expect(within(tabelaEl).getByText("—")).toBeDefined();
    expect(within(tabelaEl).queryByText("0 / 500")).toBeNull();
  });

  it("clínica fora do mapa cai no mesmo '—' @spec:AC-7.3.5", () => {
    tabela({});
    expect(within(screen.getByRole("table")).getByText("—")).toBeDefined();
  });

  /**
   * ⚠️ `null` É ILIMITADO, NÃO DESCONHECIDO — e a conta ingênua quebra em
   * silêncio aqui: `null * 0.75` é `0`, `usadas >= 0` é sempre verdadeiro, e uma
   * franquia que nunca acaba passaria a aparecer como esgotada com uso zero. É a
   * lição do `aiQuotaWarning`, na tela.
   */
  it("plano sem teto diz 'ilimitado', e nunca aparece no teto @spec:AC-7.3.2", () => {
    tabela({ t1: { usadas: 4_000, limite: null, porExcecao: false } });

    expect(within(screen.getByRole("table")).getByText("4000 / ilimitado")).toBeDefined();
    expect(screen.queryByText(/no teto/i)).toBeNull();
  });

  /**
   * ⚠️ Teto ZERO é o fail-closed do resolvedor de entitlements — clínica sem
   * assinatura resolvida —, não um teto de zero mensagens. Quem fala nesse caso
   * é o gate de assinatura, não esta coluna.
   */
  it("teto zero diz 'sem plano', não '412 / 0' @spec:AC-7.3.2", () => {
    tabela({ t1: { usadas: 412, limite: 0, porExcecao: false } });

    const tabelaEl = screen.getByRole("table");
    expect(within(tabelaEl).getByText("412 / sem plano")).toBeDefined();
    expect(screen.queryByText(/no teto/i)).toBeNull();
  });
});

describe("a ordenação por consumo é alcançável e compartilhável", () => {
  it("o cabeçalho é um LINK com `?sort=ia`, não um botão @spec:AC-7.3.1", () => {
    tabela({ t1: { usadas: 412, limite: 500, porExcecao: false } });

    // LINK e não botão: o estado mora na URL, então o recorte ordenado é
    // compartilhável, o back do navegador desfaz e Ctrl+clique abre em outra aba.
    const link = screen.getByRole("link", { name: /IA \(mês\)/i });
    expect(link.getAttribute("href")).toContain("sort=ia");
  });

  /**
   * ⚠️ `dir=desc` NÃO APARECE NA URL, e isto NÃO é defeito — foi a primeira
   * versão deste caso que estava errada, escrita a partir da crença de que todo
   * parâmetro aparece.
   *
   * `buildClientsHref` omite o que é igual ao padrão (`DEFAULT_SORT_DIR` é
   * `desc`), para a URL compartilhada não carregar ruído. O primeiro clique numa
   * coluna nova começa pela direção mais útil dela — em consumo, do MAIOR para o
   * menor, que é quem se está procurando.
   *
   * O que o `AC-7.3.1` pede de verdade é que a URL FUNCIONE nos dois sentidos, e
   * é isso que o ida e volta abaixo prova.
   */
  it("🔴 `?sort=ia&dir=desc` faz o caminho de ida e volta @spec:AC-7.3.1", async () => {
    const { parseClientsState, buildClientsHref } = await import(
      "@/app/(admin)/clientes/_components/list-url"
    );

    const parametros = new URLSearchParams("sort=ia&dir=desc&status=ACTIVE&q=alfa");
    const estado = parseClientsState((k) => parametros.get(k));
    expect(estado.sortBy).toBe("ia");
    expect(estado.sortDir).toBe("desc");

    // E a volta preserva as OUTRAS dimensões: ordenar não pode apagar o filtro,
    // que era o defeito que o `list-url` foi criado para fechar.
    const href = buildClientsHref({ ...estado, sortDir: "asc" });
    expect(href).toContain("sort=ia");
    expect(href).toContain("dir=asc");
    expect(href).toContain("status=ACTIVE");
    expect(href).toContain("q=alfa");
  });

  it("clicar na coluna JÁ ativa inverte a direção @spec:AC-7.3.1", () => {
    render(
      <ClientsTable
        items={[cliente()]}
        state={{ ...ESTADO, sortBy: "ia", sortDir: "desc" }}
        suspensos={new Set()}
        franquia={{ t1: { usadas: 412, limite: 500, porExcecao: false } }}
      />,
    );

    const link = screen.getByRole("link", { name: /IA \(mês\)/i });
    expect(link.getAttribute("href")).toContain("dir=asc");
  });

  it("`aria-sort` acompanha a coluna ordenada @spec:AC-7.3.1", () => {
    render(
      <ClientsTable
        items={[cliente()]}
        state={{ ...ESTADO, sortBy: "ia", sortDir: "desc" }}
        suspensos={new Set()}
        franquia={{ t1: { usadas: 412, limite: 500, porExcecao: false } }}
      />,
    );

    const cabecalho = screen
      .getAllByRole("columnheader")
      .find((th) => th.textContent?.includes("IA (mês)"))!;
    expect(cabecalho.getAttribute("aria-sort")).toBe("descending");
  });

  /**
   * 🔴 `AC-7.3.4`, metade ESTRUTURAL — a que reabre o B49 se sumir.
   *
   * A coluna só existe a partir de `xl`, e o link de ordenar por ela mora no
   * cabeçalho DELA. Entre 640 e 1280px o cabeçalho não está no DOM: sem a opção
   * no `SortSelect`, ordenar por consumo fica inalcançável em toda a faixa de
   * tablet e notebook pequeno.
   *
   * ⚠️ A metade da MEDIÇÃO (que a coluna de fato só aparece a partir de 1280px)
   * é da bancada, no gate de design. Trava de geometria lida do fonte aprova a
   * geometria errada — e este comentário existe para ninguém citar este caso
   * como prova de largura.
   */
  it("🔴 as duas direções de 'IA' estão no SortSelect @spec:AC-7.3.4", () => {
    const daIa = SORT_OPTIONS.filter((o) => o.sortBy === "ia");
    expect(daIa.map((o) => o.sortDir).sort()).toEqual(["asc", "desc"]);
    // Rótulos que uma pessoa entende — ninguém pensa "ia, descendente".
    for (const opcao of daIa) expect(opcao.rotulo).toMatch(/consumo/i);
  });
});
