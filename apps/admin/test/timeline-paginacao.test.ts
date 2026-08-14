import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ✅ TRAVA — A PAGINAÇÃO DA LINHA DO TEMPO NÃO PERDE EVENTO NO EMPATE DE DATA.
 * Sprint 10, feature 10.2, acceptance criterion "Nenhum teto silencioso: a
 * janela é declarada e a aba diz quando há mais". Escrito pelo gate
 * `testar-sistema:features` (13/08/2026) como REPRODUÇÃO; virou trava com o
 * conserto do B90, no mesmo dia.
 *
 * ⚠️ ESTE CABEÇALHO JÁ MENTIU, E A MENTIRA DUROU UM DIA. Ele dizia "NASCE
 * VERMELHO, de propósito" e os testes se chamavam "o gêmeo SOME entre as duas
 * páginas" — depois de o defeito estar consertado e o arquivo estar VERDE. Os
 * corpos foram atualizados no conserto; os nomes e o cabeçalho, não.
 *
 * É a família do B100 pela porta oposta. O B100 afirmava um conserto que não
 * existia; isto afirmava um defeito que não existe mais. E esta é a versão
 * PIOR: mentira contra o produto faz alguém investigar e descobrir; mentira A
 * FAVOR fica verde, e ninguém desconfia de verde. Achado pela re-emissão do
 * gate `testar-sistema:falhas` — ver B124.
 *
 * A régua que sobra disto: quando um teste de reprodução vira trava, o NOME
 * muda junto com o corpo. Nome de teste é documentação executável, e
 * documentação que descreve o mundo errado é pior que documentação nenhuma.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O DEFEITO QUE ESTE ARQUIVO IMPEDE DE VOLTAR, EM TRÊS PASSOS
 *
 * 1. `readClientTimeline` ordena o merge por data e DESEMPATA POR `id`, e o
 *    comentário no código diz por quê: "dois eventos no mesmo milissegundo (um
 *    webhook que carrega dois fatos)". O empate é conhecido e esperado —
 *    `derivarEventosDaAssinatura` carimba TODOS os eventos de um mesmo webhook
 *    com o mesmo `evento.criadoEm`, então um upgrade que muda assentos E plano
 *    nasce como duas linhas rigorosamente simultâneas.
 *
 * 2. O cursor da página seguinte, porém, é SÓ A DATA (`proximoCursor` = a data
 *    do mais antigo da página), e a query seguinte filtra por `lt: antesDe`.
 *
 * 3. Quando o par empatado cai EM CIMA da borda da janela — um evento entra
 *    como 25º, o gêmeo ficaria em 26º — a página 2 pede "estritamente anterior
 *    a T" e o gêmeo, que também ocorreu em T, NUNCA MAIS APARECE.
 *
 * O desempate por `id` estabiliza a ORDEM, que era o problema que ele foi
 * escrito para resolver; ele não alcança o CURSOR, que continua sendo só a
 * data. `temMais` diz `true`, o operador clica em "Ver eventos mais antigos" —
 * e o evento sumiu. É exatamente o teto silencioso que o critério proíbe, com o
 * agravante de a aba afirmar que há mais e depois não entregar.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ISTO IMPORTA NESTA ABA ESPECIFICAMENTE
 *
 * A aba existe para responder "o que aconteceu com esta clínica" numa denúncia
 * ou numa divergência de cobrança. Um registro que às vezes omite uma linha, sem
 * dizer que omitiu, responde pior do que não existir — quem lê acredita.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O CONSERTO NÃO É DESTE GATE (o qa-tester não mexe em código de produção).
 * As formas conhecidas: cursor COMPOSTO (data + id, com `OR` no where, que é o
 * padrão de keyset pagination), ou cortar a página no limite do empate em vez
 * de no 25º item. NENHUM banco é tocado por este arquivo.
 */

interface LinhaTrilha {
  id: string;
  action: string;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
  adminUserId: string;
  targetTenantId: string;
}

interface LinhaAssinatura {
  id: string;
  tenantId: string;
  kind: string;
  fromQuantity: number | null;
  toQuantity: number | null;
  fromPlan: string | null;
  toPlan: string | null;
  fromStatus: string | null;
  toStatus: string | null;
  stripeEventId: string | null;
  occurredAt: Date;
}

