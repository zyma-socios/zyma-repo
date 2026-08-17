import { beforeEach, describe, expect, it, vi } from "vitest";
import { inicioDoDiaNoFusoDoNegocio } from "@repo/contracts";

/**
 * A CAMADA DE DADOS DO FINANCEIRO, COM O PRISMA DUBLADO (Sprint 9, 9.2 a 9.4).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O BURACO QUE ESTE ARQUIVO FECHA
 *
 * O sprint entregou quatro funções sem teste próprio: `criarLancamento`,
 * `estornarLancamento`, `importarReceitaDoStripe` e `readLancamentosDoPeriodo`.
 * As três garantias que elas carregam são invisíveis por inspeção:
 *
 *   • ou o lançamento E a trilha entram, ou nenhum dos dois (transação);
 *   • estornar duas vezes não estorna duas vezes (compare-and-swap);
 *   • a mesma fatura reprocessada não vira receita em dobro (índice único);
 *   • um lançamento alcança o mês por QUALQUER uma das duas datas (o `OR`).
 *
 * Nenhuma quebra tela. Todas erram para o lado do dinheiro.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O DUBLÊ IMITA O QUE O BANCO GARANTE, E ISSO É O PONTO
 *
 * `$transaction(fn)` trabalha sobre uma CÓPIA e só publica se o callback
 * resolver — um dublê que escrevesse direto passaria no teste de fail-closed
 * sem provar nada. E `createMany({ skipDuplicates })` respeita o ÍNDICE ÚNICO
 * PARCIAL de `externalRef`: quem impede a duplicata é o banco, não uma checagem
 * em memória, e o dublê precisa carregar essa mesma regra para o teste
 * significar alguma coisa.
 *
 * ⚠️ O QUE ESTE ARQUIVO NÃO PROVA. O índice em si — a cláusula
 * `WHERE "externalRef" IS NOT NULL` — é do Postgres, e foi conferido por sonda
 * no catálogo do banco de dev (relatório do gate). Aqui se prova que o CÓDIGO
 * usa o índice em vez de conferir na aplicação; lá se prova que o índice existe.
 */

/* ── Estado do banco falso ────────────────────────────────────────────────── */

interface EntradaFalsa {
  id: string;
  kind: string;
  category: string;
  amountCents: number;
  currency: string;
  description: string | null;
  supplier: string | null;
  competenceDate: Date;
  cashDate: Date;
  source: string;
  externalRef: string | null;
  stripeMode: string | null;
  voidedAt: Date | null;
  voidReason: string | null;
  createdByAdminId: string;
  createdAt: Date;
}

interface RepasseFalso {
  id: string;
  partner: string;
  amountCents: number;
  paidAt: Date;
  note: string | null;
  createdByAdminId: string;
}

interface AuditoriaFalsa {
  adminUserId: string;
  action: string;
  targetTenantId: string | null;
  metadata: unknown;
}

interface EstadoDb {
  entradas: EntradaFalsa[];
  repasses: RepasseFalso[];
  auditoria: AuditoriaFalsa[];
  /** Observações de saldo (Sprint 13) — vazias neste arquivo, de propósito. */
  saldos: { amountCents: number; observedAt: Date; metaMeses: number }[];
}

