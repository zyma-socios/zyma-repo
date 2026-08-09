import { describe, expect, it } from "vitest";
import {
  DEFAULT_ORD,
  MAX_TRILHA,
  buildCouponsHref,
  cursorEmVigor,
  parseCouponsListState,
} from "@/app/(admin)/planos/_components/coupons-list-url";

/**
 * O ESTADO DA SEÇÃO DE CUPONS NA URL — com a diferença que separa esta lista das
 * outras três do painel: a paginação é POR CURSOR.
 *
 * O que estes testes travam não é o parser em si, é a decisão. As listas de
 * clientes, avisos e suporte paginam por `?p=N`, e o caminho de menor
 * resistência ao escrever a quarta é copiar a terceira. Só que o Stripe não
 * responde "quantas páginas há": responde `has_more` e um id de item. Um `?p=3`
 * aqui teria que ser simulado — três requests para mostrar uma página, e um
 * número que deixa de bater assim que alguém cria um cupom no meio.
 *
 * A trilha (`?cc=a,b,c`) é o caminho percorrido. Avançar empilha, voltar
 * desempilha, e o cursor em vigor é sempre o último. Sem DOM e sem rede: o
 * módulo é puro exatamente para que estas regras sejam provadas sem montar tela.
 */

/** Fonte de parâmetros a partir de uma querystring, como o servidor entrega. */
function de(qs: string) {
  const p = new URLSearchParams(qs);
  return (chave: string) => p.get(chave);
}

describe("parseCouponsListState", () => {
  it("URL limpa: sem recorte, primeira página, ordem do Stripe", () => {
    expect(parseCouponsListState(de(""))).toEqual({
      estado: "todos",
      validade: "todas",
      ord: DEFAULT_ORD,
      trilha: [],
    });
  });

  it("o padrão é `recentes` — a ordem que o Stripe já devolve", () => {
    expect(DEFAULT_ORD).toBe("recentes");
  });

  it("lê os três recortes e a trilha", () => {
    expect(
      parseCouponsListState(de("cest=ativos&cval=expirados&cord=codigo&cc=promo_a,promo_b")),
    ).toEqual({
      estado: "ativos",
      validade: "expirados",
      ord: "codigo",
      trilha: ["promo_a", "promo_b"],
    });
  });

  it("valor fora do domínio cai no padrão em vez de derrubar a página de planos", () => {
    // A seção é HÓSPEDE de `/planos`. Um `?cord=` inventado (link velho, URL
    // editada à mão, bot) não pode levar junto o catálogo de preços.
    expect(parseCouponsListState(de("cest=xpto&cval=nada&cord=inexistente"))).toEqual({
      estado: "todos",
      validade: "todas",
      ord: DEFAULT_ORD,
      trilha: [],
    });
  });

  it("parâmetro repetido: vale o primeiro, o resto é ruído", () => {
    expect(parseCouponsListState(de("cest=ativos&cest=inativos")).estado).toBe("ativos");
  });

  describe("a trilha é saneada — ela vai direto para `starting_after` do Stripe", () => {
    it("segmento vazio e espaço não viram cursor", () => {
      expect(parseCouponsListState(de("cc=promo_a,,%20,promo_b")).trilha).toEqual([
        "promo_a",
        "promo_b",
      ]);
    });

    it("segmento com caractere fora do formato de id é descartado", () => {
      // Um cursor com vírgula quebraria a própria serialização da trilha; um com
      // `/` ou `?` sairia daqui para a querystring do Stripe.
      expect(
        parseCouponsListState(de("cc=promo_ok,promo%2Fbarra,promo%3Fq,promo_ok2")).trilha,
      ).toEqual(["promo_ok", "promo_ok2"]);
    });

    it("trilha absurda é truncada no teto — URL adulterada não vira request gigante", () => {
      const enorme = Array.from({ length: MAX_TRILHA + 50 }, (_, i) => `promo_${i}`).join(",");
      expect(parseCouponsListState(de(`cc=${enorme}`)).trilha).toHaveLength(MAX_TRILHA);
    });

    it("`cc` ausente é primeira página, não erro", () => {
      expect(parseCouponsListState(de("cest=ativos")).trilha).toEqual([]);
    });
  });
});

describe("cursorEmVigor", () => {
  it("primeira página não manda cursor nenhum ao Stripe", () => {
    expect(cursorEmVigor(parseCouponsListState(de("")))).toBeNull();
  });

  it("o cursor em vigor é o ÚLTIMO da trilha, nunca o primeiro", () => {
    // O primeiro elemento é onde a navegação COMEÇOU. Mandar ele de volta ao
    // Stripe faria "Próxima" devolver eternamente a segunda página.
    expect(cursorEmVigor(parseCouponsListState(de("cc=promo_a,promo_b,promo_c")))).toBe(
      "promo_c",
    );
  });
});

describe("buildCouponsHref", () => {
  it("sem recorte, a URL é `/planos` limpa — a seção não polui a rota que a hospeda", () => {
    expect(buildCouponsHref({ estado: "todos", validade: "todas", ord: DEFAULT_ORD, trilha: [] }))
      .toBe("/planos");
  });

  it("só o que difere do padrão entra na querystring", () => {
    expect(
      buildCouponsHref({
        estado: "ativos",
        validade: "todas",
        ord: DEFAULT_ORD,
        trilha: [],
      }),
    ).toBe("/planos?cest=ativos");
  });

  it("a trilha viaja inteira — é ela que dá o `Anterior` que o cursor não tem", () => {
    expect(
      buildCouponsHref({ estado: "todos", validade: "todas", ord: DEFAULT_ORD, trilha: ["a", "b"] }),
    ).toBe("/planos?cc=a%2Cb");
  });

  it("ida e volta: o que foi construído é o que volta a ser lido", () => {
    const original = {
      estado: "inativos" as const,
      validade: "sem-prazo" as const,
      ord: "resgates" as const,
      trilha: ["promo_a", "promo_b"],
    };
    const href = buildCouponsHref(original);
    const qs = href.slice(href.indexOf("?") + 1);
    expect(parseCouponsListState(de(qs))).toEqual(original);
  });

  it("NUNCA emite número de página — nem na terceira posição da trilha", () => {
    /*
     * A garantia negativa que resume a decisão. Estar na "página 3" é um FATO
     * derivado (`trilha.length + 1`), e ele não pode vazar para a URL: um `?p=3`
     * na querystring seria um endereço para um lugar que o backend não sabe
     * atender — `listCoupons` só aceita `{ cursor }`.
     *
     * O dia em que alguém copiar a paginação numerada das outras três listas
     * para cá, é este teste que reprova.
     */
    const href = buildCouponsHref({
      estado: "todos",
      validade: "todas",
      ord: DEFAULT_ORD,
      trilha: ["promo_a", "promo_b"],
    });
    const params = new URLSearchParams(href.slice(href.indexOf("?") + 1));
    expect([...params.keys()]).toEqual(["cc"]);
    expect(params.get("p")).toBeNull();
  });
});
