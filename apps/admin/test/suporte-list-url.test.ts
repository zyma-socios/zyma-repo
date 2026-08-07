import { describe, expect, it } from "vitest";
import {
  DEFAULT_ORD,
  MAX_PAGE,
  buildSupportHref,
  parseSupportListState,
} from "@/app/(admin)/suporte/_components/list-url";
import { tempoDeEspera } from "@/lib/tempo-de-espera";

/**
 * O ESTADO DA FILA NA URL, e o texto da coluna que mais se varre.
 *
 * Sem banco e sem DOM: os dois módulos são puros justamente para que as regras
 * — "valor inválido cai no padrão, nunca derruba a página" e "o padrão não vai
 * para a querystring" — sejam provadas sem montar tela nenhuma.
 *
 * A lição vem do sprint 1: busca, ordenação e o helper de URL da lista de
 * clientes entraram sem uma trava sequer, e dois defeitos passaram por três
 * gates antes de alguém escrever o teste que os pegou.
 */

/** Fonte de parâmetros a partir de uma querystring, como o servidor entrega. */
function de(qs: string) {
  const p = new URLSearchParams(qs);
  return (chave: string) => p.get(chave);
}

describe("parseSupportListState", () => {
  it("URL limpa: fila, página 1, sem filtro", () => {
    expect(parseSupportListState(de(""))).toEqual({
      status: null,
      category: null,
      q: "",
      ord: DEFAULT_ORD,
      page: 1,
    });
  });

  it("o padrão é `fila` — mais antigo sem resposta primeiro", () => {
    expect(DEFAULT_ORD).toBe("fila");
  });

  it("lê os cinco eixos", () => {
    expect(parseSupportListState(de("status=ABERTO&cat=COBRANCA&q=nota&ord=recentes&p=3"))).toEqual(
      { status: "ABERTO", category: "COBRANCA", q: "nota", ord: "recentes", page: 3 },
    );
  });

  it("valor inválido cai no padrão em vez de virar erro", () => {
    // A URL é digitada à mão, colada de link velho e adulterada por bot. Um
    // banner de erro no lugar da fila seria pior que ignorar o parâmetro.
    const s = parseSupportListState(de("status=EXPLODIU&cat=??&ord=aleatorio"));
    expect(s.status).toBeNull();
    expect(s.category).toBeNull();
    expect(s.ord).toBe(DEFAULT_ORD);
  });

  it("página não numérica ou zero volta para 1", () => {
    expect(parseSupportListState(de("p=abc")).page).toBe(1);
    expect(parseSupportListState(de("p=0")).page).toBe(1);
    expect(parseSupportListState(de("p=-5")).page).toBe(1);
  });

  it("página absurda é limitada — `skip` maior que um int64 estoura o Prisma", () => {
    expect(parseSupportListState(de("p=99999999999999")).page).toBe(MAX_PAGE);
  });

  it("`?q=a&q=b` (array) usa o PRIMEIRO, não vira erro de validação", () => {
    const p = new URLSearchParams("q=primeiro&q=segundo");
    expect(parseSupportListState((k) => p.getAll(k)).q).toBe("primeiro");
  });

  it("busca acima do teto é TRUNCADA, não recusada", () => {
    const longa = "a".repeat(500);
    const s = parseSupportListState(de(`q=${longa}`));
    expect(s.q.length).toBe(120);
  });
});

describe("buildSupportHref", () => {
  it("sem recorte, a URL é limpa — `/suporte` é a fila inteira", () => {
    expect(buildSupportHref({})).toBe("/suporte");
    expect(buildSupportHref({ ord: DEFAULT_ORD, page: 1 })).toBe("/suporte");
  });

  it("só o que difere do padrão entra na querystring", () => {
    expect(buildSupportHref({ status: "ABERTO", ord: DEFAULT_ORD, page: 1 })).toBe(
      "/suporte?status=ABERTO",
    );
  });

  it("ida e volta: o que sai do build volta igual no parse", () => {
    const estado = {
      status: "EM_ANDAMENTO" as const,
      category: "DUVIDA" as const,
      q: "manutenção",
      ord: "antigos" as const,
      page: 4,
    };
    const href = buildSupportHref(estado);
    expect(parseSupportListState(de(href.split("?")[1] ?? ""))).toEqual(estado);
  });

  it("termo com curinga sobrevive à ida e volta pela URL", () => {
    // Quem escapa `%` é a camada de dados, não a URL — aqui o termo tem que
    // chegar inteiro, senão o escape do outro lado protege a coisa errada.
    const href = buildSupportHref({ q: "100% do plano" });
    expect(parseSupportListState(de(href.split("?")[1] ?? "")).q).toBe("100% do plano");
  });
});

describe("tempoDeEspera — a coluna que responde 'isso está parado demais?'", () => {
  const AGORA = new Date("2026-08-07T12:00:00.000Z");
  const atras = (ms: number) => new Date(AGORA.getTime() - ms).toISOString();

  it("menos de um minuto é 'agora'", () => {
    expect(tempoDeEspera(atras(30_000), AGORA)).toBe("agora");
  });

  it("minutos, horas e dias, com singular certo", () => {
    expect(tempoDeEspera(atras(5 * 60_000), AGORA)).toBe("há 5 min");
    expect(tempoDeEspera(atras(3_600_000), AGORA)).toBe("há 1 hora");
    expect(tempoDeEspera(atras(5 * 3_600_000), AGORA)).toBe("há 5 horas");
    expect(tempoDeEspera(atras(24 * 3_600_000), AGORA)).toBe("há 1 dia");
    expect(tempoDeEspera(atras(4 * 24 * 3_600_000), AGORA)).toBe("há 4 dias");
  });

  it("data no FUTURO vira 'agora', nunca 'há -2 horas'", () => {
    // Relógio do banco à frente do da aplicação, ou `lastMessageAt` adulterado.
    // Um número negativo na tela é um bug visível sem explicação.
    expect(tempoDeEspera(new Date(AGORA.getTime() + 7_200_000).toISOString(), AGORA)).toBe(
      "agora",
    );
  });

  it("data ilegível vira travessão, não `NaN`", () => {
    expect(tempoDeEspera("isto-não-é-data", AGORA)).toBe("—");
  });
});
