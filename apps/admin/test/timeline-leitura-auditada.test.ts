import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ✅ TRAVA — A BORDA DA LINHA DO TEMPO: PORTÃO, TRILHA E CURSOR (Sprint 10, 10.2).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ESTE ARQUIVO EXISTE PORQUE TRÊS COISAS ERAM PROVADAS SÓ POR LEITURA
 *
 * `getClientTimeline` não tinha um único teste. A rerodada do gate
 * `testar-sistema:features` (14/08/2026) mediu por mutação o que isso custava,
 * e as três sobreviveram com a suíte inteira verde:
 *
 * | Mutação | O que ela apaga | Suíte |
 * |---|---|---|
 * | `if (…) await recordAdminAudit(…)` | a leitura da aba deixa de ser auditada | 972 ✅ |
 * | `if (false && …) antesDe = …` | o cursor da URL é ignorado: a paginação morre | 972 ✅ |
 * | `requireAdminContext().catch(…)` | o portão de admin para de barrar | 972 ✅ |
 *
 * A primeira é acceptance criterion literal do 10.2 — *"A leitura da aba é
 * auditada, como toda leitura do painel"* — e estava sustentada por leitura de
 * código em duas avaliações seguidas. A segunda é a razão de `readClientTimeline`
 * receber cursor: a camada de dados tem 28 testes de paginação, e nenhum deles
 * exercita quem TRADUZ a URL em cursor. Entre a URL e a query havia um trecho
 * sem trava, e é ali que o `ate=` vira `(data, id)`.
 *
 * ⚠️ Todos os dublês são de MÓDULO, não de banco. Nada aqui toca Prisma.
 */

const h = vi.hoisted(() => ({
  /** Ordem real das operações — é ela que prova o fail-closed da auditoria. */
  log: [] as string[],
  /** Argumentos com que a camada de dados foi chamada. */
  chamadas: [] as { tenantId: string; antesDe?: { ocorridoEm: Date; id: string } }[],
  trilha: [] as { action: string; targetTenantId?: string; metadata?: unknown }[],
  /** Sabotagens. */
  falhaDoPortao: null as Error | null,
  falhaDaAuditoria: null as Error | null,
  falhaDaLeitura: null as Error | null,
  /** Sprint 14 — a leitura de cobrança percorre a MESMA borda. */
  chamadasDeCobranca: [] as { tenantId: string }[],
  falhaDaCobranca: null as Error | null,
  observabilidade: [] as string[],
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/admin-context", () => ({
  requireAdminContext: async () => {
    h.log.push("portao");
    if (h.falhaDoPortao) throw h.falhaDoPortao;
    return { adminUserId: "adm_1", adminUser: { id: "adm_1", email: "op@zyma.app" } };
  },
}));

vi.mock("@/lib/admin-audit", () => ({
  recordAdminAudit: async (entrada: { action: string; targetTenantId?: string }) => {
    h.log.push("auditoria");
    h.trilha.push(entrada);
    if (h.falhaDaAuditoria) throw h.falhaDaAuditoria;
  },
}));

vi.mock("@/lib/observability", () => ({
  capturarFalha: async (msg: string) => {
    h.observabilidade.push(msg);
  },
}));

/*
 * A camada de dados é dublada para o teste enxergar os ARGUMENTOS. O que ela
 * faz com eles já tem 28 testes próprios (`timeline-paginacao*.test.ts`); o que
 * ninguém media é se o cursor chega lá.
 */
vi.mock("@/lib/business-data-access", () => ({
  readClientTimeline: async (input: {
    tenantId: string;
    antesDe?: { ocorridoEm: Date; id: string };
  }) => {
    h.log.push("leitura");
    h.chamadas.push(input);
    if (h.falhaDaLeitura) throw h.falhaDaLeitura;
    return { eventos: [], temMais: false, proximoCursor: null };
  },
  readTenantCharges: async (input: { tenantId: string }) => {
    h.log.push("leitura");
    h.chamadasDeCobranca.push(input);
    if (h.falhaDaCobranca) throw h.falhaDaCobranca;
    return { grupos: [], duplicatas: [], total: 0, truncado: false, registroDesde: null };
  },
  readActiveSuspension: async () => null,
  readActiveSuspensionsFor: async () => new Map(),
  readEntitlements: async () => ({}),
  readOrganizationDetail: async () => null,
  readOrganizations: async () => ({ rows: [], total: 0 }),
  custoDeConsultaNoPeriodo: async () => 0,
  readUsageCounter: async () => null,
  readUsageForCostEstimate: async () => null,
}));

