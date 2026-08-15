import { existsSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ✅ TRAVA — A LEITURA DO HISTÓRICO DE COBRANÇA (Sprint 14) — critérios 10 e 11.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * TRÊS COISAS, E A TERCEIRA NÃO É SOBRE ESTE SPRINT
 *
 *  1. A lista ordena pelo FATO (`occurredAt`), não pela gravação. Webhook atrasa
 *     por desenho, e cobrança recusada e recobrada é o caso mais provável de
 *     chegar fora de ordem: ordenar por `createdAt` poria o fato de ontem no
 *     topo de hoje, e o suporte leria a história ao contrário.
 *  2. O teto é declarado e a tela SABE quando ele cortou. Teto silencioso aqui
 *     é pior que em qualquer outra lista: uma cobrança antiga cortada é uma
 *     duplicata que o classificador deixa de enxergar.
 *  3. ⚠️ O `CompanyLedgerEntry` CONTINUA SEM `tenantId`.
 *
 * O item 3 é a `restricoes_inegociaveis` nº 1 do sprint, e o motivo de ele ser
 * um TESTE e não uma frase: a fronteira entre o caixa da EMPRESA e o dinheiro do
 * CLIENTE é o que impede receita digitada de se disfarçar de importada, e o gate
 * de segurança de 14/08/2026 a registrou como acerto. Sprint que cria uma tabela
 * de cobrança POR TENANT é exatamente o momento em que alguém acha natural
 * "aproveitar" e pôr um `tenantId` no livro-caixa.
 *
 * NENHUM banco é tocado.
 */

/* ── Estado do banco falso ────────────────────────────────────────────────── */

interface LinhaCobranca {
  id: string;
  tenantId: string;
  kind: "SUCESSO" | "FALHA" | "ESTORNO";
  amountCents: number;
  currency: string;
  stripeInvoiceId: string | null;
  stripeChargeId: string | null;
  periodStart: Date | null;
  periodEnd: Date | null;
  failureCode: string | null;
  failureMessage: string | null;
  occurredAt: Date;
  createdAt: Date;
}

const h = vi.hoisted(() => ({
  linhas: [] as LinhaCobranca[],
  /** O `findMany` que a camada de dados montou — é o que o critério 10 mede. */
  consultas: [] as Record<string, unknown>[],
  inicioDoRegistro: new Date("2026-08-15T03:00:00Z") as Date | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/admin-audit", () => ({ recordAdminAudit: async () => {} }));

vi.mock("@repo/db", () => ({
  Prisma: {},
  searchTermVariants: (t: string) => [t],
  resolveTenantAdminEmails: async () => ({ emails: [], clinicName: null }),
  recordAdminSupportReply: async () => ({}),
  chargeRegistryStart: async () => h.inicioDoRegistro,
  prisma: {
    tenantCharge: {
      findMany: async (args: { where: { tenantId: string }; take: number }) => {
        h.consultas.push(args as unknown as Record<string, unknown>);
        /*
         * ⚠️ O DUBLÊ ORDENA COMO O BANCO ORDENARIA — pelo `orderBy` RECEBIDO, e
         * não por uma ordem fixa. Um dublê que devolvesse sempre ordenado por
         * `occurredAt` deixaria o teste do critério 10 verde sobre um código que
         * pede `createdAt`, que é exatamente o defeito procurado.
         */
        const campo = (args as { orderBy?: { occurredAt?: string; createdAt?: string }[] })
          .orderBy?.[0];
        const chave: keyof LinhaCobranca =
          campo && "createdAt" in campo ? "createdAt" : "occurredAt";
        return h.linhas
          .filter((l) => l.tenantId === args.where.tenantId)
          .sort((a, b) => (b[chave] as Date).getTime() - (a[chave] as Date).getTime())
          .slice(0, args.take);
      },
      count: async ({ where }: { where: { tenantId: string } }) =>
        h.linhas.filter((l) => l.tenantId === where.tenantId).length,
    },
  },
}));

const { COBRANCAS_TETO, readTenantCharges } = await import("@/lib/business-data-access");

/* ── Fixtures ─────────────────────────────────────────────────────────────── */

const TENANT = "org_1";
const T = (iso: string) => new Date(iso);

let seq = 0;
function semear(over: Partial<LinhaCobranca> = {}) {
  seq += 1;
  h.linhas.push({
    id: `tc_${seq}`,
    tenantId: TENANT,
    kind: "SUCESSO",
    amountCents: 24_900,
    currency: "brl",
    stripeInvoiceId: "in_agosto",
    stripeChargeId: null,
    periodStart: T("2026-08-01T00:00:00Z"),
    periodEnd: T("2026-09-01T00:00:00Z"),
    failureCode: null,
    failureMessage: null,
    occurredAt: T("2026-08-01T10:00:00Z"),
    createdAt: T("2026-08-01T10:00:00Z"),
    ...over,
  });
}

beforeEach(() => {
  h.linhas = [];
  h.consultas = [];
  h.inicioDoRegistro = T("2026-08-15T03:00:00Z");
  seq = 0;
});

/* ══════════════════════════════════════════════════════════════════════════ */

describe("critério 10 — a lista ordena pelo FATO, não pela gravação", () => {
  /** ☠️ Mata a mutação `orderBy: [{ createdAt: "desc" }]`. */
  it("o `orderBy` da consulta é `occurredAt`", async () => {
    semear();

    await readTenantCharges({ tenantId: TENANT });

    expect(h.consultas[0]!.orderBy).toEqual([{ occurredAt: "desc" }, { id: "desc" }]);
  });

  /**
   * ☠️ E o efeito, medido de ponta a ponta: um webhook gravado HOJE sobre um
   * fato de ONTEM aparece em ontem — antes do que foi gravado antes dele mas
   * aconteceu depois.
   */
  it("um evento gravado hoje sobre um fato de ontem entra na posição de ONTEM", async () => {
    semear({
      id: "fato_de_hoje",
      stripeInvoiceId: "in_hoje",
      occurredAt: T("2026-08-14T10:00:00Z"),
      createdAt: T("2026-08-14T10:00:05Z"),
    });
    semear({
      id: "fato_de_ontem_gravado_hoje",
      stripeInvoiceId: "in_ontem",
      occurredAt: T("2026-08-13T10:00:00Z"),
      // Gravado DEPOIS do de cima: reentrega atrasada do Stripe.
      createdAt: T("2026-08-14T18:00:00Z"),
    });

    const { grupos } = await readTenantCharges({ tenantId: TENANT });

    expect(grupos.map((g) => g.stripeInvoiceId)).toEqual(["in_hoje", "in_ontem"]);
  });

  it("a consulta é do tenant pedido, e só dele", async () => {
    semear();
    semear({ tenantId: "org_outro", stripeInvoiceId: "in_de_outro" });

    const { grupos } = await readTenantCharges({ tenantId: TENANT });

    expect(h.consultas[0]!.where).toEqual({ tenantId: TENANT });
    expect(grupos.map((g) => g.stripeInvoiceId)).toEqual(["in_agosto"]);
  });
});

describe("o teto não é silencioso (DIV9)", () => {
  it("a consulta pede exatamente o teto declarado", async () => {
    semear();

    await readTenantCharges({ tenantId: TENANT });

    expect(h.consultas[0]!.take).toBe(COBRANCAS_TETO);
  });

  it("abaixo do teto, `truncado` é falso e o total bate", async () => {
    semear();
    semear({ stripeInvoiceId: "in_julho" });

    const r = await readTenantCharges({ tenantId: TENANT });

    expect(r.truncado).toBe(false);
    expect(r.total).toBe(2);
  });

  /** ☠️ Mata a mutação `truncado: false` fixo. */
  it("acima do teto, `truncado` acende e o total continua REAL", async () => {
    for (let i = 0; i < COBRANCAS_TETO + 7; i += 1) {
      semear({
        stripeInvoiceId: `in_${i}`,
        occurredAt: new Date(T("2026-01-01T00:00:00Z").getTime() + i * 86_400_000),
      });
    }

    const r = await readTenantCharges({ tenantId: TENANT });

    expect(r.truncado).toBe(true);
    expect(r.total).toBe(COBRANCAS_TETO + 7);
  });
});

describe("critério 12 — a data de início do registro sobe com a leitura", () => {
  it("a data lida do banco chega ao consumidor", async () => {
    const r = await readTenantCharges({ tenantId: TENANT });

    expect(r.registroDesde).toEqual(T("2026-08-15T03:00:00Z"));
  });

  /** Ausência é `null`, nunca uma data inventada — a tela é que diz que não sabe. */
  it("sem a migration registrada, vem `null` e a leitura não quebra", async () => {
    h.inicioDoRegistro = null;

    const r = await readTenantCharges({ tenantId: TENANT });

    expect(r.registroDesde).toBeNull();
    expect(r.grupos).toEqual([]);
  });
});

describe("a classificação chega junto da leitura", () => {
  it("duas cobranças bem-sucedidas na mesma fatura sobem como duplicata", async () => {
    semear({ occurredAt: T("2026-08-01T10:00:00Z") });
    semear({ occurredAt: T("2026-08-01T10:02:00Z") });

    const r = await readTenantCharges({ tenantId: TENANT });

    expect(r.duplicatas).toHaveLength(1);
    expect(r.duplicatas[0]!.exigeEstorno).toBe(true);
  });

  it("cliente sem cobrança nenhuma: grupos e duplicatas vazios, e nada explode", async () => {
    const r = await readTenantCharges({ tenantId: TENANT });

    expect(r).toMatchObject({ grupos: [], duplicatas: [], total: 0, truncado: false });
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * Critério 11 — a fronteira que o sprint NÃO atravessou
 * ══════════════════════════════════════════════════════════════════════════ */

describe("⚠️ critério 11 — o CompanyLedgerEntry continua SEM tenantId", () => {
  const raiz = [process.cwd(), `${process.cwd()}/../..`]
    .map((b) => b.replace(/\\/g, "/").replace(/\/$/, ""))
    .find((b) => existsSync(`${b}/packages/db/prisma/schema.prisma`))!;

  const bloco = (nome: string): string => {
    const schema = readFileSync(`${raiz}/packages/db/prisma/schema.prisma`, "utf8");
    const i = schema.indexOf(`model ${nome} {`);
    expect(i, `model ${nome} não encontrado no schema`).toBeGreaterThan(-1);
    return schema.slice(i, schema.indexOf("\n}", i));
  };

  /**
   * ☠️ O teste que reprova se alguém acrescentar `tenantId` ao livro-caixa.
   *
   * O caixa da EMPRESA não tem cliente de propósito: a importação de receita do
   * sprint 9 RECEBE o `stripeCustomerId` e o descarta, e é esse descarte que
   * impede uma receita digitada à mão de se passar por importada do Stripe.
   * Este sprint criou uma tabela de cobrança por tenant a dois modelos de
   * distância — o momento exato em que "aproveitar e ligar os dois" parece uma
   * boa ideia.
   */
  it("o modelo do livro-caixa não declara `tenantId`", () => {
    expect(bloco("CompanyLedgerEntry")).not.toMatch(/^\s*tenantId\b/m);
  });

  it("nem o repasse entre sócios", () => {
    expect(bloco("PartnerPayout")).not.toMatch(/^\s*tenantId\b/m);
  });

  /** E o contrário, para o teste não passar por o modelo ter sumido: o novo TEM. */
  it("e a `TenantCharge` TEM `tenantId` — é o lado do cliente da fronteira", () => {
    expect(bloco("TenantCharge")).toMatch(/^\s*tenantId\s+String/m);
  });
});
