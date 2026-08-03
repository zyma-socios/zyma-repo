import { describe, expect, it } from "vitest";

import {
  SUPPORT_FILTERS_VAZIO,
  SUPPORT_SEARCH_DEBOUNCE_MS,
  parseSupportFilters,
  supportHref,
  supportHrefCom,
  temFiltroAtivo,
} from "./support-filters";

/**
 * O ESTADO DA LISTAGEM MORA NA URL (SPEC 4.2, baseline `tipo_ui=listagem`).
 *
 * Este é o pedaço puro dela, e o teste é aqui porque é aqui que dá para provar
 * as duas coisas que quebram uma listagem paginada na mão do usuário:
 *
 *   • parâmetro inventado não pode derrubar nem travar a tela;
 *   • trocar de FILTRO tem que voltar para a página 1.
 */

describe("parseSupportFilters — a URL é entrada hostil", () => {
  it("lê o caso normal", () => {
    expect(parseSupportFilters({ q: "agenda", status: "ABERTO", cat: "PROBLEMA", ord: "antigos", p: "3" })).toEqual({
      q: "agenda",
      status: "ABERTO",
      category: "PROBLEMA",
      ord: "antigos",
      page: 3,
    });
  });

  it("URL vazia é o filtro vazio", () => {
    expect(parseSupportFilters({})).toEqual(SUPPORT_FILTERS_VAZIO);
  });

  /*
   * O caso que importa: `?status=FECHADOO` não pode virar `where: { status:
   * "FECHADOO" }` (erro do Prisma → 500 numa tela de suporte, que é a última que
   * pode cair) nem prender a pessoa numa lista vazia sem explicação.
   */
  it("valor fora do enum é ignorado, não propagado ao where", () => {
    const f = parseSupportFilters({ status: "FECHADOO", cat: "URGENTE", ord: "aleatorio" });
    expect(f.status).toBeNull();
    expect(f.category).toBeNull();
    expect(f.ord).toBe("recentes");
  });

  it("página inválida (0, negativa, texto) cai em 1", () => {
    expect(parseSupportFilters({ p: "0" }).page).toBe(1);
    expect(parseSupportFilters({ p: "-4" }).page).toBe(1);
    expect(parseSupportFilters({ p: "abc" }).page).toBe(1);
  });

  it("o termo é aparado e limitado — busca de 4 KB montada na mão não chega ao banco", () => {
    expect(parseSupportFilters({ q: "  nota fiscal  " }).q).toBe("nota fiscal");
    expect(parseSupportFilters({ q: "x".repeat(500) }).q).toHaveLength(120);
  });
});

describe("supportHref — a URL limpa é a URL padrão", () => {
  it("sem filtro nenhum é /suporte, sem query", () => {
    expect(supportHref(SUPPORT_FILTERS_VAZIO)).toBe("/suporte");
  });

  it("só o que difere do padrão entra na query", () => {
    expect(
      supportHref({ q: "agenda", status: "ABERTO", category: null, ord: "recentes", page: 2 }),
    ).toBe("/suporte?q=agenda&status=ABERTO&p=2");
  });

  it("ida e volta: o que o href escreve, o parse lê igual", () => {
    const original = {
      q: "nota fiscal",
      status: "RESPONDIDO" as const,
      category: "COBRANCA" as const,
      ord: "abertura" as const,
      page: 4,
    };
    const url = new URL(supportHref(original), "https://app.zyma.test");
    expect(
      parseSupportFilters({
        q: url.searchParams.get("q") ?? undefined,
        status: url.searchParams.get("status") ?? undefined,
        cat: url.searchParams.get("cat") ?? undefined,
        ord: url.searchParams.get("ord") ?? undefined,
        p: url.searchParams.get("p") ?? undefined,
      }),
    ).toEqual(original);
  });
});

describe("supportHrefCom — trocar de filtro volta para a página 1", () => {
  const naPagina7 = { ...SUPPORT_FILTERS_VAZIO, page: 7 };

  it("mudar o status abandona a página 7", () => {
    // Sem isto, a página 7 do recorte antigo vira uma lista vazia no recorte
    // novo — e a pessoa conclui que não há chamado nenhum com aquele status.
    expect(supportHrefCom(naPagina7, { status: "FECHADO" })).toBe(
      "/suporte?status=FECHADO",
    );
  });

  it("mudar a busca e o tipo também", () => {
    expect(supportHrefCom(naPagina7, { q: "login" })).toBe("/suporte?q=login");
    expect(supportHrefCom(naPagina7, { category: "DUVIDA" })).toBe("/suporte?cat=DUVIDA");
  });

  it("PAGINAR preserva os filtros — paginação que perde o filtro é pior que não paginar", () => {
    const comFiltro = { ...SUPPORT_FILTERS_VAZIO, q: "agenda", status: "ABERTO" as const };
    expect(supportHrefCom(comFiltro, { page: 3 })).toBe(
      "/suporte?q=agenda&status=ABERTO&p=3",
    );
  });

  it("reaplicar o MESMO valor não joga a pessoa de volta para a página 1", () => {
    expect(supportHrefCom(naPagina7, { status: null })).toBe("/suporte?p=7");
  });
});

describe("temFiltroAtivo — decide qual estado vazio a lista mostra", () => {
  it("ordenação não é filtro: mudar a ordem de uma lista vazia não a torna 'sem resultado'", () => {
    expect(temFiltroAtivo({ ...SUPPORT_FILTERS_VAZIO, ord: "antigos" })).toBe(false);
  });
  it("busca, status e tipo são", () => {
    expect(temFiltroAtivo({ ...SUPPORT_FILTERS_VAZIO, q: "a" })).toBe(true);
    expect(temFiltroAtivo({ ...SUPPORT_FILTERS_VAZIO, status: "ABERTO" })).toBe(true);
    expect(temFiltroAtivo({ ...SUPPORT_FILTERS_VAZIO, category: "DUVIDA" })).toBe(true);
  });
});

describe("baseline de listagem", () => {
  it("o debounce da busca respeita o piso de 300 ms do critério de aceite", () => {
    expect(SUPPORT_SEARCH_DEBOUNCE_MS).toBeGreaterThanOrEqual(300);
  });
});
