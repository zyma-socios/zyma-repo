import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * O SALDO EM CAIXA E A MÉDIA QUE SERVE DE DIVISOR (Sprint 13).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE SE PROVA AQUI ERRA TUDO PARA O LADO DO DINHEIRO
 *
 * A leitura desta tela autoriza (ou não) tirar dinheiro da empresa. Uma folga
 * inflada é o erro caro, e ele aparece dois meses depois, na conta. Então:
 *
 *   • a linha e a trilha entram juntas, ou nenhuma das duas;
 *   • o autor da observação vem da SESSÃO, nunca do corpo da requisição;
 *   • data no futuro é recusada — sem `DELETE`, ela seria "a mais recente" para
 *     sempre, até a data chegar;
 *   • a média é de CAIXA, ignora estornado e NÃO inclui o mês corrente.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O DUBLÊ LÊ O `where` E O `orderBy` QUE RECEBE
 *
 * Não é preciosismo: é a forma que já mordeu este projeto cinco vezes (B182,
 * B222, B292, B293, e o quinto no mesmo dia). Dublê que filtra ou ordena por
 * conta própria aplica a garantia que o código de produção perdeu, e a trava
 * passa a testar o dublê. Aqui, apagar `voidedAt: null` ou trocar `cashDate`
 * por `competenceDate` no código real ACENDE, porque o dublê obedece em vez de
 * decidir — e lança no que não sabe interpretar.
 */

interface EntradaFalsa {
  kind: string;
  amountCents: number;
  voidedAt: Date | null;
  competenceDate: Date;
  cashDate: Date;
}

interface SaldoFalso {
  id: string;
  amountCents: number;
  observedAt: Date;
  metaMeses: number;
  note: string | null;
  createdByAdminId: string;
  createdAt: Date;
}