const h = vi.hoisted(() => ({
  trilha: [] as LinhaTrilha[],
  assinatura: [] as LinhaAssinatura[],
}));

vi.mock("server-only", () => ({}));

/**
 * Prisma falso, e ele HONRA `where`, `orderBy` e `take` — sem isso o teste
 * mediria o dublê e não o código. O `lt` do cursor é aplicado exatamente como o
 * Postgres o aplicaria: estritamente menor.
 */
vi.mock("@repo/db", () => {
  /*
   * ⚠️ ACEITA `lt` E `lte`. O dublê nasceu só com `lt` porque era o operador da
   * produção — e era ele que perdia o gêmeo da borda. O conserto trocou para
   * `lte` no banco, com o corte fino por `(data, id)` na memória; um dublê que
   * só entendesse `lt` mediria o mundo antigo e daria verde ao defeito.
   */
  const janela = <T>(
    linhas: T[],
    data: (l: T) => Date,
    faixa: { lt?: Date; lte?: Date } | undefined,
    take: number,
  ) =>
    linhas
      .filter((l) => {
        const t = data(l).getTime();
        if (faixa?.lte) return t <= faixa.lte.getTime();
        if (faixa?.lt) return t < faixa.lt.getTime();
        return true;
      })
      .sort((a, b) => data(b).getTime() - data(a).getTime())
      .slice(0, take);

  /** A forma do `findMany` que o dublê precisa entender. */
  type Consulta = {
    where: {
      targetTenantId?: string;
      tenantId?: string;
      createdAt?: { lt?: Date; lte?: Date };
      occurredAt?: { lt?: Date; lte?: Date };
    };
    take: number;
  };

  return {
    prisma: {
      adminAuditLog: {
        findMany: async ({ where, take }: Consulta) =>
          janela(
            h.trilha.filter((l) => l.targetTenantId === where.targetTenantId),
            (l) => l.createdAt,
            where.createdAt,
            take,
          ),
      },
      subscriptionEvent: {
        findMany: async ({ where, take }: Consulta) =>
          janela(
            h.assinatura.filter((l) => l.tenantId === where.tenantId),
            (l) => l.occurredAt,
            where.occurredAt,
            take,
          ),
      },
      planChangeIntent: {
        findMany: async () => [],
      },
    },
  };
});

const { readClientTimeline, TIMELINE_PAGINA } = await import("@/lib/business-data-access");

const TENANT = "t1";
const BASE = new Date("2026-08-12T10:00:00.000Z").getTime();

/** Evento de assinatura no instante `ms`, com id previsível. */
function evento(id: string, ms: number): LinhaAssinatura {
  return {
    id,
    tenantId: TENANT,
    kind: "ASSENTOS_ALTERADOS",
    fromQuantity: 1,
    toQuantity: 2,
    fromPlan: null,
    toPlan: null,
    fromStatus: null,
    toStatus: null,
    stripeEventId: "evt_1",
    occurredAt: new Date(ms),
  };
}

beforeEach(() => {
  h.trilha = [];
  h.assinatura = [];
});

