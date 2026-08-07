import { describe, expect, it } from "vitest";
import {
  DEFAULT_ORD,
  MAX_PAGE,
  buildAnnouncementsHref,
  parseAnnouncementsState,
} from "@/app/(admin)/avisos/_components/list-url";
import { ANNOUNCEMENT_SEARCH_MAX } from "@repo/contracts";

/**
 * O estado da lista de avisos na URL.
 *
 * Mesmas travas do `list-url.test.ts` da lista de clientes, e pelas mesmas
 * razões: a URL é digitada à mão, colada de link velho e adulterada por bot.
 * Nenhum valor inválido pode virar erro — a tela precisa cair no padrão e
 * continuar servindo a lista.
 */

/** Fonte de parâmetros a partir de uma querystring. */
function de(query: string) {
  const p = new URLSearchParams(query);
  return (chave: string) => p.get(chave);
}

describe("parseAnnouncementsState — nada derruba a página", () => {
  it("sem parâmetro nenhum, tudo no padrão", () => {
    expect(parseAnnouncementsState(de(""))).toEqual({
      state: null,
      kind: null,
      q: "",
      ord: DEFAULT_ORD,
      page: 1,
    });
  });

  it("lê os cinco parâmetros", () => {
    expect(
      parseAnnouncementsState(de("estado=PUBLICADO&tipo=MANUTENCAO&q=fora&ord=antigos&p=3")),
    ).toEqual({
      state: "PUBLICADO",
      kind: "MANUTENCAO",
      q: "fora",
      ord: "antigos",
      page: 3,
    });
  });

  it.each([
    ["estado inexistente", "estado=ENVIADO", "state"],
    ["tipo inexistente", "tipo=URGENTE", "kind"],
  ])("%s cai em null em vez de erro", (_rotulo, query, campo) => {
    const s = parseAnnouncementsState(de(query)) as Record<string, unknown>;
    expect(s[campo]).toBeNull();
  });

  it("ordenação desconhecida cai no padrão", () => {
    expect(parseAnnouncementsState(de("ord=aleatorio")).ord).toBe(DEFAULT_ORD);
  });

  it.each([
    ["zero", "p=0"],
    ["negativa", "p=-3"],
    ["texto", "p=abc"],
    ["vazia", "p="],
  ])("página %s cai em 1", (_rotulo, query) => {
    expect(parseAnnouncementsState(de(query)).page).toBe(1);
  });

  it("página absurda é limitada — um skip grande demais estouraria o Prisma", () => {
    expect(parseAnnouncementsState(de("p=99999999999999999999")).page).toBe(MAX_PAGE);
  });

  it("termo acima do teto é TRUNCADO, não recusado", () => {
    // Banner de erro seria pior que buscar pelos primeiros caracteres: o termo
    // longo vem de link colado ou URL editada à mão.
    const longo = "a".repeat(ANNOUNCEMENT_SEARCH_MAX + 50);
    expect(parseAnnouncementsState(de(`q=${longo}`)).q).toHaveLength(ANNOUNCEMENT_SEARCH_MAX);
  });

  it("parâmetro repetido (?q=a&q=b) usa o primeiro em vez de virar erro", () => {
    // Um array atravessando o safeParse viraria banner de erro no lugar da lista.
    const params: Record<string, string[]> = { q: ["primeiro", "segundo"] };
    expect(parseAnnouncementsState((k) => params[k]).q).toBe("primeiro");
  });
});

describe("buildAnnouncementsHref — só o que difere do padrão entra na URL", () => {
  it("estado padrão devolve a rota limpa", () => {
    expect(
      buildAnnouncementsHref({ state: null, kind: null, q: "", ord: DEFAULT_ORD, page: 1 }),
    ).toBe("/avisos");
  });

  it("monta o recorte completo", () => {
    expect(
      buildAnnouncementsHref({
        state: "RASCUNHO",
        kind: "NOVIDADE",
        q: "beta",
        ord: "inicio",
        page: 2,
      }),
    ).toBe("/avisos?estado=RASCUNHO&tipo=NOVIDADE&q=beta&ord=inicio&p=2");
  });

  it("página 1 e ordenação padrão não sujam a URL", () => {
    expect(buildAnnouncementsHref({ state: "PUBLICADO", ord: DEFAULT_ORD, page: 1 })).toBe(
      "/avisos?estado=PUBLICADO",
    );
  });

  it("ida e volta preserva o recorte", () => {
    const original = {
      state: "ARQUIVADO" as const,
      kind: "AVISO" as const,
      q: "cobrança",
      ord: "antigos" as const,
      page: 5,
    };
    const href = buildAnnouncementsHref(original);
    const query = href.slice(href.indexOf("?"));
    expect(parseAnnouncementsState(de(query))).toEqual(original);
  });
});