const h = vi.hoisted(() => ({
  entradas: [] as EntradaFalsa[],
  saldos: [] as SaldoFalso[],
  auditoria: [] as { action: string; metadata: Record<string, unknown> }[],
  /** Sabotagem: a gravação da trilha explode. */
  falhaAuditoria: null as Error | null,
  seq: 0,
}));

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
  ADMIN_COUPON_RECONCILE_LIMIT: { max: 5, windowMs: 300_000 },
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
       * ⚠️ CADA FILTRO SÓ AGE SE O `where` O TROUXE — e o dublê LANÇA se vier um
       * campo que ele não sabe interpretar, em vez de ignorá-lo em silêncio.
       * Ignorar seria pior que não filtrar: a trava passaria a afirmar uma
       * garantia que ela não exerce.
       */
      findMany: async (args: {
        where: {
          kind?: string;
          voidedAt?: null;
          cashDate?: { gte?: Date; lt?: Date };
          competenceDate?: { gte?: Date; lt?: Date };
        };
        select?: unknown;
      }) => {
        const w = args.where ?? {};
        const conhecidos = ["kind", "voidedAt", "cashDate", "competenceDate", "category"];
        for (const k of Object.keys(w)) {
          if (!conhecidos.includes(k)) {
            throw new Error(`dublê não sabe filtrar por "${k}" — ensine-o antes de confiar nele`);
          }
        }
        return h.entradas.filter(
          (e) =>
            (w.kind === undefined || e.kind === w.kind) &&
            (!("voidedAt" in w) || e.voidedAt === null) &&
            naJanela(e.cashDate, w.cashDate) &&
            naJanela(e.competenceDate, w.competenceDate),
        );
      },
      aggregate: async () => ({ _sum: { amountCents: null } }),
    },
    companyCashBalance: {
      /**
       * ⚠️ LÊ O `orderBy` DE VERDADE, nos dois níveis. O desempate por
       * `createdAt` é o que faz a segunda observação do MESMO dia ganhar da
       * primeira; um dublê que ordenasse por conta própria deixaria trocar
       * `desc` por `asc` no código real sem acender nada (B293).
       */
      findFirst: async (args: {
        orderBy?: { observedAt?: string; createdAt?: string }[];
      }) => {
        const ordem = args.orderBy ?? [];
        for (const nivel of ordem) {
          const campo = Object.keys(nivel)[0];
          if (campo !== "observedAt" && campo !== "createdAt") {
            throw new Error(`dublê não sabe ordenar por "${campo}"`);
          }
        }
        const ordenados = [...h.saldos].sort((a, b) => {
          for (const nivel of ordem) {
            const campo = Object.keys(nivel)[0] as "observedAt" | "createdAt";
            const dir = (nivel as Record<string, string>)[campo] === "desc" ? -1 : 1;
            const d = a[campo].getTime() - b[campo].getTime();
            if (d !== 0) return d * dir;
          }
          return 0;
        });
        return ordenados[0] ?? null;
      },
      create: async ({ data }: { data: Omit<SaldoFalso, "id" | "createdAt"> }) => {
        const linha: SaldoFalso = { id: `s_${++h.seq}`, createdAt: new Date(), ...data };
        if (publicar) h.saldos.push(linha);
        return linha;
      },
    },
    partnerPayout: { findMany: async () => [] },
    usageCounter: { aggregate: async () => ({ _sum: { aiNotes: null } }) },
    adminAuditLog: {
      create: async ({ data }: { data: { action: string; metadata: Record<string, unknown> } }) => {
        if (h.falhaAuditoria) throw h.falhaAuditoria;
        if (publicar) h.auditoria.push({ action: data.action, metadata: data.metadata });
        return { id: "a" };
      },
    },
    /**
     * ⚠️ A TRANSAÇÃO PUBLICA SÓ NO FIM. O cliente de dentro escreve num buffer;
     * se qualquer passo lançar, nada é publicado — que é o que "ou as duas, ou
     * nenhuma" significa. Um `$transaction` que só repassa o cliente real
     * deixaria a sabotagem da trilha passar com a linha já gravada.
     */
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      const buffer: { saldos: SaldoFalso[]; audit: typeof h.auditoria } = { saldos: [], audit: [] };
      const tx = cliente(false);
      const criarSaldo = tx.companyCashBalance.create;
      const criarAudit = tx.adminAuditLog.create;

      tx.companyCashBalance.create = async (a) => {
        const r = await criarSaldo(a);
        buffer.saldos.push(r);
        return r;
      };
      tx.adminAuditLog.create = async (a) => {
        const r = await criarAudit(a);
        buffer.audit.push({ action: a.data.action, metadata: a.data.metadata });
        return r;
      };

      /* Publica só no fim: se qualquer passo lançar, nada sai do buffer. */
      const r = await fn(tx);
      h.saldos.push(...buffer.saldos);
      h.auditoria.push(...buffer.audit);
      return r;
    },
  });

  return { prisma: cliente(true), Prisma: { PrismaClientKnownRequestError: class {} } };
});

const { informarSaldoAction } = await import("@/lib/actions/finance");
const { custoMensalDeCaixa, readSaldoMaisRecente } = await import("@/lib/business-data-access");

const D = (s: string) => new Date(s);
const ONTEM = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

const valido = {
  amountCents: 4_000_000,
  observedAt: ONTEM,
  metaMeses: 6,
};

beforeEach(() => {
  h.entradas.length = 0;
  h.saldos.length = 0;
  h.auditoria.length = 0;
  h.falhaAuditoria = null;
  h.seq = 0;
});

