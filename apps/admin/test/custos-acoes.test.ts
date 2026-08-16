import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * AS DUAS ACTIONS DO SPRINT 12, E O GASTO QUE ALIMENTA O CUSTO MEDIDO.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ESTE ARQUIVO EXISTE PORQUE SEIS MUTAÇÕES FICARAM VERDES
 *
 * O gate `testar-sistema:features` apontou que `gastoDeIaNoPeriodo`,
 * `salvarRegraDeCusto`, `salvarCustoAction` e `getPainelDeCustos` tinham ZERO
 * testes — e são o caminho do dinheiro do sprint inteiro. Seis mutações sobre
 * elas passaram despercebidas por 884 testes.
 *
 * O que se prova aqui erra tudo para o lado do dinheiro, e nada quebra tela:
 *
 *   • o gasto é por COMPETÊNCIA, não por caixa (o regime decide o mês);
 *   • lançamento ESTORNADO não conta como gasto;
 *   • só a categoria de recarga de IA entra;
 *   • a regra e a trilha entram juntas, ou nenhuma das duas;
 *   • o índice único vira 409 de negócio, não erro interno.
 *
 * ⚠️ E o dublê deste arquivo JÁ FOI a armadilha que ele existe para pegar: ele
 * filtrava por conta própria, então apagar `voidedAt: null` do código real
 * deixava tudo verde. Ver a nota no `aggregate` — é a terceira vez esta noite
 * que a mesma forma aparece (B182, B222, aqui).
 */

interface EntradaFalsa {
  kind: string;
  category: string;
  amountCents: number;
  voidedAt: Date | null;
  competenceDate: Date;
  cashDate: Date;
}

const h = vi.hoisted(() => ({
  entradas: [] as EntradaFalsa[],
  regras: [] as { id: string; key: string; validFrom: string; corrigeId: string | null }[],
  faixas: [] as { ruleId: string; minQty: number; maxQty: number | null; unitCents: number }[],
  auditoria: [] as { action: string; metadata: unknown }[],
  /** Sabotagem: a gravação da trilha explode. */
  falhaAuditoria: null as Error | null,
  /** Sabotagem: o índice único recusa. */
  duplicado: false,
  consumo: 0,
  seq: 0,
}));

class P2002 extends Error {
  code = "P2002";
  meta: { target: string[] };
  constructor(alvo: string) {
    super("Unique constraint failed");
    this.meta = { target: [alvo] };
  }
}

/**
 * OS DOIS ÍNDICES ÚNICOS PARCIAIS DA TABELA, EM MINIATURA.
 *
 * ⚠️ MODELAR OS DOIS É O PONTO, e a versão anterior modelava zero: o `create`
 * lançava `P2002` só quando um interruptor (`h.duplicado`) mandava, o que testa
 * o interruptor. O B300 nasceu exatamente do buraco que isso escondia — a
 * conferência de "já foi corrigida" mora na aplicação e lê fora da transação,
 * então duas correções CONCORRENTES da mesma regra passavam as duas.
 *
 * Aqui as duas cláusulas `WHERE` são reproduzidas como no Postgres:
 *
 *   `(key, validFrom) WHERE "corrigeId" IS NULL`  → duas ORIGINAIS no mesmo mês
 *   `("corrigeId") WHERE "corrigeId" IS NOT NULL` → duas CORREÇÕES da mesma regra
 *
 * E o `meta.target` viaja junto, porque é ele que o código de produção lê para
 * saber QUAL dos dois falhou — sem isso, a trava não distinguiria as duas
 * mensagens, que pedem providências opostas.
 */
function checarUnicos(
  existentes: { key: string; validFrom: string; corrigeId: string | null }[],
  data: { key: string; validFrom: string; corrigeId?: string | null },
) {
  const corrigeId = data.corrigeId ?? null;
  if (
    corrigeId === null &&
    existentes.some(
      (r) => r.key === data.key && r.validFrom === data.validFrom && r.corrigeId === null,
    )
  ) {
    throw new P2002("CompanyCostRule_key_validFrom_original_key");
  }
  if (corrigeId !== null && existentes.some((r) => r.corrigeId === corrigeId)) {
    throw new P2002("CompanyCostRule_corrigeId_key");
  }
}

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: (fn: () => void) => fn() }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/env", () => ({
  getAdminEnv: () => ({ STRIPE_ADMIN_RESTRICTED_KEY: "rk_test_falsa" }),
  getAvgCostCentsPerConsult: () => 85,
}));
vi.mock("@/lib/admin-context", () => ({
  requireAdminContext: async () => ({
    adminUserId: "adm_1",
    adminUser: { id: "adm_1", email: "socio@zyma.app", name: "Sócio", twoFactorEnabled: true },
  }),
}));
vi.mock("@/lib/rate-limit", () => ({
  rateLimit: () => true,
  ADMIN_COUPON_WRITE_LIMIT: { max: 10, windowMs: 300_000 },
  ADMIN_COUPON_LIST_LIMIT: { max: 120, windowMs: 60_000 },
  ADMIN_RATE_LIMIT_MSG: "Muitas operações seguidas.",
}));
vi.mock("@/lib/observability", () => ({
  capturarFalha: async () => {},
  log: new Proxy({}, { get: () => new Proxy({}, { get: () => () => {} }) }),
}));