const h = vi.hoisted(() => ({
  db: { entradas: [], repasses: [], auditoria: [], saldos: [] } as EstadoDb,
  /** Sabotagem: a gravação da trilha explode. */
  falhaAuditoria: null as Error | null,
  /** Sabotagem: a escrita do lançamento explode. */
  falhaEscrita: null as Error | null,
  /** O que `aiUsageEvent.aggregate` devolve. */
  consumoDeIa: 0,
  /** O que a varredura de faturas do Stripe devolve — ou explode. */
  varredura: { faturas: [] as unknown[], varreduraCompleta: true },
  falhaNoStripe: null as Error | null,
  /** Sabotagem: o teto de chamadas recusa. */
  tetoEstourado: false,
  seq: 0,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/server", () => ({ after: (fn: () => void) => fn() }));
vi.mock("@/lib/env", () => ({
  getAdminEnv: () => ({ STRIPE_ADMIN_RESTRICTED_KEY: "sk_test_falsa" }),
  getAvgCostCentsPerConsult: () => 5,
}));
vi.mock("@/lib/admin-context", () => ({
  requireAdminContext: async () => ({
    adminUserId: "adm_1",
    adminUser: { id: "adm_1", email: "socio@zyma.app", name: "Sócio", twoFactorEnabled: true },
  }),
}));
/**
 * O teto passa por um interruptor em vez de ser sempre `true`: a importação é a
 * única action do financeiro cujo custo é de REDE EXTERNA, e o teste dela
 * precisa provar que o teto barra antes de o Stripe ser chamado.
 */
vi.mock("@/lib/rate-limit", () => ({
  rateLimit: () => !h.tetoEstourado,
  ADMIN_COUPON_WRITE_LIMIT: { max: 10, windowMs: 300_000 },
  ADMIN_COUPON_LIST_LIMIT: { max: 120, windowMs: 60_000 },
  ADMIN_COUPON_RECONCILE_LIMIT: { max: 12, windowMs: 60_000 },
  ADMIN_RATE_LIMIT_MSG: "Muitas operações seguidas.",
}));
/*
 * O Stripe é dublado no NÍVEL DO MÓDULO, não da rede: o que se prova aqui é a
 * LIGAÇÃO (busca → gravação → trilha), e uma chamada HTTP falsa só acrescentaria
 * um pedaço a mais para errar. A leitura em si tem teste próprio em
 * `stripe-admin`; aqui interessa que o botão não seja fio solto (B141).
 */
class StripeAdminErrorFalso extends Error {
  kind: string;
  constructor(mensagem: string, kind = "auth") {
    super(mensagem);
    this.kind = kind;
  }
}
vi.mock("@/lib/stripe-admin", () => ({
  StripeAdminError: StripeAdminErrorFalso,
  getStripeMode: () => "test",
  listarFaturasPagas: async () => {
    if (h.falhaNoStripe) throw h.falhaNoStripe;
    return h.varredura;
  },
}));
vi.mock("@/lib/observability", () => ({
  capturarFalha: async () => {},
  log: new Proxy({}, { get: () => new Proxy({}, { get: () => () => {} }) }),
}));

vi.mock("@repo/db", () => {
  const clone = (e: EstadoDb): EstadoDb => ({
    entradas: e.entradas.map((x) => ({ ...x })),
    repasses: e.repasses.map((x) => ({ ...x })),
    auditoria: e.auditoria.map((x) => ({ ...x })),
    saldos: e.saldos.map((x) => ({ ...x })),
  });

  /** `{ gte, lt }` do Prisma, aplicado a uma data. */
  const naJanela = (d: Date, f?: { gte?: Date; lt?: Date }) =>
    !f || ((!f.gte || d >= f.gte) && (!f.lt || d < f.lt));

  /** O que o código de produção passa para `create`/`createMany`. */
  type EntradaEntrada = Partial<EntradaFalsa> &
    Pick<
      EntradaFalsa,
      "kind" | "category" | "amountCents" | "competenceDate" | "cashDate" | "createdByAdminId"
    >;

  /** Aplica os DEFAULTS da migration — `currency`, `source` e os anuláveis. */
  const materializar = (data: EntradaEntrada, id: string): EntradaFalsa => ({
    ...data,
    id,
    createdAt: new Date(),
    currency: data.currency ?? "BRL",
    description: data.description ?? null,
    supplier: data.supplier ?? null,
    source: data.source ?? "MANUAL",
    externalRef: data.externalRef ?? null,
    stripeMode: data.stripeMode ?? null,
    voidedAt: data.voidedAt ?? null,
    voidReason: data.voidReason ?? null,
  });

  const clienteSobre = (estado: EstadoDb) => ({
    companyLedgerEntry: {
      create: async ({ data }: { data: EntradaEntrada }) => {
        if (h.falhaEscrita) throw h.falhaEscrita;
        const nova = materializar(data, `led_${++h.seq}`);
        estado.entradas.push(nova);
        return nova;
      },

      /**
       * ⚠️ O ÍNDICE ÚNICO PARCIAL, EM MINIATURA. `skipDuplicates` é
       * `ON CONFLICT DO NOTHING`: linha cujo `externalRef` já existe é
       * DESCARTADA, e `count` conta só as que entraram. NULL não conflita com
       * NULL — é o que a cláusula `WHERE "externalRef" IS NOT NULL` garante.
       */
      createMany: async ({
        data,
        skipDuplicates,
      }: {
        data: EntradaEntrada[];
        skipDuplicates?: boolean;
      }) => {
        if (h.falhaEscrita) throw h.falhaEscrita;
        let count = 0;
        for (const d of data) {
          const ref = d.externalRef ?? null;
          const colide = ref !== null && estado.entradas.some((e) => e.externalRef === ref);
          if (colide) {
            if (skipDuplicates) continue;
            throw new Error("Unique constraint failed on CompanyLedgerEntry_externalRef_key");
          }
          estado.entradas.push(materializar(d, `led_${++h.seq}`));
          count += 1;
        }
        return { count };
      },

      /** Compare-and-swap: só casa quem ainda satisfaz o `where`. */
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: string; voidedAt: null };
        data: Partial<EntradaFalsa>;
      }) => {
        if (h.falhaEscrita) throw h.falhaEscrita;
        const alvos = estado.entradas.filter(
          (e) => e.id === where.id && (where.voidedAt !== null || e.voidedAt === null),
        );
        for (const a of alvos) Object.assign(a, data);
        return { count: alvos.length };
      },

      /**
       * ⚠️ ELE LÊ AS DUAS FORMAS DE `where`, E LANÇA NO QUE NÃO CONHECE.
       *
       * A versão anterior entendia só o `OR` de duas datas (o painel do mês) e
       * tinha `if (!where?.OR) return true` — devolvia TUDO para qualquer outra
       * consulta. Quando o sprint 13 acrescentou `custoMensalDeCaixa`, que
       * filtra por `kind`/`voidedAt`/`cashDate`, o dublê passou a servir a
       * tabela inteira sem que nada acusasse: a média sairia somando receita e
       * lançamento estornado, e nenhuma trava daqui reprovaria.
       *
       * É a forma do B222 pela quinta vez neste projeto. Agora cada filtro só
       * age se o `where` o trouxe, e chave desconhecida EXPLODE — ignorar em
       * silêncio é o que fazia o dublê aplicar uma garantia que o código não
       * tinha.
       */
      findMany: async ({
        where,
      }: {
        where?: {
          OR?: { competenceDate?: { gte: Date; lt: Date }; cashDate?: { gte: Date; lt: Date } }[];
          kind?: string;
          voidedAt?: null;
          cashDate?: { gte?: Date; lt?: Date };
          competenceDate?: { gte?: Date; lt?: Date };
        };
      } = {}) => {
        const w = where ?? {};
        const conhecidos = ["OR", "kind", "voidedAt", "cashDate", "competenceDate", "category"];
        for (const k of Object.keys(w)) {
          if (!conhecidos.includes(k)) {
            throw new Error(`dublê não sabe filtrar por "${k}" — ensine-o antes de confiar nele`);
          }
        }
        const linhas = estado.entradas.filter(
          (e) =>
            (w.OR === undefined ||
              w.OR.some(
                (c) =>
                  naJanela(e.competenceDate, c.competenceDate) && naJanela(e.cashDate, c.cashDate),
              )) &&
            (w.kind === undefined || e.kind === w.kind) &&
            (!("voidedAt" in w) || e.voidedAt === null) &&
            naJanela(e.cashDate, w.cashDate) &&
            naJanela(e.competenceDate, w.competenceDate),
        );
        return [...linhas].sort((a, b) => b.cashDate.getTime() - a.cashDate.getTime());
      },

      findFirst: async ({ where }: { where?: { source?: string } } = {}) => {
        const cands = estado.entradas.filter((e) => (where?.source ? e.source === where.source : true));
        return [...cands].sort((a, b) => b.cashDate.getTime() - a.cashDate.getTime())[0] ?? null;
      },
    },

    partnerPayout: {
      create: async ({ data }: { data: Partial<RepasseFalso> & Omit<RepasseFalso, "id" | "note"> }) => {
        if (h.falhaEscrita) throw h.falhaEscrita;
        const nova: RepasseFalso = { ...data, id: `pay_${++h.seq}`, note: data.note ?? null };
        estado.repasses.push(nova);
        return nova;
      },
      findMany: async ({ where }: { where?: { paidAt?: { gte: Date; lt: Date } } } = {}) =>
        estado.repasses
          .filter((r) => naJanela(r.paidAt, where?.paidAt))
          .sort((a, b) => b.paidAt.getTime() - a.paidAt.getTime()),
    },

    aiUsageEvent: {
      aggregate: async () => ({ _sum: { quantity: h.consumoDeIa } }),
    },

    /**
     * O saldo em caixa (Sprint 13). Vazio por padrão: este arquivo prova o
     * painel do MÊS, e o card do caixa não pertence ao mês. Quem o prova é
     * `caixa-acoes.test.ts`, com o dublê que lê o `orderBy`.
     */
    companyCashBalance: {
      findFirst: async () => estado.saldos[0] ?? null,
    },

    adminAuditLog: {
      create: async ({ data }: { data: AuditoriaFalsa }) => {
        if (h.falhaAuditoria) throw h.falhaAuditoria;
        estado.auditoria.push({ ...data });
        return data;
      },
    },
  });

  const base = clienteSobre(h.db);

  return {
    Prisma: {},
    prisma: {
      ...base,
      $transaction: async <T,>(fn: (tx: ReturnType<typeof clienteSobre>) => Promise<T>) => {
        const rascunho = clone(h.db);
        const r = await fn(clienteSobre(rascunho));
        h.db.entradas = rascunho.entradas;
        h.db.repasses = rascunho.repasses;
        h.db.auditoria = rascunho.auditoria;
        return r;
      },
    },
  };
});

