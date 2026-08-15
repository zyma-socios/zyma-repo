import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BillingChargeFact, BillingWebhookEvent } from "@repo/contracts";

/**
 * 🔥 SABOTAGEM — A INGESTÃO DE COBRANÇA FALHANDO (Sprint 14).
 * Gate `testar-sistema:falhas`, 15/08/2026.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * A PERGUNTA NÃO É "FALHA?", É "FALHA SEM ESTRAGO?"
 *
 * O estrago possível aqui tem nome e ordem de gravidade:
 *
 *  1. **Linha de cobrança duplicada.** É o pior. O painel passaria a acusar
 *     duplicata onde houve uma cobrança só, e o suporte devolveria dinheiro que
 *     não saiu — que a D73 classifica como pior que não alertar.
 *  2. **Evento perdido em silêncio.** Um 200 sobre uma falha faz o Stripe parar
 *     de reentregar, e a linha some para sempre: não há varredura que a
 *     reconstrua (`invoices.list` devolve o estado ATUAL da fatura).
 *  3. **Meia gravação.** `StripeEvent` gravado e cobrança não: o evento fica
 *     marcado como processado e o Stripe não reentrega.
 *
 * As três são medidas aqui por sabotagem de verdade — o dublê de transação faz
 * ROLLBACK, então "nada foi gravado" é observável e não presumido.
 */

interface CobrancaFalsa {
  tenantId: string;
  kind: string;
  externalRef: string;
  amountCents: number;
}

const h = vi.hoisted(() => ({
  cobrancas: [] as CobrancaFalsa[],
  stripeEvents: [] as string[],
  assinaturas: [] as Record<string, unknown>[],
  /**
   * FILA, e não um slot. Duas entregas em voo (`Promise.all`) escreveriam uma
   * por cima da outra num slot único, e o teste de corrida mediria o mesmo
   * evento duas vezes — que é o dublê provando o que ele mesmo montou.
   */
  fila: [] as BillingWebhookEvent[],
  /** Sabotagens. */
  falhaNoParse: null as Error | null,
  falhaNaCobranca: null as Error | null,
  falhaNaAssinatura: null as Error | null,
  sentry: [] as string[],
  /** Reserva imediata de PK/único — o Postgres reserva antes do commit. */
  reservas: new Set<string>(),
}));

process.env.STRIPE_SECRET_KEY = "sk_test_falsa_do_teste";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_falso";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/billing", () => ({
  billingProviders: { stripe: true },
  buildPayment: () => ({
    parseWebhook: async () => {
      if (h.falhaNoParse) throw h.falhaNoParse;
      const e = h.fila.shift();
      if (!e) throw new Error("nenhum evento armado");
      return e;
    },
  }),
}));
vi.mock("@/lib/plan-change", () => ({ applyPendingPlanChange: async () => {} }));
vi.mock("@/lib/billing-emails", () => ({ sendBillingEmail: async () => {} }));
vi.mock("@/lib/observability", () => ({
  captureIssue: async (_l: unknown, msg: string) => {
    h.sentry.push(msg);
  },
  log: { webhook: { info: () => {}, error: () => {} } },
}));

vi.mock("@repo/db", () => {
  class PrismaClientKnownRequestError extends Error {
    code: string;
    constructor(message: string, code: string) {
      super(message);
      this.name = "PrismaClientKnownRequestError";
      this.code = code;
    }
  }

  const cliente = (pendentes?: (() => void)[], reservados?: string[]) => {
    const escrever = (op: () => void) => (pendentes ? pendentes.push(op) : op());
    const reservar = (chave: string) => {
      if (h.reservas.has(chave)) {
        throw new PrismaClientKnownRequestError("Unique constraint failed", "P2002");
      }
      h.reservas.add(chave);
      reservados?.push(chave);
    };
    return {
    stripeEvent: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        h.stripeEvents.includes(where.id) ? { id: where.id } : null,
      create: async ({ data }: { data: { id: string } }) => {
        reservar(`evt:${data.id}`);
        escrever(() => h.stripeEvents.push(data.id));
        return data;
      },
    },
    tenantCharge: {
      create: async ({ data }: { data: CobrancaFalsa }) => {
        if (h.falhaNaCobranca) throw h.falhaNaCobranca;
        reservar(`ref:${data.externalRef}`);
        escrever(() => h.cobrancas.push({ ...data }));
        return data;
      },
    },
    subscription: {
      findUnique: async () => h.assinaturas[0] ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        if (h.falhaNaAssinatura) throw h.falhaNaAssinatura;
        escrever(() => h.assinaturas.push({ ...data }));
        return data;
      },
      updateMany: async ({ data }: { data: Record<string, unknown> }) => {
        if (h.falhaNaAssinatura) throw h.falhaNaAssinatura;
        escrever(() => {
          if (h.assinaturas[0]) h.assinaturas[0] = { ...h.assinaturas[0], ...data };
        });
        return { count: 1 };
      },
      deleteMany: async () => ({ count: 0 }),
    },
    auditLog: { create: async (a: unknown) => a },
    subscriptionEvent: { createMany: async () => ({ count: 0 }) },
    };
  };

  /**
   * ⚠️ A TRANSAÇÃO É UMA FILA DE OPERAÇÕES PENDENTES, NÃO UM SNAPSHOT.
   *
   * A primeira versão deste dublê guardava uma cópia do estado e a restaurava no
   * rollback. Isso mede errado sob concorrência, e o erro é traiçoeiro: duas
   * transações sobrepostas terminam com a que falhou APAGANDO as linhas que a
   * outra commitou — o Postgres não faz isso. O teste de corrida devolvia zero
   * linhas e parecia um defeito do código de produção.
   *
   * Aqui cada escrita vira uma operação pendente que só toca `h` no commit; o
   * rollback é DESCARTAR as pendentes. É o modelo que
   * `webhook-memoria-sabotagem.test.ts` já usa, e pelo mesmo motivo.
   *
   * A reserva da PK/único é imediata (fora da fila), como o Postgres faz com
   * duas inserções em voo — e é ela que faz a segunda entrega perder.
   */
  const rodar = async <T,>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
    const pendentes: (() => void)[] = [];
    const reservados: string[] = [];
    try {
      const r = await fn(cliente(pendentes, reservados));
      for (const op of pendentes) op(); // COMMIT
      return r;
    } catch (erro) {
      for (const id of reservados) {
        h.reservas.delete(id); // ROLLBACK: a reserva volta
      }
      throw erro;
    }
  };

  return {
    Prisma: { PrismaClientKnownRequestError },
    prisma: cliente(),
    withTenant: async <T,>(_t: string, fn: (tx: unknown) => Promise<T>) => rodar(fn),
  };
});