const { getClientTimeline, getTenantCharges } = await import("@/lib/actions/clients");

const TENANT = "org_abc123";

beforeEach(() => {
  h.log = [];
  h.chamadas = [];
  h.trilha = [];
  h.observabilidade = [];
  h.falhaDoPortao = null;
  h.falhaDaAuditoria = null;
  h.falhaDaLeitura = null;
  h.chamadasDeCobranca = [];
  h.falhaDaCobranca = null;
});

/* ═══════════════════════════════════════════════════════════════════════════
 * 1. SÓ O ADMIN VÊ
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("o portão de admin protege a aba", () => {
  /**
   * ☠️ Mata a mutação `requireAdminContext().catch(() => ({ adminUserId: … }))`.
   *
   * ⚠️ E o `expect` de que NADA foi lido é a metade que importa. Um teste que só
   * verificasse "rejeitou" passaria com o portão engolido e a leitura feita
   * assim mesmo — o dado teria vazado antes de a resposta ser descartada.
   *
   * `requireAdminContext` sinaliza ausência de sessão com o `redirect()` do
   * Next, que é uma exceção de CONTROLE. Por isso ele fica fora do `try` do
   * arquivo de produção: engoli-la viraria "sem sessão" em "erro interno".
   */
  it("sem sessão de admin, a aba não lê NADA e a exceção sobe", async () => {
    h.falhaDoPortao = new Error("NEXT_REDIRECT");

    await expect(getClientTimeline(TENANT)).rejects.toThrow("NEXT_REDIRECT");

    expect(h.chamadas, "a leitura aconteceu mesmo sem sessão").toHaveLength(0);
    expect(h.trilha).toHaveLength(0);
  });

  it("o portão é a PRIMEIRA coisa — antes da trilha e antes da leitura", async () => {
    await getClientTimeline(TENANT);

    expect(h.log[0]).toBe("portao");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * 2. A LEITURA É AUDITADA — acceptance criterion do 10.2
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("a leitura da aba é auditada", () => {
  /**
   * ☠️ Mata a mutação que desliga o `recordAdminAudit`.
   *
   * O critério é literal na SPEC: *"A leitura da aba é auditada, como toda
   * leitura do painel"*. Ele estava provado por leitura de código em duas
   * avaliações seguidas — que é exatamente o que o B100 ensinou a não aceitar.
   */
  it("abrir o histórico grava `client.timeline_viewed` contra a clínica olhada", async () => {
    const r = await getClientTimeline(TENANT);

    expect(r.ok).toBe(true);
    expect(h.trilha).toHaveLength(1);
    expect(h.trilha[0]!.action).toBe("client.timeline_viewed");
    expect(h.trilha[0]!.targetTenantId).toBe(TENANT);
  });

  /**
   * A ORDEM é decisão, e ela estava sem registro em lugar nenhum — o gate de
   * 13/08 anotou isso como buraco ("pode ser deliberado; não está escrito").
   *
   * Auditar ANTES de ler é fail-closed (invariante 8 do AGENTS.md): se a trilha
   * não conseguir gravar, ninguém lê. O custo consciente é o inverso — uma
   * leitura que falha DEPOIS deixa a trilha dizendo que alguém viu o que não
   * viu. Entre "registrei uma visita que não rendeu dado" e "entreguei dado sem
   * registrar quem viu", a segunda é a que não se conserta depois.
   */
  it("a trilha é gravada ANTES da leitura, não depois", async () => {
    await getClientTimeline(TENANT);

    expect(h.log).toEqual(["portao", "auditoria", "leitura"]);
  });

  /** E o fail-closed exercido de verdade: trilha caída ⇒ nada é lido. */
  it("se a trilha não grava, o histórico NÃO é lido", async () => {
    h.falhaDaAuditoria = new Error("trilha fora do ar");

    const r = await getClientTimeline(TENANT);

    expect(r.ok).toBe(false);
    expect(h.chamadas, "leu o histórico sem conseguir registrar quem viu").toHaveLength(0);
  });

  /** Entrada inválida nem chega a virar visita na trilha. */
  it("tenantId inválido é recusado sem sujar a trilha", async () => {
    const r = await getClientTimeline("");

    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("validation");
    expect(h.trilha).toHaveLength(0);
    expect(h.chamadas).toHaveLength(0);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * 3. O CURSOR DA URL CHEGA À QUERY
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("o `ate=` da URL vira o par (data, id) da camada de dados", () => {
  /**
   * ☠️ Mata a mutação que ignora o cursor.
   *
   * Com o cursor descartado, TODA página seguinte devolve a página 1: o link
   * "Ver eventos mais antigos" continua na tela, continua clicável, e passa a
   * levar de volta ao topo em silêncio. A camada de dados nunca perceberia —
   * ela recebe `antesDe: undefined` e responde corretamente à pergunta errada.
   */
  it("o cursor bem formado chega inteiro — data E id", async () => {
    const iso = "2026-08-12T13:30:00.000Z";

    await getClientTimeline(TENANT, `${iso}|assinatura:e1`);

    expect(h.chamadas).toHaveLength(1);
    expect(h.chamadas[0]!.antesDe?.ocorridoEm.toISOString()).toBe(iso);
    expect(h.chamadas[0]!.antesDe?.id).toBe("assinatura:e1");
  });

  /**
   * O id pode conter os dois-pontos das chaves de fonte (`assinatura:`,
   * `trilha:`, `pedido:`), e o separador é a BARRA VERTICAL justamente por
   * isso. Um `split(":")` teria partido o id ao meio.
   */
  it("id com dois-pontos (a chave da fonte) sobrevive ao parse", async () => {
    await getClientTimeline(TENANT, "2026-08-12T13:30:00.000Z|trilha:log_9:extra");

    expect(h.chamadas[0]!.antesDe?.id).toBe("trilha:log_9:extra");
  });

  /**
   * Cursor velho — do tempo em que ele era só a data (o B90/B101) — está em
   * links compartilhados e em favoritos. Ele cai na PRIMEIRA página, que é a
   * degradação honesta: o pior desfecho é rever o topo.
   */
  it("cursor legado (só a data) cai na primeira página, sem derrubar a tela", async () => {
    const r = await getClientTimeline(TENANT, "2026-08-12T13:30:00.000Z");

    expect(r.ok).toBe(true);
    expect(h.chamadas[0]!.antesDe).toBeUndefined();
  });

  it("cursor com data impossível não vira `Invalid Date` na query", async () => {
    await getClientTimeline(TENANT, "quinta-feira|assinatura:e1");

    expect(h.chamadas[0]!.antesDe).toBeUndefined();
  });

  it("sem `ate=` nenhum, a leitura pede o começo da lista", async () => {
    await getClientTimeline(TENANT);

    expect(h.chamadas[0]!.antesDe).toBeUndefined();
    expect(h.chamadas[0]!.tenantId).toBe(TENANT);
  });

  /**
   * A visita registra ONDE a pessoa estava olhando. Sem isso, a trilha de uma
   * varredura de 200 eventos fica igual à de quem abriu a aba e fechou.
   */
  it("a trilha registra o ponto da paginação, não só que alguém abriu", async () => {
    const iso = "2026-08-12T13:30:00.000Z";

    await getClientTimeline(TENANT, `${iso}|assinatura:e1`);

    expect((h.trilha[0]!.metadata as { antesDe: string }).antesDe).toBe(iso);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * 4. A ABA FALHA SOZINHA
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("a linha do tempo falhando não derruba a ficha", () => {
  /**
   * A página monta ficha, custos e histórico em paralelo e passa
   * `timeline.ok ? timeline.data : null`. Para essa decisão valer, a action tem
   * de DEVOLVER erro em vez de estourar — senão o `Promise.all` da página
   * rejeita e a ficha inteira vira tela de erro por causa de uma aba.
   */
  it("erro na leitura vira resultado `internal`, e não exceção", async () => {
    h.falhaDaLeitura = new Error("banco fora");

    const r = await getClientTimeline(TENANT);

    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("internal");
    expect(h.observabilidade).toHaveLength(1);
  });

  /** E a mensagem devolvida não carrega o detalhe do erro para a tela. */
  it("a mensagem ao operador não vaza o motivo técnico", async () => {
    h.falhaDaLeitura = new Error("connect ECONNREFUSED 10.0.0.4:5432");

    const r = await getClientTimeline(TENANT);

    if (!r.ok) {
      expect(r.error).not.toContain("ECONNREFUSED");
      expect(r.error).not.toContain("5432");
    }
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * 5. A MESMA BORDA, PARA O HISTÓRICO DE COBRANÇA (Sprint 14)
 *
 * ⚠️ Borda NOVA é borda SEM DONO — foi o que a rerodada do gate mediu na aba da
 * linha do tempo: três mutações sobreviveram com 972 testes verdes, e a
 * auditoria da leitura era acceptance criterion literal, sustentado por leitura
 * de código em duas avaliações seguidas. A trava nasce junto da borda desta vez.
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("a leitura do histórico de cobrança tem a mesma borda", () => {
  /** ☠️ Mata o portão engolido: nenhum dado de dinheiro sai sem sessão. */
  it("sem sessão de admin, não lê NADA e a exceção sobe", async () => {
    h.falhaDoPortao = new Error("NEXT_REDIRECT");

    await expect(getTenantCharges(TENANT)).rejects.toThrow("NEXT_REDIRECT");

    expect(h.chamadasDeCobranca).toHaveLength(0);
    expect(h.trilha).toHaveLength(0);
  });

  /**
   * ☠️ Mata `if (false) await recordAdminAudit(…)`.
   *
   * A literal é PRÓPRIA (`client.charges_viewed`), e não a da ficha: numa
   * denúncia de cobrança duplicada, "quem do painel abriu o dinheiro deste
   * cliente" é uma pergunta diferente de "quem abriu a ficha".
   */
  it("a leitura é auditada com literal própria, ANTES de ler", async () => {
    await getTenantCharges(TENANT);

    expect(h.trilha).toHaveLength(1);
    expect(h.trilha[0]!.action).toBe("client.charges_viewed");
    expect(h.trilha[0]!.targetTenantId).toBe(TENANT);
    expect(h.log).toEqual(["portao", "auditoria", "leitura"]);
  });

  /** Fail-closed: auditoria que falha impede a leitura (invariante 8). */
  it("auditoria falhando NÃO devolve dado", async () => {
    h.falhaDaAuditoria = new Error("trilha fora");

    const r = await getTenantCharges(TENANT);

    expect(r.ok).toBe(false);
    expect(h.chamadasDeCobranca).toHaveLength(0);
  });

  it("identificador inválido é recusado na borda, sem tocar a trilha", async () => {
    const r = await getTenantCharges(42);

    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("validation");
    expect(h.trilha).toHaveLength(0);
  });

  /** A ficha monta tudo em paralelo: erro aqui é resultado, nunca exceção. */
  it("erro na leitura vira `internal` e não vaza o motivo técnico", async () => {
    h.falhaDaCobranca = new Error("connect ECONNREFUSED 10.0.0.4:5432");

    const r = await getTenantCharges(TENANT);

    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.code).toBe("internal");
      expect(r.error).not.toContain("ECONNREFUSED");
    }
    expect(h.observabilidade).toHaveLength(1);
  });
});
