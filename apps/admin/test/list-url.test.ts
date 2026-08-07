import { describe, expect, it } from "vitest";
import {
  DEFAULT_SORT_BY,
  DEFAULT_SORT_DIR,
  MAX_PAGE,
  MAX_SEARCH,
  buildClientsHref,
  parseClientsState,
  buildSortHref,
  sortDirectionOf,
  type ClientsListState,
} from "@/app/(admin)/clientes/_components/list-url";

/**
 * O estado da lista mora na URL, e são QUATRO dimensões (status, busca,
 * ordenação, página). Cada controle da tela precisa preservar as outras três —
 * antes deste helper, o filtro de status montava uma `URLSearchParams` vazia e
 * apagava tudo em silêncio.
 */

const BASE: ClientsListState = {
  status: null,
  search: "",
  sortBy: "createdAt",
  sortDir: "desc",
  page: 1,
};

describe("buildClientsHref", () => {
  it("sem recorte, a URL é limpa", () => {
    // Não `/clientes?sort=createdAt&dir=desc&p=1`: o padrão não vai na URL.
    expect(buildClientsHref(BASE)).toBe("/clientes");
  });

  it("preserva as quatro dimensões ao mudar uma", () => {
    const estado: ClientsListState = {
      status: "PAST_DUE",
      search: "aurora",
      sortBy: "name",
      sortDir: "asc",
      page: 3,
    };
    const href = buildClientsHref({ ...estado, page: 4 });
    expect(href).toContain("status=PAST_DUE");
    expect(href).toContain("q=aurora");
    expect(href).toContain("sort=name");
    expect(href).toContain("dir=asc");
    expect(href).toContain("p=4");
  });

  it("escapa o termo em vez de deixá-lo quebrar a querystring", () => {
    const href = buildClientsHref({ ...BASE, search: "a&b#c d" });
    expect(href).toContain("q=a%26b%23c+d");
    // Uma URL que reabre no mesmo recorte, não em três parâmetros inventados.
    expect(new URL(href, "http://x").searchParams.get("q")).toBe("a&b#c d");
  });

  it("omite a página 1 e o sort padrão", () => {
    expect(buildClientsHref({ ...BASE, page: 1 })).toBe("/clientes");
    expect(buildClientsHref({ ...BASE, status: "ACTIVE", page: 1 })).toBe(
      "/clientes?status=ACTIVE",
    );
  });
});

/**
 * Lê a URL de volta como a página faz, aplicando os mesmos padrões. Asserção
 * sobre a string crua confunde "parâmetro ausente" com "valor errado" — e o
 * helper OMITE o padrão de propósito, para `/clientes` continuar sendo a URL
 * da lista sem recorte.
 */
function estadoDe(href: string) {
  const p = new URL(href, "http://x").searchParams;
  return {
    sortBy: p.get("sort") ?? DEFAULT_SORT_BY,
    sortDir: p.get("dir") ?? DEFAULT_SORT_DIR,
    page: Number(p.get("p") ?? 1),
    search: p.get("q") ?? "",
    status: p.get("status"),
  };
}

describe("buildSortHref", () => {
  it("clicar na coluna ATIVA inverte a direção", () => {
    const asc = { ...BASE, sortBy: "name" as const, sortDir: "asc" as const };
    expect(estadoDe(buildSortHref(asc, "name"))).toMatchObject({
      sortBy: "name",
      sortDir: "desc",
    });

    const desc = { ...BASE, sortBy: "name" as const, sortDir: "desc" as const };
    expect(estadoDe(buildSortHref(desc, "name"))).toMatchObject({
      sortBy: "name",
      sortDir: "asc",
    });
  });

  it("coluna nova começa pela direção mais útil dela", () => {
    // Nome em A→Z; data pela mais recente. Ordenar por "cadastro crescente" no
    // primeiro clique mostraria as clínicas mais antigas — o oposto do que
    // alguém procura ao abrir a lista.
    expect(buildSortHref(BASE, "name")).toContain("dir=asc");
    const porNome = { ...BASE, sortBy: "name" as const, sortDir: "asc" as const };
    expect(estadoDe(buildSortHref(porNome, "createdAt"))).toMatchObject({
      sortBy: "createdAt",
      sortDir: "desc",
    });
  });

  it("reordenar sempre volta para a página 1", () => {
    // Manter `?p=7` depois de reordenar cai numa fatia que não tem relação
    // nenhuma com o que a pessoa acabou de pedir.
    const href = buildSortHref({ ...BASE, page: 7 }, "name");
    expect(href).not.toContain("p=");
  });

  it("reordenar preserva busca e filtro de status", () => {
    const estado: ClientsListState = {
      ...BASE,
      status: "ACTIVE",
      search: "bem viver",
      page: 2,
    };
    const href = buildSortHref(estado, "name");
    expect(href).toContain("status=ACTIVE");
    expect(href).toContain("q=bem+viver");
  });
});