const { POST } = await import("@/app/api/webhooks/stripe/route");

/* ── Fixtures ─────────────────────────────────────────────────────────────── */

const TENANT = "org_andorinha";

const cobranca = (over: Partial<BillingChargeFact> = {}): BillingChargeFact => ({
  kind: "SUCESSO",
  amountCents: 24_900,
  currency: "brl",
  stripeInvoiceId: "in_agosto",
  stripeChargeId: "ch_1",
  periodStart: new Date("2026-08-01T00:00:00Z"),
  periodEnd: new Date("2026-09-01T00:00:00Z"),
  failureCode: null,
  failureMessage: null,
  ...over,
});

const evento = (over: Partial<BillingWebhookEvent> = {}): BillingWebhookEvent =>
  ({
    id: "evt_1",
    type: "invoice.payment_succeeded",
    criadoEm: new Date("2026-08-01T10:00:00Z"),
    tenantId: TENANT,
    subscription: {
      stripeCustomerId: "cus_1",
      stripeSubId: "sub_1",
      status: "ACTIVE",
      priceId: "price_1",
      quantity: 3,
      currentPeriodEnd: new Date("2026-09-01T00:00:00Z"),
      plan: "CLINICA",
      billingInterval: "month",
      extraSeatItemId: null,
      cancelAtPeriodEnd: false,
    },
    cobranca: cobranca(),
    ...over,
  }) as BillingWebhookEvent;

async function entregar(e: BillingWebhookEvent | null) {
  if (e) h.fila.push(e);
  return POST(
    new Request("https://app/api/webhooks/stripe", {
      method: "POST",
      headers: { "stripe-signature": "t=1,v1=falsa" },
      body: "{}",
    }) as never,
  );
}

beforeEach(() => {
  h.cobrancas = [];
  h.stripeEvents = [];
  h.assinaturas = [];
  h.sentry = [];
  h.falhaNoParse = null;
  h.falhaNaCobranca = null;
  h.falhaNaAssinatura = null;
  h.fila = [];
  h.reservas.clear();
});

/* ══════════════════════════════════════════════════════════════════════════
 * 1. O BANCO CAI NO MEIO
 * ══════════════════════════════════════════════════════════════════════════ */