describe("linha do tempo — paginação com empate de data (Sprint 10, 10.2)", () => {
  /**
   * Fixa a premissa antes de acusar: um webhook só produz eventos com o MESMO
   * `occurredAt`, porque `derivarEventosDaAssinatura` carimba todos com
   * `evento.criadoEm`. Se um dia isso mudar, o defeito abaixo muda de forma.
   */
  it("a janela declarada é 25 — o número que o teste usa vem do código", () => {
    expect(TIMELINE_PAGINA).toBe(25);
  });

  it("página cheia SEM empate na borda: a segunda página entrega o resto", () => {
    // 30 eventos, todos em instantes distintos (1 ms de distância).
    for (let i = 0; i < 30; i++) h.assinatura.push(evento(`e${i}`, BASE - i * 1000));

    return (async () => {
      const p1 = await readClientTimeline({ tenantId: TENANT });
      expect(p1.eventos).toHaveLength(25);
      expect(p1.temMais).toBe(true);

      const p2 = await readClientTimeline({ tenantId: TENANT, antesDe: p1.proximoCursor! });
      const vistos = new Set([...p1.eventos, ...p2.eventos].map((e) => e.id));
      expect(vistos.size).toBe(30);
    })();
  });

  /**
   * ✅ O CASO QUE ERA O DEFEITO. Dois eventos do MESMO webhook (mesmo instante)
   * caem na borda: um é o 25º, o outro seria o 26º. Com o cursor só de data, a
   * página 2 pedia `< T` e o gêmeo evaporava; com o par `(data, id)` ele vem.
   *
   * ⚠️ Este comentário ficou para trás quando o B124 reescreveu o cabeçalho e os
   * NOMES deste arquivo — ele seguia dizendo "🔴 O DEFEITO … o gêmeo evapora"
   * logo acima de um teste verde que prova o contrário. Resíduo achado na
   * rerodada do gate de 14/08. A régua do B124 vale para o arquivo INTEIRO, e
   * não só para o que o relatório de execução imprime.
   */
  it("empate NA BORDA: o gêmeo do 25º aparece na página 2 — não some", async () => {
    // 24 eventos mais recentes, distintos.
    for (let i = 0; i < 24; i++) h.assinatura.push(evento(`novo${i}`, BASE - i * 1000));
    // O par simultâneo — um webhook que mudou assentos E plano no mesmo instante.
    const T = BASE - 24 * 1000;
    h.assinatura.push(evento("gemeoA", T));
    h.assinatura.push(evento("gemeoB", T));
    // E algo mais antigo, para a página 2 não ficar vazia por outro motivo.
    for (let i = 0; i < 5; i++) h.assinatura.push(evento(`velho${i}`, T - (i + 1) * 1000));

    const p1 = await readClientTimeline({ tenantId: TENANT });
    expect(p1.eventos).toHaveLength(25);
    expect(p1.temMais).toBe(true);

    const p2 = await readClientTimeline({ tenantId: TENANT, antesDe: p1.proximoCursor! });

    const vistos = new Set([...p1.eventos, ...p2.eventos].map((e) => e.id));
    const total = h.assinatura.length; // 24 + 2 + 5 = 31

    expect(
      vistos.size,
      `os dois gêmeos ocorreram no mesmo instante e um deles ficou na borda da ` +
        `página; o cursor é só a DATA (\`lt\`), então a página 2 nunca o alcança. ` +
        `Vistos ${vistos.size} de ${total}. Sumiu: ` +
        `${h.assinatura.map((e) => e.id).filter((id) => !vistos.has(id)).join(", ")}`,
    ).toBe(total);
  });

  /**
   * A mesma classe, atravessando FONTES: a trilha e a assinatura registram o
   * mesmo instante. É o caso real de uma suspensão cuja reativação dispara
   * webhook de status no mesmo segundo.
   */
  it("empate na borda ENTRE FONTES diferentes também não perde nada", async () => {
    for (let i = 0; i < 24; i++) h.assinatura.push(evento(`novo${i}`, BASE - i * 1000));
    const T = BASE - 24 * 1000;
    h.assinatura.push(evento("doStripe", T));
    h.trilha.push({
      id: "doPainel",
      action: "tenant.suspended",
      metadata: { reason: "INADIMPLENCIA" },
      createdAt: new Date(T),
      adminUserId: "a1",
      targetTenantId: TENANT,
    });
    for (let i = 0; i < 5; i++) h.assinatura.push(evento(`velho${i}`, T - (i + 1) * 1000));

    const p1 = await readClientTimeline({ tenantId: TENANT });
    const p2 = await readClientTimeline({ tenantId: TENANT, antesDe: p1.proximoCursor! });
    const vistos = new Set([...p1.eventos, ...p2.eventos].map((e) => e.id));

    expect(
      vistos.has("assinatura:doStripe") && vistos.has("trilha:doPainel"),
      "a suspensão do painel e o evento do Stripe aconteceram no mesmo instante; " +
        "um dos dois ficou na borda e não aparece em nenhuma das duas páginas",
    ).toBe(true);
  });
});