const { importarReceitaDoStripe, inicioDaBuscaDeFaturas } = await import(
  "@/lib/business-data-access"
);
const {
  criarLancamentoAction,
  estornarLancamentoAction,
  getPainelFinanceiro,
  importarReceitaAction,
  registrarRepasseAction,
} = await import("@/lib/actions/finance");

/* ── Fixtures ─────────────────────────────────────────────────────────────── */

const custo = (over: Record<string, unknown> = {}) => ({
  kind: "CUSTO",
  category: "IA_RECARGA",
  amountCents: 50_000,
  description: "Recarga de crédito",
  competenceDate: "2026-08-15T00:00:00.000Z",
  cashDate: "2026-08-15T00:00:00.000Z",
  ...over,
});

const fatura = (over: Record<string, unknown> = {}) => ({
  id: "in_1",
  amountPaidCents: 12_900,
  currency: "brl",
  paidAt: new Date("2026-08-10T14:00:00.000Z"),
  periodStart: new Date("2026-08-01T00:00:00.000Z"),
  ...over,
});

beforeEach(() => {
  /*
   * ⚠️ ESVAZIA AS LISTAS, NÃO TROCA O OBJETO. O cliente fora de transação foi
   * ligado a ESTE `h.db` quando o mock foi montado; substituí-lo por um objeto
   * novo deixaria as leituras (`findMany`, `createMany`, a trilha do `viewed`)
   * apontando para o estado velho — e os testes passariam a se contaminar entre
   * si sem nada parecer errado.
   */
  h.db.entradas = [];
  h.db.repasses = [];
  h.db.auditoria = [];
  h.falhaAuditoria = null;
  h.falhaEscrita = null;
  h.consumoDeIa = 0;
  h.varredura = { faturas: [], varreduraCompleta: true };
  h.falhaNoStripe = null;
  h.tetoEstourado = false;
  h.seq = 0;
});