describe("banco fora no meio da transação", () => {
  /**
   * ☠️ O cenário 3 do cabeçalho: `StripeEvent` gravado e cobrança não. O evento
   * ficaria marcado como processado, o Stripe pararia de reentregar, e a linha
   * sumiria para sempre — não há varredura que a reconstrua.
   */
  it("a cobrança falhando REVERTE o `StripeEvent` junto — o Stripe reentrega", async () => {
    h.falhaNaCobranca = new Error("connection terminated unexpectedly");

    const r = await entregar(evento());

    expect(r.status).toBe(500);
    expect(h.cobrancas).toEqual([]);
    expect(h.stripeEvents, "o evento ficou marcado como processado").toEqual([]);
  });

  it("e o 500 é gritado no Sentry, sem vazar o motivo técnico na resposta", async () => {
    h.falhaNaCobranca = new Error("connect ECONNREFUSED 10.0.0.4:5432");

    const r = await entregar(evento());

    expect(h.sentry).toHaveLength(1);
    expect(JSON.stringify(await r.json())).not.toContain("ECONNREFUSED");
  });

  it("no caminho do ESTORNO vale igual: nada gravado, 500, reentrega", async () => {
    h.falhaNaCobranca = new Error("banco fora");

    const r = await entregar(
      evento({ id: "evt_estorno", type: "charge.refunded", subscription: null }),
    );

    expect(r.status).toBe(500);
    expect(h.cobrancas).toEqual([]);
    expect(h.stripeEvents).toEqual([]);
  });

  /**
   * O inverso: a escrita da ASSINATURA falha. A cobrança já foi enfileirada na
   * mesma transação — ela tem de cair junto, senão a reentrega criaria a segunda
   * linha da mesma cobrança e o painel acusaria duplicata onde houve uma só.
   */
  it("a assinatura falhando derruba a cobrança junto — senão a reentrega duplica a linha", async () => {
    h.assinaturas.push({ tenantId: TENANT, lastStripeEventAt: null, status: "ACTIVE" });
    h.falhaNaAssinatura = new Error("deadlock detected");

    await entregar(evento());

    expect(h.cobrancas).toEqual([]);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * 2. O STRIPE FORA DO AR
 * ══════════════════════════════════════════════════════════════════════════ */

describe("o Stripe fora do ar na normalização", () => {
  /**
   * `normalizeEvent` faz leituras de API (a assinatura live; no estorno, também
   * a fatura). Se elas falharem, o evento nem chega ao handler. O que importa é
   * o STATUS: só 5xx/4xx fazem o Stripe reentregar.
   */
  it("falha ao normalizar NÃO responde 200 — o evento precisa voltar", async () => {
    h.falhaNoParse = new Error("Falha ao carregar a fatura no Stripe.");

    const r = await entregar(null);

    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(h.cobrancas).toEqual([]);
    expect(h.sentry).toHaveLength(1);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * 3. REENTREGA E CORRIDA
 * ══════════════════════════════════════════════════════════════════════════ */

describe("reentrega e entregas simultâneas", () => {
  it("a reentrega responde 200 `duplicate` e NÃO cria a segunda linha", async () => {
    await entregar(evento());
    const r = await entregar(evento());

    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ duplicate: true });
    expect(h.cobrancas).toHaveLength(1);
  });

  /**
   * ☠️ O CENÁRIO 1, e o mais caro. Duas entregas do MESMO evento em voo, sem o
   * fast path (o `findUnique` de cima não vê o que a outra ainda não commitou).
   * Quem impede a segunda linha é o `@unique` do BANCO, não a checagem em
   * memória — e o P2002 tem de virar 200, não 500.
   */
  it("duas entregas SIMULTÂNEAS do mesmo evento produzem UMA linha só", async () => {
    const [a, b] = await Promise.all([entregar(evento()), entregar(evento())]);

    expect(h.cobrancas).toHaveLength(1);
    const status = [a.status, b.status].sort();
    expect(status).toEqual([200, 200]);
  });

  /**
   * E duas cobranças DIFERENTES da mesma fatura em voo continuam virando duas
   * linhas — a trava é por entrega, e ela não pode virar trava por fatura sob
   * concorrência.
   */
  it("duas entregas simultâneas de eventos DIFERENTES da mesma fatura produzem DUAS linhas", async () => {
    await Promise.all([
      entregar(evento({ id: "evt_falha", cobranca: cobranca({ kind: "FALHA" }) })),
      entregar(evento({ id: "evt_ok" })),
    ]);

    expect(h.cobrancas).toHaveLength(2);
    expect(h.cobrancas.map((c) => c.kind).sort()).toEqual(["FALHA", "SUCESSO"]);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * 4. PAYLOAD SUJO
 * ══════════════════════════════════════════════════════════════════════════ */

describe("dado malformado não derruba nem inventa", () => {
  it("cobrança sem fatura e sem período grava a linha assim mesmo", async () => {
    const r = await entregar(
      evento({
        cobranca: cobranca({ stripeInvoiceId: null, periodStart: null, periodEnd: null }),
      }),
    );

    expect(r.status).toBe(200);
    expect(h.cobrancas).toHaveLength(1);
  });

  /**
   * Valor zero é gravado como zero. NÃO se inventa número: uma cobrança de R$
   * 0,00 na tela é estranha e faz alguém conferir; um valor chutado é pior,
   * porque parece certo.
   */
  it("valor zero é gravado como zero, sem substituição", async () => {
    await entregar(evento({ cobranca: cobranca({ amountCents: 0 }) }));

    expect(h.cobrancas[0]!.amountCents).toBe(0);
  });

  it("evento sem assinatura e sem cobrança não grava NADA — nem o StripeEvent", async () => {
    const r = await entregar(evento({ subscription: null, cobranca: null }));

    expect(await r.json()).toMatchObject({ ignored: true });
    expect(h.stripeEvents).toEqual([]);
    expect(h.cobrancas).toEqual([]);
  });

  it("evento sem tenant não grava — não há sob qual RLS escrever", async () => {
    await entergarSemTenant();

    expect(h.cobrancas).toEqual([]);
  });
});

async function entergarSemTenant() {
  return entregar(evento({ tenantId: null }));
}