describe("sortDirectionOf", () => {
  it("só a coluna ativa anuncia direção", () => {
    const estado = { ...BASE, sortBy: "name" as const, sortDir: "asc" as const };
    expect(sortDirectionOf(estado, "name")).toBe("asc");
    expect(sortDirectionOf(estado, "createdAt")).toBe("none");
  });
});

/**
 * O parser da URL — que antes vivia inline no server component e por isso não
 * tinha teste nenhum, apesar de ser a fronteira que recebe URL digitada à mão,
 * link velho e bot.
 */
describe("parseClientsState", () => {
  const de = (qs: string) => {
    const p = new URLSearchParams(qs);
    return parseClientsState((k) => p.get(k));
  };

  it("URL vazia devolve o padrão da tela", () => {
    expect(de("")).toEqual(BASE);
  });

  it("valores inválidos caem no padrão em vez de derrubar a página", () => {
    expect(de("status=NAO_EXISTE&sort=cnpj&dir=ASC")).toMatchObject({
      status: null,
      sortBy: "createdAt",
      sortDir: "desc",
    });
  });

  it("página: normaliza tudo que não é inteiro ≥ 1", () => {
    expect(de("p=").page).toBe(1);
    expect(de("p=abc").page).toBe(1);
    expect(de("p=-5").page).toBe(1);
    expect(de("p=0").page).toBe(1);
    expect(de("p=3.9").page).toBe(3);
    expect(de("p=7").page).toBe(7);
  });

  it("página tem TETO: sem ele o skip estoura o inteiro de 64 bits", () => {
    // `?p=1e20` virava `skip: 5e+21` e o Prisma respondia com erro — banner no
    // lugar da lista, por uma URL digitada.
    expect(de("p=99999999999999999999").page).toBe(MAX_PAGE);
    expect(de(`p=${MAX_PAGE + 1}`).page).toBe(MAX_PAGE);
  });

  it("termo: trunca no teto em vez de recusar", () => {
    expect(de(`q=${"a".repeat(150)}`).search).toHaveLength(MAX_SEARCH);
  });

  it("termo: o corte não parte um emoji ao meio", () => {
    /*
     * Gate `verificar-seguranca:piso` do sprint 7 (F2). `.slice(0, 100)` conta
     * unidades UTF-16, então um `?q=` terminando em emoji NA fronteira dos 100 é
     * cortado no meio do par substituto. Meio emoji é recusado pelo driver do
     * Prisma (`InvalidArg: unexpected end of hex escape`) no INSERT de auditoria
     * — a primeira query da leitura —, e a lista inteira vira banner de erro.
     * Não é entrada hostil: é texto colado.
     */
    const cortado = de(`q=a${"😀".repeat(60)}`).search;
    expect(cortado.length).toBeLessThanOrEqual(MAX_SEARCH);
    // Nenhuma metade solta de par substituto sobrou na ponta.
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(cortado)).toBe(
      false,
    );
    // E o corte foi no limite útil, não conservador demais: 1 + 49 emojis = 99.
    expect([...cortado]).toHaveLength(50);
  });

  it("termo: abaixo do teto atravessa intacto, emoji e tudo", () => {
    expect(de("q=cl%C3%ADnica%20%F0%9F%98%80").search).toBe("clínica 😀");
  });

  it("`?q=a&q=b` fica com o primeiro, não vira erro de validação", () => {
    const p = new URLSearchParams("q=a&q=b");
    // `getAll` é o que o server component entrega como array.
    expect(parseClientsState((k) => p.getAll(k)).search).toBe("a");
  });

  it("é o inverso de buildClientsHref", () => {
    const estado: ClientsListState = {
      status: "PAST_DUE",
      search: "aurora & cia",
      sortBy: "name",
      sortDir: "asc",
      page: 3,
    };
    const href = buildClientsHref(estado);
    expect(de(href.split("?")[1] ?? "")).toEqual(estado);
  });
});