vi.mock("@repo/db", () => {
  const naJanela = (d: Date, f?: { gte?: Date; lt?: Date }) =>
    !f || ((!f.gte || d >= f.gte) && (!f.lt || d < f.lt));

  const cliente = (publicar: boolean) => ({
    companyLedgerEntry: {
      /**
       * ⚠️ ESTE DUBLÊ FILTRAVA POR CONTA PRÓPRIA — o mesmo erro do B222, que eu
       * tinha acabado de consertar noutro arquivo.
       *
       * A primeira versão exigia `e.voidedAt === null` e `e.category === …`
       * SEMPRE, em vez de ler o que o `where` pedia. Resultado: apagar
       * `voidedAt: null` do código real deixava os 14 testes verdes — o dublê
       * aplicava a garantia que o código tinha perdido. Trava que testa o dublê
       * em vez do código.
       *
       * Agora cada filtro só age se o `where` o trouxe. Apagar qualquer um dos
       * três acende, porque a linha que deveria ficar de fora passa a entrar na
       * soma — que é o sintoma real em produção.
       */
      aggregate: async (args: {
        where: {
          kind?: string;
          category?: string;
          voidedAt?: null;
          competenceDate?: { gte?: Date; lt?: Date };
          cashDate?: { gte?: Date; lt?: Date };
        };
      }) => {
        const w = args.where;
        const soma = h.entradas
          .filter(
            (e) =>
              (w.kind === undefined || e.kind === w.kind) &&
              (w.category === undefined || e.category === w.category) &&
              (!("voidedAt" in w) || e.voidedAt === null) &&
              naJanela(e.competenceDate, w.competenceDate) &&
              (w.cashDate === undefined || naJanela(e.cashDate, w.cashDate)),
          )
          .reduce((t, e) => t + e.amountCents, 0);
        return { _sum: { amountCents: soma || null } };
      },
    },
    companyCostRule: {
      create: async ({
        data,
      }: {
        data: { key: string; validFrom: string; corrigeId?: string | null };
      }) => {
        if (h.duplicado) throw new P2002("CompanyCostRule_key_validFrom_original_key");
        checarUnicos(h.regras, data);
        const r = {
          id: `r_${++h.seq}`,
          key: data.key,
          validFrom: data.validFrom,
          corrigeId: data.corrigeId ?? null,
        };
        if (publicar) h.regras.push(r);
        return r;
      },
      /**
       * ⚠️ ESTE DUBLÊ TIPAVA `orderBy` E NUNCA O LIA — a mesma forma do B222,
       * sobrevivendo no arquivo escrito para consertá-la (B293).
       *
       * O ramo SEM `where` (que `regrasDeCustoParaCalculo` usa) devolvia na
       * ordem de INSERÇÃO, ignorando a ordenação pedida. Trocar `desc` por
       * `asc` no código real não acendia nada ali.
       *
       * Agora ele lê o `orderBy` nos dois ramos, e EXPLODE no que não sabe
       * interpretar: silêncio num dublê é o que produziu as três ocorrências
       * desta noite.
       */
      findMany: async (args: {
        where?: { key: string; validFrom?: { lte: string } };
        orderBy?: { validFrom?: "asc" | "desc" } | { validFrom?: "asc" | "desc" }[];
        take?: number;
      }) => {
        const primeiro = Array.isArray(args.orderBy) ? args.orderBy[0] : args.orderBy;
        const direcao = primeiro?.validFrom;
        if (direcao !== "asc" && direcao !== "desc") {
          throw new Error(
            `dublê: orderBy.validFrom precisa ser "asc" ou "desc", veio ${JSON.stringify(args.orderBy)}`,
          );
        }
        const sinal = direcao === "desc" ? -1 : 1;

        const todas = h.regras.map((r) => ({
          ...r,
          note: null,
          createdAt: new Date(),
          createdByAdminId: "adm_1",
          faixas: h.faixas.filter((f) => f.ruleId === r.id),
        }));
        /*
         * ⚠️ B245 — O `where` PASSOU A VIR EM DUAS FORMAS, e o dublê explodia na
         * segunda: `regrasDeCustoParaCalculo` agora corta POR CHAVE (um `take`
         * global cortaria a vigente de uma chave pouco movimentada), então ele
         * manda `{ key }` sem `validFrom`. O ramo antigo lia
         * `args.where.validFrom.lte` incondicionalmente e derrubava cinco
         * testes com "Cannot read properties of undefined" — que a action
         * traduzia para `internal`, escondendo a causa.
         *
         * O corte por `validFrom` continua OPCIONAL e continua sendo lido: quem
         * pergunta "qual regra valia em março" ainda depende dele.
         */
        const filtradas = args.where
          ? todas.filter((r) => {
              if (r.key !== args.where!.key) return false;
              const lte = args.where!.validFrom?.lte;
              return lte === undefined || r.validFrom <= lte;
            })
          : todas;
        const ordenadas = [...filtradas].sort(
          (a, b) => sinal * a.validFrom.localeCompare(b.validFrom),
        );
        return ordenadas.slice(0, args.take ?? ordenadas.length);
      },
    },
    companyCostTier: {
      createMany: async ({ data }: { data: (typeof h.faixas)[number][] }) => {
        if (publicar) h.faixas.push(...data);
        return { count: data.length };
      },
    },
    adminAuditLog: {
      create: async ({ data }: { data: { action: string; metadata: unknown } }) => {
        if (h.falhaAuditoria) throw h.falhaAuditoria;
        if (publicar) h.auditoria.push({ action: data.action, metadata: data.metadata });
        return data;
      },
    },
    aiUsageEvent: {
      aggregate: async () => ({ _sum: { quantity: h.consumo || null } }),
    },
  });

  return {
    Prisma: { PrismaClientKnownRequestError: P2002 },
    prisma: {
      ...cliente(true),
      /**
       * ⚠️ A TRANSAÇÃO TRABALHA SOBRE UMA CÓPIA e só publica se o callback
       * resolver. Um dublê que escrevesse direto passaria no teste de
       * fail-closed sem provar nada — foi assim que a importação de receita
       * chegou a produção sem transação no sprint 9.
       */
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
        const pendente: { regras: typeof h.regras; faixas: typeof h.faixas; auditoria: typeof h.auditoria } =
          { regras: [], faixas: [], auditoria: [] };
        const tx = {
          companyCostRule: {
            create: async ({
              data,
            }: {
              data: { key: string; validFrom: string; corrigeId?: string | null };
            }) => {
              if (h.duplicado) throw new P2002("CompanyCostRule_key_validFrom_original_key");
              /* Vê o que já está publicado E o que esta transação já criou. */
              checarUnicos([...h.regras, ...pendente.regras], data);
              const r = {
                id: `r_${++h.seq}`,
                key: data.key,
                validFrom: data.validFrom,
                corrigeId: data.corrigeId ?? null,
              };
              pendente.regras.push(r);
              return r;
            },
          },
          companyCostTier: {
            createMany: async ({ data }: { data: (typeof h.faixas)[number][] }) => {
              pendente.faixas.push(...data);
              return { count: data.length };
            },
          },
          adminAuditLog: {
            create: async ({ data }: { data: { action: string; metadata: unknown } }) => {
              if (h.falhaAuditoria) throw h.falhaAuditoria;
              pendente.auditoria.push({ action: data.action, metadata: data.metadata });
              return data;
            },
          },
        };
        const r = await fn(tx);
        h.regras.push(...pendente.regras);
        h.faixas.push(...pendente.faixas);
        h.auditoria.push(...pendente.auditoria);
        return r;
      },
    },
  };
});

