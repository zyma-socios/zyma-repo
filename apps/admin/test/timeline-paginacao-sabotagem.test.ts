import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * SABOTAGEM DA LINHA DO TEMPO DO CLIENTE (Sprint 10, feature 10.2) —
 * GATE `testar-sistema:falhas`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * A PERGUNTA QUE ESTE ARQUIVO RESPONDE
 *
 * `readClientTimeline` funde TRÊS fontes com um cursor por DATA e `PAGINA + 1`
 * linhas por fonte. O docblock da função afirma que o `+ 1` é o que responde
 * "tem mais?" — e isso está certo. O que ele NÃO diz é o que acontece quando
 * duas linhas compartilham o MESMO instante em cima da fronteira da página.
 *
 * A aba existe para responder "o que aconteceu com esta clínica" — o commit do
 * sprint diz, com todas as letras, que é o registro que serviria numa denúncia.
 * Um registro que perde uma linha em silêncio é pior que nenhum: ele parece
 * completo.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE O EMPATE NÃO É HIPOTÉTICO
 *
 * `SubscriptionEvent.occurredAt` é `event.created` do Stripe — o instante do
 * FATO, não o do processamento. UM evento do Stripe que carrega DOIS fatos
 * (upgrade que também muda assentos, cancelamento agendado junto de troca de
 * status) grava DUAS linhas com o MESMO `occurredAt`, byte a byte: elas saem do
 * mesmo `new Date(event.created * 1000)` no mesmo `createMany`. O próprio
 * comentário do `sort` em `business-data-access.ts` nomeia o caso ("um webhook
 * que carrega dois fatos") — e resolve a ORDEM, que era o sintoma visível.
 * O CURSOR ficou de fora.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE É DUBLÊ E O QUE É REAL
 *
 * REAL: `lib/business-data-access.ts#readClientTimeline` (o merge, o corte, o
 * cursor) e `lib/timeline-acoes.ts` (a lista fechada de ações).
 *
 * DUBLÊ: o Prisma. O `findMany` falso implementa a semântica que importa e só
 * ela — filtro por tenant, `lt` ESTRITO no campo de data (que é o que o Prisma
 * gera), ordenação decrescente e `take`. Nenhum banco é tocado, nem o de dev.
 */

interface LinhaTrilha {
  id: string;
  targetTenantId: string;
  action: string;
  metadata: unknown;
  createdAt: Date;
  adminUserId: string;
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
  stripeEventId: string;
  occurredAt: Date;
}

interface LinhaPedido {
  id: string;
  tenantId: string;
  fromPlan: string | null;
  toPlan: string;
  interval: string;
  status: string;
  effectiveAt: Date | null;
  appliedAt: Date | null;
  createdAt: Date;
}

const h = vi.hoisted(() => ({
  trilha: [] as unknown[],
  assinatura: [] as unknown[],
  pedidos: [] as unknown[],
  /** Todo `where` que chegou ao Prisma — é assim que o corte é observado. */
  consultas: [] as { tabela: string; where: unknown; take: number }[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/env", () => ({
  getAdminEnv: () => ({ STRIPE_ADMIN_RESTRICTED_KEY: "sk_test_falsa" }),
  getAvgCostCentsPerConsult: () => 0,
}));
vi.mock("@/lib/email", () => ({ sendEmail: async () => {} }));

vi.mock("@repo/db", () => {
  /**
   * O `findMany` que o Prisma geraria para estas três consultas — e nada além.
   *
   * ⚠️ O `lt` é ESTRITO de propósito: é o operador que o código de produção
   * escolheu (`{ [campo]: { lt: antesDe } }`), e o ponto do arquivo inteiro é o
   * que esse "estrito" faz com um empate.
   */
  const tabela = (linhas: () => unknown[], campoTenant: string, campoData: string) => ({
    findMany: async ({
      where,
      take,
    }: {
      where: Record<string, unknown>;
      take: number;
      orderBy?: unknown;
      select?: unknown;
    }) => {
      h.consultas.push({ tabela: campoData, where, take });
      /*
       * ⚠️ ACEITA `lt` E `lte`, e a diferença é o conserto do S10-A.
       *
       * O dublê nasceu só com `lt` porque era o que a produção usava — e era
       * justamente o operador estrito que fazia o gêmeo da borda evaporar. O
       * conserto trocou para `lte` no banco (trazendo os empates de volta) com o
       * corte fino por `(data, id)` na memória. Um dublê que só entendesse `lt`
       * mediria o mundo antigo e daria verde ao defeito.
       */
      const faixa = where[campoData] as { lt?: Date; lte?: Date } | undefined;
      const corte = faixa?.lt ?? faixa?.lte;
      const inclusivo = faixa?.lte !== undefined;
      const acoes = (where.action as { in?: string[] } | undefined)?.in;

      const filtradas = (linhas() as Record<string, unknown>[])
        .filter((l) => l[campoTenant] === where[campoTenant])
        .filter((l) => (acoes ? acoes.includes(l.action as string) : true))
        .filter((l) => {
          if (!corte) return true;
          const t = (l[campoData] as Date).getTime();
          return inclusivo ? t <= corte.getTime() : t < corte.getTime();
        })
        .sort((a, b) => (b[campoData] as Date).getTime() - (a[campoData] as Date).getTime());

      return filtradas.slice(0, take);
    },
  });

  return {
    Prisma: {},
    prisma: {
      adminAuditLog: {
        ...tabela(() => h.trilha, "targetTenantId", "createdAt"),
        create: async () => ({}),
      },
      subscriptionEvent: tabela(() => h.assinatura, "tenantId", "occurredAt"),
      planChangeIntent: tabela(() => h.pedidos, "tenantId", "createdAt"),
    },
    resolveTenantAdminEmails: async () => ({ emails: [], clinicName: null }),
    recordAdminSupportReply: async () => ({}),
    searchTermVariants: (t: string) => [t],
  };
});

const { TIMELINE_PAGINA, readClientTimeline } = await import("@/lib/business-data-access");
type TimelineCursor = NonNullable<
  Awaited<ReturnType<typeof readClientTimeline>>["proximoCursor"]
>;

/* ══════════════════════════════════════════════════════════════════════════
 * FIXTURES
 * ══════════════════════════════════════════════════════════════════════════ */

const TENANT = "org_andorinha";
/** Zero absoluto dos cenários — nenhuma data do calendário real envolvida. */
const T0 = new Date("2026-08-01T12:00:00.000Z").getTime();
const emT = (offsetMs: number) => new Date(T0 + offsetMs);

let seq = 0;

function evento(occurredAt: Date, over: Partial<LinhaAssinatura> = {}): LinhaAssinatura {
  return {
    id: `se_${String(++seq).padStart(3, "0")}`,
    tenantId: TENANT,
    kind: "ASSENTOS_ALTERADOS",
    fromQuantity: 1,
    toQuantity: 2,
    fromPlan: null,
    toPlan: null,
    fromStatus: null,
    toStatus: null,
    stripeEventId: "evt_1",
    occurredAt,
    ...over,
  };
}

function trilha(createdAt: Date, over: Partial<LinhaTrilha> = {}): LinhaTrilha {
  return {
    id: `al_${String(++seq).padStart(3, "0")}`,
    targetTenantId: TENANT,
    action: "tenant.suspended",
    metadata: { reason: "INADIMPLENCIA" },
    createdAt,
    adminUserId: "adm_0",
    ...over,
  };
}

function pedido(createdAt: Date, over: Partial<LinhaPedido> = {}): LinhaPedido {
  return {
    id: `pci_${String(++seq).padStart(3, "0")}`,
    tenantId: TENANT,
    fromPlan: "SOLO",
    toPlan: "CLINICA",
    interval: "month",
    status: "APLICADO",
    effectiveAt: null,
    appliedAt: null,
    createdAt,
    ...over,
  };
}

/** Percorre a paginação até o fim, como a aba faz, e devolve TODOS os ids. */
async function varrerTudo(maxPaginas = 10): Promise<{ ids: string[]; paginas: number }> {
  const ids: string[] = [];
  let cursor: TimelineCursor | undefined;
  let paginas = 0;

  for (let i = 0; i < maxPaginas; i++) {
    const pagina = await readClientTimeline({ tenantId: TENANT, antesDe: cursor });
    paginas += 1;
    ids.push(...pagina.eventos.map((e) => e.id));
    if (!pagina.temMais || pagina.proximoCursor === null) break;
    cursor = pagina.proximoCursor;
  }
  return { ids, paginas };
}

beforeEach(() => {
  h.trilha.length = 0;
  h.assinatura.length = 0;
  h.pedidos.length = 0;
  h.consultas.length = 0;
  seq = 0;
});

/* ══════════════════════════════════════════════════════════════════════════
 * 1. A JANELA, ANTES DE SABOTAR NADA
 * ══════════════════════════════════════════════════════════════════════════ */

describe("1. A janela e o `+1`: o que a função acerta", () => {
  it("uma página cheia é distinguível do fim do histórico", async () => {
    for (let i = 0; i < TIMELINE_PAGINA; i++) h.assinatura.push(evento(emT(-i * 1000)));

    const pagina = await readClientTimeline({ tenantId: TENANT });
    expect(pagina.eventos).toHaveLength(TIMELINE_PAGINA);
    // Exatamente PAGINA linhas no banco: não há mais nada, e a aba diz isso.
    expect(pagina.temMais).toBe(false);
  });

  it("com uma linha a mais, `temMais` acende — o `+1` de cada fonte funciona", async () => {
    for (let i = 0; i < TIMELINE_PAGINA + 1; i++) h.assinatura.push(evento(emT(-i * 1000)));

    const pagina = await readClientTimeline({ tenantId: TENANT });
    expect(pagina.temMais).toBe(true);
    // O cursor é o PAR `(data, id)` desde o conserto do S10-A — data sozinha era
    // exatamente o que perdia o gêmeo da borda.
    expect(pagina.proximoCursor?.ocorridoEm).toEqual(emT(-(TIMELINE_PAGINA - 1) * 1000));
    expect(pagina.proximoCursor?.id).toBeTypeOf("string");
  });

  it("cada fonte busca PAGINA+1, nunca a tabela inteira", async () => {
    h.assinatura.push(evento(emT(0)));
    await readClientTimeline({ tenantId: TENANT });

    expect(h.consultas).toHaveLength(3);
    for (const c of h.consultas) expect(c.take).toBe(TIMELINE_PAGINA + 1);
  });

  it("as três fontes se intercalam por data, e não por fonte", async () => {
    h.assinatura.push(evento(emT(-2000)));
    h.trilha.push(trilha(emT(-1000)));
    h.pedidos.push(pedido(emT(-3000)));

    const pagina = await readClientTimeline({ tenantId: TENANT });
    expect(pagina.eventos.map((e) => e.fonte)).toEqual([
      "painel",
      "assinatura",
      "pedido_da_clinica",
    ]);
  });

  it("sem empate na fronteira, a varredura completa não perde nem repete", async () => {
    const total = TIMELINE_PAGINA * 2 + 3;
    for (let i = 0; i < total; i++) h.assinatura.push(evento(emT(-i * 1000)));

    const { ids, paginas } = await varrerTudo();
    expect(paginas).toBe(3);
    expect(ids).toHaveLength(total);
    expect(new Set(ids).size).toBe(total); // nenhuma repetição
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * 2. S10-A FECHADO — O EMPATE NA FRONTEIRA DA PÁGINA
 *
 * ⚠️ ESTE BLOCO ERA A REPRODUÇÃO DO DEFEITO. Agora é a prova do conserto, e o
 * histórico fica porque ele explica o que o cursor composto compra.
 *
 * O DEFEITO: o cursor era só `ocorridoEm` do último item da página, e a página
 * seguinte buscava `< cursor` (ESTRITO). Quando o item 25 e o 26 dividiam o
 * mesmo instante — um webhook que carrega dois fatos —, o 26 não era `< 25`.
 * Ele evaporava, e `temMais` da página seguinte respondia `false`: a aba dizia
 * "acabou" sobre um histórico que continuava.
 *
 * O CONSERTO: cursor `(data, id)`. O banco corta frouxo (`lte`, trazendo os
 * empates de volta) e o corte fino acontece na memória contra o par completo,
 * que é único por construção. Frouxar sem o par teria trocado a perda pela
 * repetição — e há teste para os dois lados.
 * ══════════════════════════════════════════════════════════════════════════ */

describe("2. S10-A fechado: empate de instante na fronteira da página", () => {
  /**
   * 24 fatos distintos + DOIS no mesmo milissegundo, exatamente na dobra.
   *
   * É o desenho do webhook que carrega dois fatos: os dois eventos saem do
   * mesmo `event.created`, então o `occurredAt` é idêntico — não "próximo".
   */
  function semearEmpateNaDobra() {
    for (let i = 0; i < TIMELINE_PAGINA - 1; i++) h.assinatura.push(evento(emT(-i * 1000)));
    const instanteCompartilhado = emT(-TIMELINE_PAGINA * 1000);
    h.assinatura.push(
      evento(instanteCompartilhado, { kind: "PLANO_ALTERADO", stripeEventId: "evt_gemeo" }),
    );
    h.assinatura.push(
      evento(instanteCompartilhado, { kind: "ASSENTOS_ALTERADOS", stripeEventId: "evt_gemeo" }),
    );
    return instanteCompartilhado;
  }

  it("os dois fatos gêmeos existem no banco e nascem do MESMO evento do Stripe", () => {
    semearEmpateNaDobra();
    const gemeos = (h.assinatura as LinhaAssinatura[]).filter(
      (e) => e.stripeEventId === "evt_gemeo",
    );
    expect(gemeos).toHaveLength(2);
    expect(gemeos[0]!.occurredAt.getTime()).toBe(gemeos[1]!.occurredAt.getTime());
  });

  it("a página 1 leva UM dos gêmeos e o cursor sai com o instante compartilhado", async () => {
    const instante = semearEmpateNaDobra();

    const pagina = await readClientTimeline({ tenantId: TENANT });
    expect(pagina.eventos).toHaveLength(TIMELINE_PAGINA);
    expect(pagina.temMais).toBe(true);
    expect(pagina.proximoCursor?.ocorridoEm).toEqual(instante);
    // O `id` no cursor é o que distingue os dois gêmeos — sem ele, a página 2
    // não teria como saber QUAL dos dois já foi mostrado.
    expect(pagina.proximoCursor?.id).toMatch(/^assinatura:/);

    const gemeosNaPagina = pagina.eventos.filter((e) => e.dados.stripeEventId === "evt_gemeo");
    expect(gemeosNaPagina).toHaveLength(1);
  });

  it("a página 2 TRAZ o segundo gêmeo — ele não evapora mais", async () => {
    const instante = semearEmpateNaDobra();
    const p1 = await readClientTimeline({ tenantId: TENANT });

    const p2 = await readClientTimeline({ tenantId: TENANT, antesDe: p1.proximoCursor! });

    expect(p2.eventos).toHaveLength(1);
    expect(p2.eventos[0]!.dados.stripeEventId).toBe("evt_gemeo");
    // E a causa do conserto, sem intermediários: o corte no banco virou
    // INCLUSIVO, para os empates voltarem e serem filtrados pelo par completo.
    const daAssinatura = h.consultas.filter((c) => c.tabela === "occurredAt").at(-1)!;
    const corte = daAssinatura.where as { occurredAt: { lte?: Date } };
    expect(corte.occurredAt.lte).toEqual(instante);
  });

  it("e NÃO repete: o gêmeo da página 1 não volta na página 2", async () => {
    semearEmpateNaDobra();
    const p1 = await readClientTimeline({ tenantId: TENANT });
    const p2 = await readClientTimeline({ tenantId: TENANT, antesDe: p1.proximoCursor! });

    // O outro lado da moeda: frouxar o corte sem comparar o `id` teria trocado
    // a perda pela repetição, que é igualmente errado numa linha do tempo.
    const idsP1 = new Set(p1.eventos.map((e) => e.id));
    for (const e of p2.eventos) expect(idsP1.has(e.id)).toBe(false);
  });

  it(
    "S10-A: nenhum evento some entre páginas (varredura completa == banco completo)",
    async () => {
      semearEmpateNaDobra();
      const total = h.assinatura.length;

      const { ids } = await varrerTudo();

      expect(new Set(ids).size).toBe(total);
    },
  );

  it("S10-A: os DOIS gêmeos aparecem na varredura completa", async () => {
    semearEmpateNaDobra();
    const { ids } = await varrerTudo();

    const gemeos = (h.assinatura as LinhaAssinatura[])
      .filter((e) => e.stripeEventId === "evt_gemeo")
      .map((e) => `assinatura:${e.id}`);

    for (const id of gemeos) expect(ids).toContain(id);
  });

  it("o empate ENTRE FONTES perde igual — não é problema de uma tabela só", async () => {
    for (let i = 0; i < TIMELINE_PAGINA - 1; i++) h.assinatura.push(evento(emT(-i * 1000)));
    const instante = emT(-TIMELINE_PAGINA * 1000);
    // A suspensão gravada pelo painel e o STATUS_ALTERADO que o Stripe mandou
    // no mesmo instante: fontes diferentes, mesmo milissegundo, mesma dobra.
    h.assinatura.push(evento(instante, { kind: "STATUS_ALTERADO" }));
    h.trilha.push(trilha(instante));

    const { ids } = await varrerTudo();
    // 26 linhas no banco, 26 vistas. O par `(data, id)` é comparável ENTRE
    // fontes porque o id normalizado carrega o prefixo da fonte.
    expect(ids).toHaveLength(TIMELINE_PAGINA + 1);
    expect(new Set(ids).size).toBe(TIMELINE_PAGINA + 1);
  });

  it("empate FORA da dobra não perde nada — o defeito é da fronteira, não do empate", async () => {
    const instante = emT(-5000);
    h.assinatura.push(evento(instante));
    h.assinatura.push(evento(instante));
    h.assinatura.push(evento(emT(-1000)));

    const { ids } = await varrerTudo();
    expect(ids).toHaveLength(3);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * 3. O OUTRO LADO DA MESMA MOEDA: repetição
 *
 * Trocar `lt` por `lte` conserta a perda e cria uma duplicata. O par de testes
 * existe para o conserto não trocar um defeito por outro: o cursor precisa ser
 * COMPOSTO (instante + id), e não mudar de operador.
 * ══════════════════════════════════════════════════════════════════════════ */

describe("3. A varredura nunca repete um evento (o lado que o `lt` acerta)", () => {
  it("três páginas cheias, nenhum id visto duas vezes", async () => {
    for (let i = 0; i < TIMELINE_PAGINA * 3; i++) h.assinatura.push(evento(emT(-i * 1000)));

    const { ids } = await varrerTudo();
    expect(ids).toHaveLength(new Set(ids).size);
  });

  it("com empates espalhados fora da dobra, ainda não repete", async () => {
    for (let i = 0; i < 12; i++) {
      h.assinatura.push(evento(emT(-i * 1000)));
      h.trilha.push(trilha(emT(-i * 1000)));
    }

    const { ids } = await varrerTudo();
    expect(ids).toHaveLength(new Set(ids).size);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * 4. DADO SUJO — a aba lê o que o webhook e a trilha gravaram, e nem tudo é bonito
 * ══════════════════════════════════════════════════════════════════════════ */

describe("4. Dado sujo e borda: a leitura não pode explodir", () => {
  it("`metadata` nula na trilha vira objeto vazio, não `null`", async () => {
    h.trilha.push(trilha(emT(0), { metadata: null }));

    const pagina = await readClientTimeline({ tenantId: TENANT });
    expect(pagina.eventos[0]!.dados).toEqual({ adminUserId: "adm_0" });
  });

  it("`metadata` que não é objeto não derruba a página inteira", async () => {
    h.trilha.push(trilha(emT(0), { metadata: "referência solta" }));

    const pagina = await readClientTimeline({ tenantId: TENANT });
    expect(pagina.eventos).toHaveLength(1);
  });

  it("evento de assinatura com TODOS os campos nulos ainda é uma linha legível", async () => {
    h.assinatura.push(
      evento(emT(0), {
        kind: "RENOVACAO",
        fromQuantity: null,
        toQuantity: null,
        fromPlan: null,
        toPlan: null,
        fromStatus: null,
        toStatus: null,
      }),
    );

    const pagina = await readClientTimeline({ tenantId: TENANT });
    expect(pagina.eventos[0]!.tipo).toBe("RENOVACAO");
    expect(pagina.eventos[0]!.fonte).toBe("assinatura");
  });

  it("evento com data no FUTURO (relógio do Stripe adiantado) vai para o topo, não some", async () => {
    h.assinatura.push(evento(emT(0)));
    h.assinatura.push(evento(emT(60 * 60 * 1000), { kind: "PLANO_ALTERADO" }));

    const pagina = await readClientTimeline({ tenantId: TENANT });
    expect(pagina.eventos[0]!.tipo).toBe("PLANO_ALTERADO");
    expect(pagina.eventos).toHaveLength(2);
  });

  it("clínica de 2025 sem evento nenhum: página vazia e honesta, sem cursor", async () => {
    const pagina = await readClientTimeline({ tenantId: TENANT });
    expect(pagina.eventos).toHaveLength(0);
    expect(pagina.temMais).toBe(false);
    expect(pagina.proximoCursor).toBeNull();
  });

  it("a aba só lê o tenant pedido — o `where` carrega o tenant nas TRÊS fontes", async () => {
    h.assinatura.push(evento(emT(0), { tenantId: "org_vizinha" }));
    h.trilha.push(trilha(emT(0), { targetTenantId: "org_vizinha" }));
    h.pedidos.push(pedido(emT(0), { tenantId: "org_vizinha" }));

    const pagina = await readClientTimeline({ tenantId: TENANT });
    expect(pagina.eventos).toHaveLength(0);
    expect(h.consultas.map((c) => (c.where as Record<string, unknown>)).map((w) =>
      w.tenantId ?? w.targetTenantId,
    )).toEqual([TENANT, TENANT, TENANT]);
  });

  it("ações de LEITURA não entram na linha do tempo (a lista fechada é aplicada no `where`)", async () => {
    const where = h.consultas;
    h.trilha.push(trilha(emT(0), { action: "client.viewed" }));
    h.trilha.push(trilha(emT(-1000), { action: "tenant.suspended" }));

    const pagina = await readClientTimeline({ tenantId: TENANT });
    expect(pagina.eventos.map((e) => e.tipo)).toEqual(["tenant.suspended"]);
    expect((where[0]!.where as { action: { in: string[] } }).action.in).not.toContain(
      "client.viewed",
    );
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * 5. WEBHOOK ATRASADO TRÊS DIAS — o que a paginação faz com um fato antigo
 *    que CHEGA depois
 * ══════════════════════════════════════════════════════════════════════════ */

describe("5. O fato antigo que chega depois (reentrega de até 3 dias)", () => {
  it("entra na posição CRONOLÓGICA, e não no fim da fila de inserção", async () => {
    h.assinatura.push(evento(emT(0), { kind: "RENOVACAO" }));
    h.assinatura.push(evento(emT(-2000), { kind: "PLANO_ALTERADO" }));
    // Chega por último, datado no meio: é o `occurredAt` que decide, não a
    // ordem de gravação.
    h.assinatura.push(evento(emT(-1000), { kind: "ASSENTOS_ALTERADOS" }));

    const pagina = await readClientTimeline({ tenantId: TENANT });
    expect(pagina.eventos.map((e) => e.tipo)).toEqual([
      "RENOVACAO",
      "ASSENTOS_ALTERADOS",
      "PLANO_ALTERADO",
    ]);
  });

  it("⚠️ mas se ele chega EMPATADO com o cursor de uma página já servida, some", async () => {
    for (let i = 0; i < TIMELINE_PAGINA - 1; i++) h.assinatura.push(evento(emT(-i * 1000)));
    const dobra = emT(-TIMELINE_PAGINA * 1000);
    h.assinatura.push(evento(dobra, { kind: "STATUS_ALTERADO" }));

    const p1 = await readClientTimeline({ tenantId: TENANT });
    expect(p1.temMais).toBe(false); // exatamente 25 linhas: a aba diz "acabou"

    // O atrasado chega agora, datado no MESMO instante da última linha servida.
    h.assinatura.push(evento(dobra, { kind: "CANCELAMENTO_AGENDADO" }));

    // Recarregar a aba conserta (a página 1 é recalculada)…
    const p1DeNovo = await readClientTimeline({ tenantId: TENANT });
    expect(p1DeNovo.temMais).toBe(true);
    // …mas quem já estava com a página aberta e clicou "carregar mais" não vê.
    const p2 = await readClientTimeline({ tenantId: TENANT, antesDe: p1.proximoCursor! });
    expect(p2.eventos).toHaveLength(0);
  });
});