/* ═══════════════════════════════════════════════════════════════════════════
 * INFORMAR O SALDO
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("informar o saldo em caixa", () => {
  it("grava a observação e a trilha", async () => {
    const r = await informarSaldoAction(valido);

    expect(r.ok).toBe(true);
    expect(h.saldos).toHaveLength(1);
    expect(h.saldos[0]!.amountCents).toBe(4_000_000);
    expect(h.auditoria).toHaveLength(1);
    expect(h.auditoria[0]!.action).toBe("finance.cash_balance_reported");
  });

  /**
   * ⚠️ `cash_balance_reported`, NUNCA `updated`. A trilha é lida por humanos
   * meses depois, e o verbo é o que distingue "o caixa mudou" de "alguém
   * corrigiu o que tinha informado". São coisas que pedem reações diferentes.
   */
  it("a trilha leva o `observedAt`, separado do instante da digitação", async () => {
    await informarSaldoAction({ ...valido, observedAt: D("2026-08-02T00:00:00Z").toISOString() });

    const md = h.auditoria[0]!.metadata;
    expect(md.observedAt).toBe("2026-08-02T00:00:00.000Z");
    expect(md.metaMeses).toBe(6);
    expect(md.amountCents).toBe(4_000_000);
  });

  /**
   * ⚠️ SEM TRILHA, SEM LINHA (invariante 8 do AGENTS.md). Saldo gravado sem
   * autor num número que três sócios leem é dinheiro que apareceu sozinho.
   */
  it("auditoria que falha IMPEDE a gravação", async () => {
    h.falhaAuditoria = new Error("trilha indisponível");

    const r = await informarSaldoAction(valido);

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("internal");
    expect(h.saldos).toHaveLength(0);
  });

  /**
   * ⚠️ O AUTOR VEM DA SESSÃO. Mandar `createdByAdminId` no corpo não pode
   * escolher quem assinou a observação.
   */
  it("o autor não é forjável pelo corpo da requisição", async () => {
    await informarSaldoAction({
      ...valido,
      createdByAdminId: "adm_invasor",
      id: "forjado",
      createdAt: D("2020-01-01T00:00:00Z"),
    });

    expect(h.saldos[0]!.createdByAdminId).toBe("adm_1");
    expect(h.saldos[0]!.id).not.toBe("forjado");
  });

  /**
   * ⚠️ DATA NO FUTURO É RECUSADA, e o motivo é a ausência de `DELETE`: uma
   * observação datada de 2027 vira "a mais recente" e NENHUMA observação real
   * consegue substituí-la até 2027 chegar. O erro seria irreversível pela tela.
   */
  it("recusa observação com data no futuro", async () => {
    const amanha = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();

    const r = await informarSaldoAction({ ...valido, observedAt: amanha });

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("validation");
    expect(r.error).toMatch(/futuro/i);
    expect(h.saldos).toHaveLength(0);
  });

  it("aceita observação de hoje e do passado", async () => {
    expect((await informarSaldoAction({ ...valido, observedAt: new Date().toISOString() })).ok).toBe(
      true,
    );
    expect(
      (await informarSaldoAction({ ...valido, observedAt: D("2026-01-05T00:00:00Z").toISOString() }))
        .ok,
    ).toBe(true);
  });

  it("payload inválido não grava nada, e a mensagem é de negócio", async () => {
    const r = await informarSaldoAction({ ...valido, amountCents: -1 });

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("validation");
    expect(r.error).toMatch(/positivo/i);
    expect(h.saldos).toHaveLength(0);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * A LEITURA DO SALDO MAIS RECENTE
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("qual observação vale", () => {
  const põe = (id: string, observedAt: string, createdAt: string, amountCents: number) =>
    h.saldos.push({
      id,
      amountCents,
      observedAt: D(observedAt),
      createdAt: D(createdAt),
      metaMeses: 6,
      note: null,
      createdByAdminId: "adm_1",
    });

  it("a mais recente por `observedAt` ganha, e não a última digitada", () => {
    põe("a", "2026-08-10T00:00:00Z", "2026-08-10T09:00:00Z", 100);
    põe("b", "2026-08-01T00:00:00Z", "2026-08-12T09:00:00Z", 200);

    return readSaldoMaisRecente().then((r) => {
      expect(r!.amountCents).toBe(100);
    });
  });

  /**
   * ⚠️ DUAS OBSERVAÇÕES DO MESMO DIA: a segunda CORRIGE a primeira, e a
   * primeira fica no banco. Sem o desempate por `createdAt`, quem ganha seria o
   * que o Postgres devolvesse — o buraco exato do B290, e aqui ele escolheria
   * entre dois saldos.
   */
  it("mesmo dia: a digitada por último ganha", async () => {
    põe("a", "2026-08-10T00:00:00Z", "2026-08-10T09:00:00Z", 100);
    põe("b", "2026-08-10T00:00:00Z", "2026-08-10T17:00:00Z", 250);

    expect((await readSaldoMaisRecente())!.amountCents).toBe(250);
  });

  it("sem observação nenhuma devolve `null` — não um saldo zero", async () => {
    expect(await readSaldoMaisRecente()).toBeNull();
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * A MÉDIA QUE SERVE DE DIVISOR
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("o custo mensal que alimenta a média", () => {
  const gasto = (
    amountCents: number,
    cashDate: string,
    competenceDate = cashDate,
    voidedAt: Date | null = null,
    kind = "CUSTO",
  ) =>
    h.entradas.push({
      kind,
      amountCents,
      voidedAt,
      cashDate: D(cashDate),
      competenceDate: D(competenceDate),
    });

  /** O mês corrente, em UTC-3 — os testes abaixo referenciam meses passados. */
  const mesPassado = (n: number) => {
    const d = new Date();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - n);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-15T12:00:00Z`;
  };

  it("soma por mês de CAIXA, do mais antigo ao mais recente", async () => {
    gasto(100_000, mesPassado(2));
    gasto(50_000, mesPassado(2));
    gasto(300_000, mesPassado(1));

    const r = await custoMensalDeCaixa(6);

    expect(r).toHaveLength(6);
    expect(r[4]).toBe(150_000); // dois meses atrás
    expect(r[5]).toBe(300_000); // mês passado
  });

  /**
   * ⚠️ REGIME DE CAIXA, NÃO DE COMPETÊNCIA. O que esvazia a conta bancária é
   * dinheiro saindo. Uma despesa reconhecida em junho e paga em agosto pesa em
   * AGOSTO para esta conta — trocar por `competenceDate` no código real acende
   * esta trava, porque o dublê obedece ao `where` em vez de escolher a data.
   */
  it("usa a data de CAIXA, não a de competência", async () => {
    gasto(400_000, mesPassado(1), mesPassado(4));

    const r = await custoMensalDeCaixa(6);

    expect(r[5]).toBe(400_000); // caiu no mês do pagamento
    expect(r[2]).toBe(0); // e não no da competência
  });

  it("lançamento ESTORNADO não conta", async () => {
    gasto(999_000, mesPassado(1), mesPassado(1), D("2026-08-01T00:00:00Z"));
    gasto(100_000, mesPassado(1));

    expect((await custoMensalDeCaixa(6))[5]).toBe(100_000);
  });

  it("RECEITA não entra na conta de custo", async () => {
    gasto(500_000, mesPassado(1), mesPassado(1), null, "RECEITA");
    gasto(100_000, mesPassado(1));

    expect((await custoMensalDeCaixa(6))[5]).toBe(100_000);
  });

  /**
   * ⚠️ O MÊS CORRENTE FICA DE FORA — ele está pela metade. Incluí-lo baixaria a
   * média e INFLARIA a folga: dizer "aguento 9 meses" no dia 3 porque só houve
   * três dias de despesa. É o mesmo erro que o dono já barrou para mês zerado,
   * chegando por outro caminho.
   */
  it("o mês CORRENTE não entra — ele está pela metade", async () => {
    gasto(900_000, new Date().toISOString());
    gasto(100_000, mesPassado(1));

    const r = await custoMensalDeCaixa(6);

    expect(r).toHaveLength(6);
    expect(r.reduce((t, c) => t + c, 0)).toBe(100_000);
  });

  it("mês sem lançamento vira zero, e o zero chega a quem calcula a média", async () => {
    gasto(100_000, mesPassado(3));

    const r = await custoMensalDeCaixa(6);

    expect(r).toEqual([0, 0, 0, 100_000, 0, 0]);
  });
});