/* ═══════════════════════════════════════════════════════════════════════════
 * CRIAR — o lançamento e a trilha, ou nenhum dos dois
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("criar lançamento", () => {
  it("grava o lançamento COM autor e trilha, na mesma transação", async () => {
    const r = await criarLancamentoAction(custo());

    expect(r.ok).toBe(true);
    expect(h.db.entradas).toHaveLength(1);
    expect(h.db.entradas[0]!.createdByAdminId).toBe("adm_1");
    expect(h.db.entradas[0]!.source).toBe("MANUAL");
    expect(h.db.auditoria.map((a) => a.action)).toEqual(["finance.entry_created"]);
  });

  /**
   * ⚠️ FAIL-CLOSED (invariante 8 do AGENTS.md): sem trilha, sem dado. Um
   * lançamento sem autor num livro que três sócios leem é dinheiro que apareceu
   * sozinho.
   */
  it("trilha que falha DESFAZ o lançamento — não sobra dinheiro sem autor", async () => {
    h.falhaAuditoria = new Error("trilha indisponível");

    const r = await criarLancamentoAction(custo());

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("internal");
    expect(h.db.entradas).toHaveLength(0);
  });

  it("a descrição NÃO vai para a trilha — ela é append-only, o motivo é corrigível", async () => {
    await criarLancamentoAction(custo({ description: "texto livre que pode estar errado" }));

    expect(JSON.stringify(h.db.auditoria[0]!.metadata)).not.toMatch(/texto livre/);
    // O que a trilha guarda basta para reconstruir: id, natureza, categoria, valor.
    expect(h.db.auditoria[0]!.metadata).toMatchObject({
      kind: "CUSTO",
      category: "IA_RECARGA",
      amountCents: 50_000,
    });
  });

  it("a trilha do financeiro nunca tem alvo de clínica", async () => {
    await criarLancamentoAction(custo());
    // Dinheiro da EMPRESA. Uma linha de finanças com `targetTenantId` seria
    // sinal de que os dois caixas se misturaram.
    expect(h.db.auditoria[0]!.targetTenantId).toBeNull();
  });

  /* ── As recusas de negócio, com a mensagem que a tela mostra ────────────── */

  it("RECEITA de assinatura à mão é recusada, e o erro explica de onde ela vem", async () => {
    const r = await criarLancamentoAction(custo({ kind: "RECEITA", category: "ASSINATURA" }));

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("validation");
    expect(r.error).toMatch(/faturas pagas do Stripe/i);
    expect(h.db.entradas).toHaveLength(0);
  });

  it("categoria de custo marcada como RECEITA é recusada", async () => {
    const r = await criarLancamentoAction(custo({ kind: "RECEITA", category: "INFRAESTRUTURA" }));
    expect(r.ok).toBe(false);
    expect(h.db.entradas).toHaveLength(0);
  });

  it("valor zero e valor negativo não entram", async () => {
    for (const amountCents of [0, -1, 12.5]) {
      const r = await criarLancamentoAction(custo({ amountCents }));
      expect(r.ok, `${amountCents}`).toBe(false);
    }
    expect(h.db.entradas).toHaveLength(0);
  });

  it("valor acima do teto é recusado com a dica do zero a mais", async () => {
    const r = await criarLancamentoAction(custo({ amountCents: 100_000_001 }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/zero/i);
  });

  it("data que não é ISO é recusada — nada de '13/08/2026'", async () => {
    const r = await criarLancamentoAction(custo({ cashDate: "13/08/2026" }));
    expect(r.ok).toBe(false);
    expect(h.db.entradas).toHaveLength(0);
  });

  it("entrada que não é objeto não derruba a action", async () => {
    for (const lixo of [null, undefined, "texto", 42, []]) {
      const r = await criarLancamentoAction(lixo);
      expect(r.ok).toBe(false);
    }
  });

  /**
   * O caso do sprint inteiro, pela borda: paga em agosto, consumida em setembro.
   * As duas datas precisam chegar ao banco DIFERENTES — se alguma camada
   * "normalizasse" para uma só, o DRE e o DFC voltariam a ser o mesmo relatório.
   */
  it("as duas datas chegam ao banco separadas, em meses diferentes", async () => {
    await criarLancamentoAction(
      custo({ cashDate: "2026-08-29T00:00:00.000Z", competenceDate: "2026-09-02T00:00:00.000Z" }),
    );

    const linha = h.db.entradas[0]!;
    expect(linha.cashDate.toISOString()).toBe("2026-08-29T00:00:00.000Z");
    expect(linha.competenceDate.toISOString()).toBe("2026-09-02T00:00:00.000Z");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * ESTORNAR — o compare-and-swap
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("estornar lançamento", () => {
  async function umLancamento() {
    await criarLancamentoAction(custo());
    return h.db.entradas[0]!.id;
  }

  it("marca a linha com data e motivo, e NÃO apaga nada", async () => {
    const id = await umLancamento();

    const r = await estornarLancamentoAction({ entryId: id, voidReason: "valor digitado errado" });

    expect(r.ok).toBe(true);
    expect(h.db.entradas).toHaveLength(1);
    expect(h.db.entradas[0]!.voidedAt).toBeInstanceOf(Date);
    expect(h.db.entradas[0]!.voidReason).toBe("valor digitado errado");
    // O valor original continua lá: livro-caixa não reescreve o passado.
    expect(h.db.entradas[0]!.amountCents).toBe(50_000);
  });

  /**
   * ⚠️ DUPLO CLIQUE, OU DOIS SÓCIOS AO MESMO TEMPO. Sem o `where: { voidedAt:
   * null }`, o segundo estorno reescreveria a data e gravaria uma SEGUNDA linha
   * de trilha para um fato que aconteceu uma vez.
   */
  it("estornar duas vezes é conflito de NEGÓCIO, não erro interno", async () => {
    const id = await umLancamento();
    await estornarLancamentoAction({ entryId: id, voidReason: "primeiro" });

    const segundo = await estornarLancamentoAction({ entryId: id, voidReason: "segundo" });

    expect(segundo.ok).toBe(false);
    if (segundo.ok) return;
    expect(segundo.code).toBe("conflict");
    expect(segundo.error).toMatch(/já estava estornado/i);
  });

  it("o segundo estorno não deixa rastro na trilha nem toca o motivo do primeiro", async () => {
    const id = await umLancamento();
    await estornarLancamentoAction({ entryId: id, voidReason: "primeiro" });
    await estornarLancamentoAction({ entryId: id, voidReason: "segundo" });

    expect(h.db.auditoria.filter((a) => a.action === "finance.entry_voided")).toHaveLength(1);
    expect(h.db.entradas[0]!.voidReason).toBe("primeiro");
  });

  it("estorno sem motivo é recusado antes de tocar o banco", async () => {
    const id = await umLancamento();

    for (const voidReason of [undefined, "", "  ", "ab"]) {
      const r = await estornarLancamentoAction({ entryId: id, voidReason });
      expect(r.ok, `${voidReason}`).toBe(false);
    }
    expect(h.db.entradas[0]!.voidedAt).toBeNull();
  });

  it("id inexistente também dá conflito — e nada é criado por engano", async () => {
    const r = await estornarLancamentoAction({ entryId: "led_inexistente", voidReason: "teste" });

    expect(r.ok).toBe(false);
    expect(h.db.entradas).toHaveLength(0);
  });

  it("trilha que falha DESFAZ o estorno", async () => {
    const id = await umLancamento();
    h.falhaAuditoria = new Error("trilha indisponível");

    const r = await estornarLancamentoAction({ entryId: id, voidReason: "vai falhar" });

    expect(r.ok).toBe(false);
    expect(h.db.entradas[0]!.voidedAt).toBeNull();
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * RECEITA DO STRIPE — a duplicata é o único erro que importa
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("importar receita do Stripe", () => {
  const importar = (faturas: ReturnType<typeof fatura>[], modo = "test") =>
    importarReceitaDoStripe({ adminUserId: "adm_1", faturas, varreduraCompleta: true, modo });

  it("uma fatura paga vira UM lançamento de receita, com as duas datas certas", async () => {
    const r = await importar([fatura()]);

    expect(r.criados).toBe(1);
    const linha = h.db.entradas[0]!;
    expect(linha.kind).toBe("RECEITA");
    expect(linha.category).toBe("ASSINATURA");
    expect(linha.source).toBe("STRIPE");
    expect(linha.externalRef).toBe("in_1");
    // Caixa = quando o dinheiro entrou; competência = início do serviço.
    expect(linha.cashDate.toISOString()).toBe("2026-08-10T14:00:00.000Z");
    expect(linha.competenceDate.toISOString()).toBe("2026-08-01T00:00:00.000Z");
  });

  /**
   * ⚠️ O CRITÉRIO 9.2 LITERAL. Esta função vai ser chamada de novo — botão
   * clicado duas vezes, sincronização repetida, alguém conferindo se funcionou.
   * A segunda chamada não pode dobrar a receita de um relatório que decide
   * repasse.
   */
  it("reprocessar a MESMA fatura não cria lançamento nenhum", async () => {
    await importar([fatura()]);
    const segunda = await importar([fatura()]);

    expect(segunda.criados).toBe(0);
    expect(segunda.jaExistiam).toBe(1);
    expect(h.db.entradas).toHaveLength(1);
  });

  it("num lote misto, só a fatura nova entra", async () => {
    await importar([fatura({ id: "in_1" })]);

    const r = await importar([fatura({ id: "in_1" }), fatura({ id: "in_2" })]);

    expect(r.criados).toBe(1);
    expect(r.jaExistiam).toBe(1);
    expect(h.db.entradas.map((e) => e.externalRef).sort()).toEqual(["in_1", "in_2"]);
  });

  it("a mesma fatura repetida DENTRO do mesmo lote também entra uma vez só", async () => {
    const r = await importar([fatura({ id: "in_7" }), fatura({ id: "in_7" })]);

    expect(r.criados).toBe(1);
    expect(h.db.entradas).toHaveLength(1);
  });

  /**
   * Lançamento MANUAL não tem referência externa. Se o índice não fosse parcial,
   * o segundo custo digitado bateria no primeiro `NULL` e o painel recusaria
   * lançar — que é a forma mais confusa possível de essa trava dar errado.
   */
  it("dois lançamentos manuais (sem referência) convivem — o índice é parcial", async () => {
    await criarLancamentoAction(custo());
    await criarLancamentoAction(custo({ description: "segunda recarga do mês" }));

    expect(h.db.entradas).toHaveLength(2);
    expect(h.db.entradas.every((e) => e.externalRef === null)).toBe(true);
  });

  it("fatura de valor ZERO não vira lançamento — cupom de 100% não é receita", async () => {
    const r = await importar([fatura({ id: "in_zero", amountPaidCents: 0 })]);

    expect(r.criados).toBe(0);
    expect(h.db.entradas).toHaveLength(0);
    // E a trilha registra que ela foi LIDA e descartada, senão o número some sem
    // explicação para quem for conferir.
    expect(h.db.auditoria[0]!.metadata).toMatchObject({ faturasLidas: 1, semValor: 1 });
  });

  /**
   * ⚠️ O Stripe devolve a moeda em MINÚSCULAS. Sem normalizar, todo lançamento
   * ficaria como "brl", que `montarRelatorio` trata como OUTRA moeda: o
   * relatório sairia zerado com a ressalva acesa, e a receita sumiria do total.
   */
  it("normaliza a moeda para maiúsculas — senão a receita cai fora do total", async () => {
    await importar([fatura({ currency: "brl" })]);
    expect(h.db.entradas[0]!.currency).toBe("BRL");
  });

  it("carrega o modo da chave para a tela poder avisar (D68)", async () => {
    await importar([fatura()], "test");
    expect(h.db.entradas[0]!.stripeMode).toBe("test");
  });

  it("a varredura incompleta é propagada, não engolida", async () => {
    const r = await importarReceitaDoStripe({
      adminUserId: "adm_1",
      faturas: [fatura()],
      varreduraCompleta: false,
      modo: "test",
    });

    expect(r.varreduraCompleta).toBe(false);
    expect(h.db.auditoria[0]!.metadata).toMatchObject({ varreduraCompleta: false });
  });

  it("a busca seguinte começa um dia ANTES do último caixa — repetir é grátis, perder não", async () => {
    await importar([fatura({ paidAt: new Date("2026-08-10T14:00:00.000Z") })]);

    const inicio = await inicioDaBuscaDeFaturas();
    expect(inicio.toISOString()).toBe("2026-08-09T14:00:00.000Z");
  });

  it("sem nenhuma fatura ainda, a primeira busca volta 90 dias", async () => {
    const inicio = await inicioDaBuscaDeFaturas();
    const dias = (Date.now() - inicio.getTime()) / 86_400_000;
    expect(dias).toBeGreaterThan(90);
    expect(dias).toBeLessThan(92);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * O BOTÃO DA RECEITA — a ligação que faltava (B141)
 *
 * ⚠️ POR QUE ESTE BLOCO EXISTE. A leitura das faturas e a gravação dos
 * lançamentos estavam escritas, testadas e CORRETAS — e nenhuma tela as
 * chamava. O painel mostrava receita zero e nada indicava que faltava um passo:
 * código sem chamador não é feature pendente, é feature ausente que parece
 * pronta. Os testes das duas pontas passavam com o meio inexistente, e é
 * exatamente isso que estes casos impedem de voltar a acontecer.
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("importar a receita pela tela", () => {
  it("liga a busca no Stripe à gravação no livro-caixa", async () => {
    h.varredura = { faturas: [fatura()], varreduraCompleta: true };

    const r = await importarReceitaAction();
    if (!r.ok) throw new Error(r.error);

    expect(r.data.criados).toBe(1);
    expect(h.db.entradas).toHaveLength(1);
    expect(h.db.entradas[0]).toMatchObject({
      kind: "RECEITA",
      category: "ASSINATURA",
      source: "STRIPE",
      externalRef: "in_1",
      amountCents: 12_900,
    });
  });

  it("clicar de novo NÃO duplica a receita — o índice único barra", async () => {
    h.varredura = { faturas: [fatura()], varreduraCompleta: true };

    await importarReceitaAction();
    const segundo = await importarReceitaAction();
    if (!segundo.ok) throw new Error(segundo.error);

    expect(segundo.data.criados).toBe(0);
    expect(segundo.data.jaExistiam).toBe(1);
    expect(h.db.entradas).toHaveLength(1);
  });

  /**
   * A varredura cortada precisa CHEGAR À TELA. Relatório financeiro incompleto
   * que se apresenta como completo é pior que relatório nenhum — e quem decide
   * repasse com ele não tem como desconfiar.
   */
  it("a varredura incompleta chega ao chamador, não morre na camada de dados", async () => {
    h.varredura = { faturas: [fatura()], varreduraCompleta: false };

    const r = await importarReceitaAction();
    if (!r.ok) throw new Error(r.error);

    expect(r.data.varreduraCompleta).toBe(false);
  });

  it("o modo da chave viaja junto — a tela precisa dizer se é dinheiro real", async () => {
    h.varredura = { faturas: [fatura()], varreduraCompleta: true };

    const r = await importarReceitaAction();
    if (!r.ok) throw new Error(r.error);

    expect(r.data.modo).toBe("test");
    expect(h.db.entradas[0]!.stripeMode).toBe("test");
  });

  /**
   * ⚠️ A MENSAGEM DO STRIPE VAI PARA A TELA QUANDO ELA NOMEIA A PERMISSÃO.
   *
   * Trocá-la por "erro interno" mandaria alguém caçar no log uma resposta que o
   * próprio erro já dá — é a mesma conclusão que a suspensão registrou no
   * sprint 8, e o custo de errar aqui é uma tarde perdida por falta de
   * `invoices.read`.
   */
  it("erro de PERMISSÃO do Stripe chega inteiro a quem clicou", async () => {
    h.falhaNoStripe = new StripeAdminErrorFalso(
      "Falha ao ler as faturas no Stripe. O Stripe recusou por PERMISSÃO: `invoices.read`.",
    );

    const r = await importarReceitaAction();

    expect(r.ok).toBe(false);
    if (r.ok) throw new Error("erro do Stripe foi engolido");
    expect(r.error).toContain("invoices.read");
    expect(h.db.entradas).toHaveLength(0);
  });

  it("falha desconhecida NÃO vaza detalhe, e diz que nada foi criado", async () => {
    h.falhaNoStripe = new Error("ECONNRESET no socket 0x1f");

    const r = await importarReceitaAction();

    expect(r.ok).toBe(false);
    if (r.ok) throw new Error("falha foi engolida");
    expect(r.error).not.toContain("ECONNRESET");
    expect(r.error).toContain("Nenhum lançamento foi criado");
    expect(h.db.entradas).toHaveLength(0);
  });

  /**
   * ⚠️ A TRAVA QUE FALTAVA — E É POR ELA QUE O DEFEITO PASSOU.
   *
   * As três outras escritas do financeiro têm este teste desde o primeiro dia;
   * a importação não tinha. Sem ele, `importarReceitaDoStripe` gravava o
   * livro-caixa e SÓ DEPOIS a trilha, fora de transação: trilha que falhasse
   * deixava a receita gravada sem autor, e a tela dizia "Nenhum lançamento foi
   * criado" — a pior combinação possível, porque a frase é falsa e quem clicar
   * de novo vê "0 novos, N já estavam" sem ter como distinguir de sucesso.
   *
   * Era inerte enquanto a 9.2 era código morto. O commit que ligou o botão
   * acordou o defeito, e a rerodada do gate de segurança o pegou (B173/B175).
   */
  it("trilha que falha DESFAZ a importação — receita não entra sem autor", async () => {
    h.varredura = { faturas: [fatura()], varreduraCompleta: true };
    h.falhaAuditoria = new Error("trilha indisponível");

    const r = await importarReceitaAction();

    expect(r.ok).toBe(false);
    expect(h.db.entradas).toHaveLength(0);
    expect(h.db.auditoria).toHaveLength(0);
  });

  /**
   * O teto aqui não é a defesa contra duplicata — quem impede isso é o índice
   * único no banco. Ele existe para o botão não virar torneira de cota do
   * Stripe, e é a única action do financeiro cujo custo é de rede externa.
   */
  it("tem teto próprio: estourado, nem chega a falar com o Stripe", async () => {
    h.varredura = { faturas: [fatura()], varreduraCompleta: true };
    h.falhaNoStripe = new Error("não deveria ser chamado");
    h.tetoEstourado = true;

    const r = await importarReceitaAction();

    expect(r.ok).toBe(false);
    if (r.ok) throw new Error("teto não foi aplicado");
    expect(r.code).toBe("rate_limit");
    expect(h.db.entradas).toHaveLength(0);
  });

  it("mês sem fatura nenhuma é sucesso com zero, não erro", async () => {
    const r = await importarReceitaAction();
    if (!r.ok) throw new Error(r.error);

    expect(r.data.criados).toBe(0);
    expect(h.db.entradas).toHaveLength(0);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * LER O PERÍODO — o `OR` das duas datas
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("o painel de um mês", () => {
  /** Lança direto no estado, para controlar as datas sem passar pela action. */
  function semear(over: Partial<EntradaFalsa> = {}) {
    h.db.entradas.push({
      id: `led_${++h.seq}`,
      kind: "CUSTO",
      category: "IA_RECARGA",
      amountCents: 50_000,
      currency: "BRL",
      description: null,
      supplier: null,
      competenceDate: new Date("2026-08-15T00:00:00.000Z"),
      cashDate: new Date("2026-08-15T00:00:00.000Z"),
      source: "MANUAL",
      externalRef: null,
      stripeMode: null,
      voidedAt: null,
      voidReason: null,
      createdByAdminId: "adm_1",
      createdAt: new Date(),
      ...over,
    });
  }

  /**
   * ⚠️ O `OR` NÃO É FOLGA. Um lançamento cuja competência é setembro e cujo
   * caixa é agosto pertence aos DOIS meses, em relatórios diferentes. Filtrar
   * por uma data só traria metade do que o mês precisa — e a metade que falta é
   * justamente a que o modelo de duas datas existe para não perder.
   */
  it("traz o lançamento que alcança o mês por QUALQUER uma das duas datas", async () => {
    semear({ cashDate: new Date("2026-08-29T00:00:00.000Z"), competenceDate: new Date("2026-09-02T00:00:00.000Z") });
    semear({ cashDate: new Date("2026-07-28T00:00:00.000Z"), competenceDate: new Date("2026-08-05T00:00:00.000Z") });

    const agosto = await getPainelFinanceiro("2026-08");
    expect(agosto.ok).toBe(true);
    if (!agosto.ok) return;

    // Os dois aparecem na LISTA de agosto…
    expect(agosto.data.lancamentos).toHaveLength(2);
    // …mas cada um cai num relatório diferente.
    expect(agosto.data.dfc.saidasCents).toBe(50_000); // o que PAGOU em agosto
    expect(agosto.data.dre.saidasCents).toBe(50_000); // o que CONSUMIU em agosto
  });

  /* ── D77: as duas BORDAS do mês, que é o que a virada de fuso decide ───── */

  /**
   * ☠️ OS CRITÉRIOS 1, 2 E 3 DO SPRINT 2 DA SPEC-PRE-PENTEST, no ponto em que a
   * gravação e a janela se encontram.
   *
   * A SPEC é explícita sobre por que estes três andam juntos: *"é o caso que a
   * mudança de janela quebraria se a gravação não mudasse junto — o teste tem de
   * reprovar com só metade feita"*. Antes da D77 as duas metades eram coerentes
   * EM UTC (janela `Date.UTC`, gravação `T00:00:00.000Z`): erradas na mesma
   * direção, fechando por coincidência.
   *
   * ⚠️ AS DATAS VÊM DO HELPER, NUNCA DE UM LITERAL. Escrever
   * `"2026-08-01T00:00:00.000Z"` aqui seria codificar a convenção ANTIGA na
   * fixture e obter um verde que descreve o mundo errado — foi assim que dois
   * testes deste arquivo reprovaram na migração, e eles estavam certos em
   * reprovar.
   */
  it("critério 1 — lançamento digitado no dia 1º aparece NESSE mês, no DRE e no DFC", async () => {
    // A pessoa digita "01/08/2026" nos dois campos, olhando a nota fiscal.
    const primeiroDeAgosto = inicioDoDiaNoFusoDoNegocio("2026-08-01");
    semear({ cashDate: primeiroDeAgosto, competenceDate: primeiroDeAgosto });

    const agosto = await getPainelFinanceiro("2026-08");
    const julho = await getPainelFinanceiro("2026-07");
    if (!agosto.ok || !julho.ok) throw new Error("período válido recusado");

    expect(agosto.data.dfc.saidasCents).toBe(50_000);
    expect(agosto.data.dre.saidasCents).toBe(50_000);
    // E NÃO vaza para trás — que é o que a janela antiga faria com a gravação
    // nova: `2026-08-01T03:00:00Z` cairia em julho sob recorte UTC.
    expect(julho.data.dfc.saidasCents).toBe(0);
    expect(julho.data.dre.saidasCents).toBe(0);
  });

  it("critério 2 — lançamento no ÚLTIMO dia não vaza para o mês seguinte", async () => {
    const ultimoDeAgosto = inicioDoDiaNoFusoDoNegocio("2026-08-31");
    semear({ cashDate: ultimoDeAgosto, competenceDate: ultimoDeAgosto });

    const agosto = await getPainelFinanceiro("2026-08");
    const setembro = await getPainelFinanceiro("2026-09");
    if (!agosto.ok || !setembro.ok) throw new Error("período válido recusado");

    expect(agosto.data.dfc.saidasCents).toBe(50_000);
    expect(setembro.data.dfc.saidasCents).toBe(0);
    expect(setembro.data.dre.saidasCents).toBe(0);
  });

  /**
   * ☠️ CRITÉRIO 3 — e é o caso em que São Paulo não é preferência, é a resposta
   * certa.
   *
   * A receita importada do Stripe NÃO é data digitada: ela carrega o instante
   * real do pagamento. Uma fatura paga às 22h do dia 31 (Brasília) tem `paidAt`
   * já no dia 1º em UTC — e sob a janela antiga ela era classificada no mês
   * SEGUINTE. O mês que de fato recebeu o dinheiro aparecia menor, e ninguém
   * tinha como notar olhando a tela.
   *
   * O instante aqui é literal DE PROPÓSITO, ao contrário dos de cima: ele
   * representa o que o Stripe manda, não o que alguém digitou.
   */
  it("critério 3 — receita paga às 22h do dia 31 cai no mês de SÃO PAULO", async () => {
    const pagoAs22hDoDia31 = new Date("2026-09-01T01:00:00.000Z");
    semear({
      kind: "RECEITA",
      category: "ASSINATURA",
      cashDate: pagoAs22hDoDia31,
      competenceDate: pagoAs22hDoDia31,
    });

    const agosto = await getPainelFinanceiro("2026-08");
    const setembro = await getPainelFinanceiro("2026-09");
    if (!agosto.ok || !setembro.ok) throw new Error("período válido recusado");

    expect(agosto.data.dfc.entradasCents).toBe(50_000);
    expect(setembro.data.dfc.entradasCents).toBe(0);
  });

  it("o mesmo lançamento aparece nos dois meses que ele toca", async () => {
    semear({ cashDate: new Date("2026-08-29T00:00:00.000Z"), competenceDate: new Date("2026-09-02T00:00:00.000Z") });

    const agosto = await getPainelFinanceiro("2026-08");
    const setembro = await getPainelFinanceiro("2026-09");
    if (!agosto.ok || !setembro.ok) throw new Error("período válido recusado");

    expect(agosto.data.dfc.saidasCents).toBe(50_000);
    expect(agosto.data.dre.saidasCents).toBe(0);
    expect(setembro.data.dfc.saidasCents).toBe(0);
    expect(setembro.data.dre.saidasCents).toBe(50_000);
  });

  it("a leitura é AUDITADA — toda abertura da aba deixa rastro", async () => {
    await getPainelFinanceiro("2026-08");

    const vista = h.db.auditoria.filter((a) => a.action === "finance.viewed");
    expect(vista).toHaveLength(1);
    // A janela auditada é a de SÃO PAULO desde a D77 (17/08/2026): a trilha
    // registra `T03:00:00.000Z` — meia-noite de Brasília —, não `T00:00`.
    expect(vista[0]!.metadata).toMatchObject({
      de: "2026-08-01T03:00:00.000Z",
      ate: "2026-09-01T03:00:00.000Z",
    });
  });

  /**
   * ⚠️ O CONSUMO VEM JUNTO E NÃO ENTRA EM NENHUM DOS DOIS. O dinheiro saiu na
   * recarga, que já está lançada; somar contaria a mesma despesa duas vezes
   * (decisão do dono, 13/08). É a "otimização" mais provável de alguém tentar.
   */
  it("o consumo de IA é entregue à tela e fica FORA dos dois relatórios", async () => {
    h.consumoDeIa = 1_234;
    semear({ amountCents: 50_000 });

    const r = await getPainelFinanceiro("2026-08");
    if (!r.ok) throw new Error("período válido recusado");

    expect(r.data.consultasDeIa).toBe(1_234);
    expect(r.data.dre.saidasCents).toBe(50_000);
    expect(r.data.dfc.saidasCents).toBe(50_000);
    expect(r.data.dre.porCategoria).toEqual([
      { category: "IA_RECARGA", kind: "CUSTO", totalCents: 50_000 },
    ]);
  });

  it("mês sem consumo nenhum devolve zero, não `null`", async () => {
    const r = await getPainelFinanceiro("2026-08");
    if (!r.ok) throw new Error("período válido recusado");
    expect(r.data.consultasDeIa).toBe(0);
  });

  it("a margem é `null` enquanto não houver receita — e hoje não há", async () => {
    semear({ amountCents: 90_000 });

    const r = await getPainelFinanceiro("2026-08");
    if (!r.ok) throw new Error("período válido recusado");

    expect(r.data.margemEmPontos).toBeNull();
    expect(r.data.dre.resultadoCents).toBe(-90_000);
  });

  it("período malformado é recusado sem tocar o banco", async () => {
    for (const p of ["2026", "agosto", "", null, 202608, "2026-08-13"]) {
      const r = await getPainelFinanceiro(p);
      expect(r.ok, `${p}`).toBe(false);
    }
    expect(h.db.auditoria).toHaveLength(0);
  });

  /**
   * ⚠️ ACHADO B130, pelo lado da action: "2026-13" passa pela validação e a
   * janela transborda para janeiro de 2027 — inclusive na trilha, que grava a
   * janela transbordada como se fosse a pedida.
   */
  /**
   * ⚠️ ESTE TESTE NASCEU DOCUMENTANDO O DEFEITO E AGORA TRANCA O CONSERTO.
   *
   * Antes ele afirmava que `2026-13` PASSAVA e a trilha registrava janeiro de
   * 2027 — o transbordo silencioso do `Date.UTC`. O `PeriodoSchema` agora
   * confere o mês, e o nome mudou junto com o corpo: nome de teste é
   * documentação executável, e documentação que descreve o mundo errado é pior
   * que documentação nenhuma (a regra que o B124 deixou).
   *
   * O que importa aqui não é só a recusa: é que o banco NÃO É TOCADO. Um mês
   * inexistente não pode deixar `finance.viewed` na trilha append-only dizendo
   * que alguém abriu um mês que não existe.
   */
  it("mês 13 é RECUSADO antes de tocar o banco (B130 fechado)", async () => {
    const r = await getPainelFinanceiro("2026-13");

    expect(r.ok).toBe(false);
    if (r.ok) throw new Error("mês inexistente foi aceito");
    expect(r.code).toBe("validation");
    expect(h.db.auditoria).toHaveLength(0);
  });

  /**
   * ⚠️ AS DATAS VÊM DO HELPER DESDE 17/08/2026 (D77), e a troca é a prova de
   * que as duas metades do fuso andam juntas.
   *
   * Antes: `paidAt: "2026-09-01T00:00:00.000Z"`, querendo dizer "1º de
   * setembro". Com a janela recortando em São Paulo, aquele instante é **31 de
   * agosto às 21h** — o repasse do "mês vizinho" passou a cair DENTRO de agosto
   * e o teste reprovou. Não era regressão: a fixture codificava a convenção de
   * GRAVAÇÃO antiga, que este mesmo sprint trocou no `repasse-dialog`.
   *
   * Escrevendo "o dia que a pessoa digitou" e deixando a conversão para a mesma
   * função que a produção usa, o teste passa a afirmar comportamento em vez de
   * representação.
   */
  it("os repasses do mês vêm pela data de pagamento, e o mês vizinho não entra", async () => {
    await registrarRepasseAction({
      partner: "Eduardo",
      amountCents: 300_000,
      paidAt: inicioDoDiaNoFusoDoNegocio("2026-08-13").toISOString(),
    });
    await registrarRepasseAction({
      partner: "João",
      amountCents: 200_000,
      paidAt: inicioDoDiaNoFusoDoNegocio("2026-09-01").toISOString(),
    });

    const r = await getPainelFinanceiro("2026-08");
    if (!r.ok) throw new Error("período válido recusado");

    expect(r.data.repasses.map((x) => x.partner)).toEqual(["Eduardo"]);
  });

  it("repasse é REGISTRO: entra com autor e trilha, e não mexe no livro-caixa", async () => {
    const r = await registrarRepasseAction({
      partner: "Eduardo",
      amountCents: 300_000,
      paidAt: "2026-08-13T00:00:00.000Z",
      note: "distribuição de agosto",
    });

    expect(r.ok).toBe(true);
    expect(h.db.repasses[0]!.createdByAdminId).toBe("adm_1");
    expect(h.db.auditoria.map((a) => a.action)).toEqual(["finance.payout_recorded"]);
    // ⚠️ Repasse NÃO é despesa da empresa: ele não vira lançamento.
    expect(h.db.entradas).toHaveLength(0);
  });

  it("repasse sem sócio ou com valor inválido é recusado", async () => {
    for (const over of [{ partner: "" }, { partner: "E" }, { amountCents: 0 }, { paidAt: "13/08/2026" }]) {
      const r = await registrarRepasseAction({
        partner: "Eduardo",
        amountCents: 300_000,
        paidAt: "2026-08-13T00:00:00.000Z",
        ...over,
      });
      expect(r.ok, JSON.stringify(over)).toBe(false);
    }
    expect(h.db.repasses).toHaveLength(0);
  });

  it("banco fora do ar vira erro interno com mensagem de gente, não stack", async () => {
    h.falhaEscrita = new Error("connection terminated unexpectedly");

    const r = await criarLancamentoAction(custo());

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("internal");
    expect(r.error).toBe("Não foi possível criar o lançamento.");
    expect(r.error).not.toMatch(/connection terminated/);
  });
});