const { gastoDeIaNoPeriodo, salvarRegraDeCusto, REGRAS_DE_CUSTO_TETO_POR_CHAVE } = await import(
  "@/lib/business-data-access"
);
const { salvarCustoAction, getPainelDeCustos } = await import("@/lib/actions/costs");

const AGO = { de: new Date("2026-08-01T00:00:00Z"), ate: new Date("2026-09-01T00:00:00Z") };

const recarga = (over: Partial<EntradaFalsa> = {}): EntradaFalsa => ({
  kind: "CUSTO",
  category: "IA_RECARGA",
  amountCents: 100_000,
  voidedAt: null,
  competenceDate: new Date("2026-08-15T00:00:00Z"),
  cashDate: new Date("2026-08-15T00:00:00Z"),
  ...over,
});

beforeEach(() => {
  h.entradas = [];
  h.regras = [];
  h.faixas = [];
  h.auditoria = [];
  h.falhaAuditoria = null;
  h.duplicado = false;
  h.consumo = 0;
  h.seq = 0;
});

/* ═══════════════════════════════════════════════════════════════════════════
 * O GASTO QUE ALIMENTA O CUSTO MEDIDO
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("o gasto de IA do período", () => {
  it("soma as recargas do mês", async () => {
    h.entradas = [recarga(), recarga({ amountCents: 50_000 })];
    expect(await gastoDeIaNoPeriodo(AGO)).toBe(150_000);
  });

  /**
   * ⚠️ POR COMPETÊNCIA, NÃO POR CAIXA — e o caso que separa os dois é o que
   * dá nome ao modelo: recarga PAGA em agosto e CONSUMIDA em setembro.
   *
   * Pelo caixa, o custo por consulta ficaria altíssimo no mês da compra e zero
   * no mês do uso. A pergunta é "quanto custou a consulta DESTE mês", e a
   * consulta deste mês queima o crédito atribuído a este mês.
   */
  it("é por COMPETÊNCIA: recarga paga em agosto e consumida em setembro NÃO é de agosto", async () => {
    h.entradas = [
      recarga({
        cashDate: new Date("2026-08-20T00:00:00Z"),
        competenceDate: new Date("2026-09-05T00:00:00Z"),
      }),
    ];

    expect(await gastoDeIaNoPeriodo(AGO)).toBe(0);
    expect(
      await gastoDeIaNoPeriodo({
        de: new Date("2026-09-01T00:00:00Z"),
        ate: new Date("2026-10-01T00:00:00Z"),
      }),
    ).toBe(100_000);
  });

  /** Dinheiro que voltou não foi gasto. */
  it("lançamento ESTORNADO não conta", async () => {
    h.entradas = [recarga(), recarga({ voidedAt: new Date() })];
    expect(await gastoDeIaNoPeriodo(AGO)).toBe(100_000);
  });

  /**
   * Sem o filtro de categoria, infraestrutura e domínio virariam "custo de IA"
   * — e o custo por consulta sairia inflado sem nada parecer errado.
   */
  it("só a recarga de IA entra — infraestrutura não é custo de consulta", async () => {
    h.entradas = [recarga(), recarga({ category: "INFRAESTRUTURA", amountCents: 900_000 })];
    expect(await gastoDeIaNoPeriodo(AGO)).toBe(100_000);
  });

  it("mês sem recarga é ZERO aqui — quem transforma isso em 'indisponível' é a aritmética", async () => {
    expect(await gastoDeIaNoPeriodo(AGO)).toBe(0);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * SALVAR — a regra, as faixas e a trilha, ou nada
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("salvar a regra de custo", () => {
  const valida = {
    key: "ASSINATURA_DIGITAL" as const,
    validFrom: "2026-08",
    faixas: [
      { minQty: 1, maxQty: 1000, unitCents: 33 },
      { minQty: 1001, maxQty: null, unitCents: 22 },
    ],
  };

  it("grava a regra, as faixas e a trilha", async () => {
    const r = await salvarCustoAction(valida);

    expect(r.ok).toBe(true);
    expect(h.regras).toHaveLength(1);
    expect(h.faixas).toHaveLength(2);
    expect(h.auditoria[0]!.action).toBe("finance.cost_rule_set");
  });

  /**
   * ⚠️ FAIL-CLOSED (invariante 8): sem trilha, sem dado. Regra de custo sem
   * autor é mudança de dinheiro que apareceu sozinha — num painel que três
   * sócios leem para decidir repasse.
   */
  it("trilha que falha DESFAZ a regra inteira", async () => {
    h.falhaAuditoria = new Error("trilha indisponível");

    const r = await salvarCustoAction(valida);

    expect(r.ok).toBe(false);
    expect(h.regras).toHaveLength(0);
    expect(h.faixas).toHaveLength(0);
  });

  /**
   * Dois admins salvando o mesmo mês, ou duplo-clique. O índice único recusou
   * o segundo, e isso é 409 de NEGÓCIO: dizer "erro interno" convidaria a
   * tentar de novo uma operação que já aconteceu.
   */
  /**
   * ⚠️ O NOME MUDOU JUNTO COM A D70. Ele dizia "com a saída na mensagem" e
   * fixava "escolha o mês seguinte" — que era a saída ANTES de existir
   * correção. Hoje a saída certa para o mesmo mês é CORRIGIR, e um teste que
   * consagra a orientação vencida a devolve para a tela na próxima refatoração.
   */
  it("duas regras ORIGINAIS para o mesmo mês viram conflito de negócio", async () => {
    h.duplicado = true;

    const r = await salvarCustoAction(valida);

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("conflict");
    // A mensagem orienta, em vez de só recusar — e não vaza o erro do Prisma.
    expect(r.error.length).toBeGreaterThan(20);
    expect(r.error).not.toMatch(/P2002|constraint/i);
    /*
     * ⚠️ E A ORIENTAÇÃO PRECISA SER A DA D70 (B294).
     *
     * O texto anterior mandava "criar uma regra a partir do mês seguinte" — o
     * caminho que deixa o mês errado como está, que é justamente o desfecho que
     * a decisão existe para evitar. Afrouxar esta asserção para "tem mais de 20
     * caracteres" deixa o conselho vencido voltar sem acender nada, e mensagem
     * de erro é seguida: ela é instrução, não decoração.
     */
    expect(r.error).toMatch(/corre[çc]ão|corrigi/i);
    expect(r.error).not.toMatch(/mês seguinte/i);
  });

  /* ═════════════════════════════════════════════════════════════════════════
   * A CORRIDA QUE A CONFERÊNCIA DA APLICAÇÃO NÃO ALCANÇAVA (B300)
   *
   * As três conferências de `salvarCustoAction` leem `regrasDeCustoParaCalculo()`
   * FORA da transação que escreve. Sequencialmente elas bastam — e a rerodada do
   * gate de segurança provou por execução que concorrentemente NÃO: dois admins
   * corrigindo a mesma regra passavam os dois, a cadeia se partia em duas pontas
   * para o mesmo mês, e `regraVigenteEm` escolhia entre 120¢ e 999¢ por ordem
   * alfabética de `id`.
   *
   * Quem recusa agora é o índice único parcial `("corrigeId") WHERE
   * "corrigeId" IS NOT NULL`. Estes testes exercitam o dublê que o modela.
   * ═════════════════════════════════════════════════════════════════════════ */

  it("corrigir uma regra JÁ corrigida é recusado pelo BANCO, não só pela action", async () => {
    /* A original e a correção dela já existem, direto no estado do dublê —
       pulando a conferência da action de propósito, que é o que a corrida faz. */
    h.regras.push(
      { id: "r_orig", key: "ASSINATURA_DIGITAL", validFrom: "2026-08", corrigeId: null },
      { id: "r_corr", key: "ASSINATURA_DIGITAL", validFrom: "2026-08", corrigeId: "r_orig" },
    );

    /* Direto na camada de dados: a conferência da action fica de fora, que é
       exatamente a condição da corrida. */
    const nome = await salvarRegraDeCusto({
      adminUserId: "adm_1",
      key: "ASSINATURA_DIGITAL",
      validFrom: "2026-08",
      faixas: [{ minQty: 1, maxQty: null, unitCents: 99 }],
      corrigeId: "r_orig",
    }).then(
      () => "gravou",
      (e: Error) => e.name,
    );

    expect(nome).toBe("RegraDeCustoJaCorrigidaError");
    /* E nada entrou: a transação inteira desfez. */
    expect(h.regras.filter((x) => x.corrigeId === "r_orig")).toHaveLength(1);
  });

  /**
   * ⚠️ AS DUAS COLISÕES PEDEM PROVIDÊNCIAS OPOSTAS, e por isso não podem
   * compartilhar mensagem. "A regra do mês já existe" → corrija-a. "Ela já foi
   * corrigida" → corrija a CORREÇÃO. Mapear os dois `P2002` para o mesmo texto
   * mandaria metade das pessoas para o lugar errado — que é exatamente o que o
   * B294 acabou de consertar no texto anterior.
   */
  it("as duas colisões de índice único produzem mensagens DIFERENTES", async () => {
    h.regras.push(
      { id: "r_orig", key: "ASSINATURA_DIGITAL", validFrom: "2026-08", corrigeId: null },
      { id: "r_corr", key: "ASSINATURA_DIGITAL", validFrom: "2026-08", corrigeId: "r_orig" },
    );

    /* Colisão no índice das ORIGINAIS. */
    const original = await salvarCustoAction(valida);
    /* Colisão no índice das CORREÇÕES, forjando o `corrigeId` de uma já corrigida. */
    const correcao = await salvarCustoAction({ ...valida, corrigeId: "r_orig" });

    expect(original.ok).toBe(false);
    expect(correcao.ok).toBe(false);
    if (original.ok || correcao.ok) return;

    expect(original.error).not.toBe(correcao.error);
    expect(correcao.error).toMatch(/já foi corrigida|acabou de ser corrigida/i);
  });

  it("os PREÇOS vão para a trilha — 'por que subiu 40%' precisa de resposta sem o banco atual", async () => {
    await salvarCustoAction(valida);

    expect(h.auditoria[0]!.metadata).toMatchObject({ precos: [33, 22] });
  });

  /** A validação é da borda, e a mensagem de negócio vai para a tela. */
  it("recusa tabela com buraco, dizendo ONDE está o buraco", async () => {
    const r = await salvarCustoAction({
      ...valida,
      faixas: [
        { minQty: 1, maxQty: 100, unitCents: 33 },
        { minQty: 200, maxQty: null, unitCents: 22 },
      ],
    });

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/buraco entre 100 e 200/i);
    expect(h.regras).toHaveLength(0);
  });

  /**
   * ☠️ B246 — O ERRO DE TIPO DO ZOD SAÍA EM INGLÊS, PELO MESMO CANO.
   *
   * A action devolvia `issues[0].message` cru. Para as regras de NEGÓCIO isso é
   * certo e continua valendo (o teste acima). Para as de forma, saía *"Invalid
   * input: expected int, received number"* e, no pior caso, *"Invalid option:
   * expected one of IA_POR_CONSULTA|ASSINATURA_DIGITAL"* — enumerando o schema.
   * O `AGENTS.md` manda mensagem de erro em pt-BR.
   */
  it("erro de TIPO sai em português e sem enumerar o schema", async () => {
    const casos: unknown[] = [
      { ...valida, key: "NAO_EXISTE" },
      { ...valida, faixas: [{ minQty: 1.5, maxQty: null, unitCents: 33 }] },
      "isto nem é objeto",
      { ...valida, note: "x".repeat(400) },
    ];

    for (const caso of casos) {
      const r = await salvarCustoAction(caso);
      expect(r.ok, JSON.stringify(caso).slice(0, 40)).toBe(false);
      if (r.ok) continue;
      expect(r.error).not.toMatch(/invalid|expected|received|too big|too small/i);
      expect(r.error).not.toMatch(/IA_POR_CONSULTA\|ASSINATURA_DIGITAL/);
    }
  });

  /**
   * ⚠️ E A PENEIRA NÃO PODE ENGOLIR O TEXTO DOS CAMPOS. Os schemas de centavo e
   * de período têm `message` próprio em pt-BR, e esses issues NÃO são `custom` —
   * um filtro que passasse só `custom` trocaria "o preço é sempre positivo" por
   * um genérico, que é o oposto do que o B246 pede.
   */
  it("mas a mensagem pt-BR de campo continua chegando inteira", async () => {
    const r = await salvarCustoAction({
      ...valida,
      faixas: [{ minQty: 1, maxQty: null, unitCents: -5 }],
    });

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/preço é sempre positivo/i);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * A D70 — o que a trilha registra sobre escrever para trás
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("regra retroativa e correção", () => {
  const emAgosto = {
    key: "IA_POR_CONSULTA" as const,
    validFrom: "2026-08",
    faixas: [{ minQty: 1, maxQty: null, unitCents: 85 }],
  };

  /**
   * ⚠️ O CASO QUE A D70 LIBEROU: preencher vazio. Não substitui nada — os
   * meses passam a TER valor onde não tinham. A trilha registra a lista mesmo
   * assim, porque "não mudou nada" também é um fato que alguém pode precisar
   * conferir depois.
   */
  it("a trilha grava QUAIS meses a regra alcança", async () => {
    await salvarCustoAction(emAgosto);

    const md = h.auditoria.find((l) => l.action === "finance.cost_rule_set")!
      .metadata as { mesesAfetados: string[]; corrigeId: string | null };
    expect(md.mesesAfetados.length).toBeGreaterThan(0);
    expect(md.mesesAfetados[0]).toBe("2026-08");
    expect(md.corrigeId).toBeNull();
  });

  /**
   * ⚠️ CORRIGIR NÃO APAGA. A regra errada continua no banco, e a trilha diz
   * QUAL foi corrigida — sem isso, quem lê em janeiro não distingue "o custo
   * mudou" de "o custo estava errado", e as duas pedem reações opostas.
   */
  it("a correção aponta para a regra corrigida, e a errada continua lá", async () => {
    await salvarCustoAction(emAgosto);
    const original = h.regras[0]!;

    const r = await salvarCustoAction({
      ...emAgosto,
      faixas: [{ minQty: 1, maxQty: null, unitCents: 90 }],
      corrigeId: original.id,
      note: "o valor estava errado",
    });

    expect(r.ok).toBe(true);
    // Duas linhas: a errada e a correção. Nada foi editado nem apagado.
    expect(h.regras).toHaveLength(2);
    expect(h.regras[1]!.corrigeId).toBe(original.id);

    const md = h.auditoria.filter((l) => l.action === "finance.cost_rule_set").at(-1)!
      .metadata as { corrigeId: string | null };
    expect(md.corrigeId).toBe(original.id);
  });

  /**
   * ⚠️ O CÁLCULO É DO SERVIDOR, e refeito na hora de gravar. A tela mostra a
   * lista antes de salvar — mas ela é cliente, e cliente não é guarda: entre
   * ler o aviso e clicar, outro admin pode ter criado uma regra que muda o que
   * está sendo substituído.
   */
  it("regra retroativa registra os meses que ela SUBSTITUI", async () => {
    // Primeiro uma regra a partir de junho.
    await salvarCustoAction({ ...emAgosto, validFrom: "2026-06" });
    h.auditoria.length = 0;

    // Agora uma a partir de julho: julho em diante deixa de usar a de junho.
    await salvarCustoAction({ ...emAgosto, validFrom: "2026-07" });

    const md = h.auditoria.find((l) => l.action === "finance.cost_rule_set")!
      .metadata as { mesesAfetados: string[] };
    expect(md.mesesAfetados).toContain("2026-07");
    // Junho NÃO muda: ele continua com a regra dele, que começa antes.
    expect(md.mesesAfetados).not.toContain("2026-06");
  });

  /**
   * ⚠️ A TRAVA DO B291 — o `corrigeId` vinha do cliente sem conferência.
   *
   * O schema aceitava qualquer string. Um payload com `validFrom` de novembro e
   * `corrigeId` de agosto gravava uma correção apontando para OUTRO mês: a
   * cadeia parte em dois, a busca da vigente devolve a ponta errada, e o índice
   * único parcial fica contornável — ele só vale `WHERE corrigeId IS NULL`,
   * então a "correção" forjada é uma segunda regra para o mês sem passar pela
   * parede do banco.
   *
   * Nenhuma das três conferências cabe no Zod: todas dependem do que EXISTE.
   */
  it("recusa correção que aponta para OUTRO mês (B291)", async () => {
    await salvarCustoAction(emAgosto);
    const original = h.regras[0]!;

    const r = await salvarCustoAction({
      ...emAgosto,
      validFrom: "2026-11",
      corrigeId: original.id,
    });

    expect(r.ok).toBe(false);
    if (r.ok) throw new Error("correção de outro mês foi aceita");
    expect(r.error).toMatch(/mesmo mês/i);
    expect(h.regras).toHaveLength(1);
  });

  it("recusa correção que aponta para regra inexistente", async () => {
    const r = await salvarCustoAction({ ...emAgosto, corrigeId: "r_que_nunca_existiu" });

    expect(r.ok).toBe(false);
    if (r.ok) throw new Error("corrigeId fantasma foi aceito");
    expect(r.error).toMatch(/não existe mais/i);
  });

  /**
   * Corrigir uma regra JÁ CORRIGIDA partiria a cadeia em duas pontas para o
   * mesmo mês — e aí "qual preço vale" volta a depender de desempate, que é o
   * buraco do B290 por outro caminho.
   */
  it("recusa corrigir uma regra que já foi corrigida — a cadeia teria duas pontas", async () => {
    await salvarCustoAction(emAgosto);
    const original = h.regras[0]!;
    await salvarCustoAction({ ...emAgosto, corrigeId: original.id });

    const r = await salvarCustoAction({ ...emAgosto, corrigeId: original.id });

    expect(r.ok).toBe(false);
    if (r.ok) throw new Error("cadeia bifurcada foi aceita");
    expect(r.code).toBe("conflict");
    expect(r.error).toMatch(/correção mais recente/i);
    expect(h.regras).toHaveLength(2);
  });

  it("salvar NÃO produz linha de 'visualizou' — trilha com evento que não aconteceu treina a ignorá-la", async () => {
    await salvarCustoAction(emAgosto);

    expect(h.auditoria.some((l) => l.action === "finance.costs_viewed")).toBe(false);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * O PAINEL
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("o painel de custos", () => {
  /**
   * ⚠️ A CLASSE DO B174, que reabriu na action irmã: `intervaloDoPeriodo` é
   * aritmética pura e `Date.UTC` remapeia ano de dois dígitos. `0050-03`
   * produzia a janela de 1950.
   */
  it("recusa período malformado ANTES de tocar o banco", async () => {
    for (const ruim of ["2026-13", "0050-03", "agosto", ""]) {
      const r = await getPainelDeCustos(ruim);
      expect(r.ok, ruim).toBe(false);
      if (r.ok) continue;
      expect(r.code).toBe("validation");
    }
    expect(h.auditoria).toHaveLength(0);
  });

  it("a leitura deixa RASTRO — a tela da margem não pode ser aberta no escuro", async () => {
    await getPainelDeCustos("2026-08");

    expect(h.auditoria.some((l) => l.action === "finance.costs_viewed")).toBe(true);
  });

  it("mês sem recarga e sem consulta não produz custo medido — e não produz zero", async () => {
    const r = await getPainelDeCustos("2026-08");
    if (!r.ok) throw new Error(r.error);

    expect(r.data.custoMedidoDeIaCents).toBeNull();
    expect(r.data.gastoDeIaCents).toBe(0);
    expect(r.data.consultasDeIa).toBe(0);
  });

  it("com recarga e consulta, o medido é a divisão", async () => {
    h.entradas = [recarga({ amountCents: 120_000 })];
    h.consumo = 1_500;

    const r = await getPainelDeCustos("2026-08");
    if (!r.ok) throw new Error(r.error);

    expect(r.data.custoMedidoDeIaCents).toBe(80);
    // E o desvio contra a estimativa da env (85) é negativo: gastamos menos.
    expect(r.data.desvioEmPontos).toBeLessThan(0);
  });

  /**
   * ☠️ B245 — O TETO EXISTE, E ELE É POR CHAVE.
   *
   * A leitura não tinha `take` nenhum. A tabela é append-only sem `DELETE` e a
   * escrita permite ~2.880 regras/dia por admin, então o payload da tela crescia
   * sem piso — a classe do B143.
   */
  it("a leitura tem teto — o histórico não cresce sem piso", async () => {
    h.regras = Array.from({ length: 80 }, (_, i) => ({
      id: `r_ia_${i}`,
      key: "IA_POR_CONSULTA",
      /* 2020-01 em diante, um por mês. */
      validFrom: `${2020 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`,
      corrigeId: null,
    }));

    const r = await getPainelDeCustos("2026-08");
    if (!r.ok) throw new Error(r.error);

    const ia = r.data.custos.find((c) => c.key === "IA_POR_CONSULTA")!;
    expect(ia.historico.length).toBe(REGRAS_DE_CUSTO_TETO_POR_CHAVE);
    expect(ia.historico.length).toBeLessThan(80);
  });

  /**
   * ☠️ E UM `take` GLOBAL SERIA PIOR QUE NENHUM — este é o teste que separa os
   * dois consertos, e o único que reprova a versão "simples".
   *
   * A ordem é `validFrom desc` e a vigente de cada chave sai de `regraVigenteEm`
   * sobre a MESMA lista. Com um corte global, as 80 regras recentes da IA
   * empurram para fora a única regra (de 2019) da assinatura digital — e a tela
   * diz "sem regra configurada" para um custo que ESTÁ configurado.
   */
  it("⚠️ e o teto NÃO deixa a chave movimentada empurrar a vigente da outra", async () => {
    h.regras = [
      ...Array.from({ length: 80 }, (_, i) => ({
        id: `r_ia_${i}`,
        key: "IA_POR_CONSULTA",
        validFrom: `${2020 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`,
        corrigeId: null,
      })),
      { id: "r_ass", key: "ASSINATURA_DIGITAL", validFrom: "2019-01", corrigeId: null },
    ];
    h.faixas = [{ ruleId: "r_ass", minQty: 1, maxQty: null, unitCents: 250 }];

    const r = await getPainelDeCustos("2026-08");
    if (!r.ok) throw new Error(r.error);

    const assinatura = r.data.custos.find((c) => c.key === "ASSINATURA_DIGITAL")!;
    expect(assinatura.vigente).not.toBeNull();
    expect(assinatura.vigente!.id).toBe("r_ass");
  });
});
