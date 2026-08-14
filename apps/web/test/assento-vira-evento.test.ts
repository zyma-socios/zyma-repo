import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ✅ TRAVA COMPORTAMENTAL — COMPRAR ASSENTO VIRA LINHA NA LINHA DO TEMPO (B91).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE ARQUIVO EXISTE, TENDO O B91 UM ARQUIVO SÓ DELE
 *
 * `subscription-events-escrita-local.test.ts` provou o defeito e virou trava —
 * mas a trava é TEXTUAL. Ela afirma coisas como
 *
 *     expect(ler("lib/billing.ts")).toContain("subscriptionEvent")
 *     expect(doEvento).toBeGreaterThan(daTransacao)   // posição no arquivo
 *
 * A rerodada do gate `testar-sistema:features` (14/08/2026) mediu o que isso
 * vale. Bastou prefixar a escrita com uma condição falsa:
 *
 *     if (Date.now() < 0) await tx.subscriptionEvent.create({ … })
 *
 * A string continua no arquivo, na mesma posição, depois do `withTenant`. O
 * evento nunca mais é gravado. **A suíte do `apps/web` seguiu 412 verdes.**
 *
 * É a mesma família do B87, cuja trava afirmava `fonte.includes(
 * "allowSuspendedTenant")` e teria passado com `: false`. Teste que lê o
 * código-fonte prova que alguém DIGITOU uma coisa; só a execução prova que ela
 * ACONTECE.
 *
 * ⚠️ E o que está em jogo aqui é o pedido literal que originou o sprint 10 —
 * *"…ou se ela comprou um novo assento"*. Se esta escrita morrer de novo, o
 * número ANTERIOR de assentos deixa de existir em qualquer lugar: a
 * `Subscription.quantity` é sobrescrita, o webhook chega depois e vê diff
 * vazio, e a aba fica sem a única fonte que teria a informação.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE É DUBLADO, E O QUE NÃO É
 *
 * Prisma e Stripe são dublês — não há banco nem rede aqui. `eventoDeAssentos`
 * é o MÓDULO DE VERDADE: dublá-lo faria o teste provar que o dublê monta o
 * evento, que não interessa a ninguém.
 */

const h = vi.hoisted(() => ({
  /** A ordem real das operações — é ela que prova "Stripe antes do banco". */
  log: [] as string[],
  assinatura: null as Record<string, unknown> | null,
  /** Médicos com assento ATIVO — a contagem que vira `quantity`. */
  medicos: 0,
  /** `updateMany` casou linha? 0 = outra escrita ganhou a corrida (CAS). */
  linhasTrocadas: 1,
  eventos: [] as Record<string, unknown>[],
  trilha: [] as Record<string, unknown>[],
  quantidadesNoStripe: [] as number[],
  falhas: [] as string[],
}));

vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_trava_b91");

vi.mock("next/navigation", () => ({ redirect: () => {} }));
vi.mock("@/lib/plan-pricing", () => ({ buildPlanPriceResolvers: () => ({}) }));
vi.mock("@/lib/observability", () => ({
  captureIssue: (msg: string) => h.falhas.push(msg),
  log: { info: () => {}, warn: () => {}, error: () => {} },
}));

vi.mock("@repo/core/adapters", () => ({
  StripePaymentAdapter: class {
    async syncQuantity({ quantity }: { quantity: number }) {
      h.log.push("stripe");
      h.quantidadesNoStripe.push(quantity);
    }
  },
}));

vi.mock("@repo/db", () => {
  const tx = {
    subscription: {
      findUnique: async () => h.assinatura,
      updateMany: async ({ data }: { data: { quantity: number } }) => {
        h.log.push(`banco:quantity=${data.quantity}`);
        return { count: h.linhasTrocadas };
      },
    },
    auditLog: { create: async ({ data }: { data: Record<string, unknown> }) => void h.trilha.push(data) },
    subscriptionEvent: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        h.log.push("evento");
        h.eventos.push(data);
        return data;
      },
    },
  };
  return {
    prisma: {
      member: {
        findMany: async () =>
          Array.from({ length: h.medicos }, () => ({ role: "MEDICO" })),
      },
    },
    withTenant: async <T>(_tenantId: string, fn: (t: typeof tx) => Promise<T>) => fn(tx),
  };
});

const { syncSeatQuantity } = await import("@/lib/billing");

const TENANT = "org_abc123";

const assinaturaCom = (quantity: number) => ({
  tenantId: TENANT,
  stripeSubId: "sub_1",
  status: "ACTIVE",
  quantity,
  plan: "CLINICA",
});

beforeEach(() => {
  h.log = [];
  h.eventos = [];
  h.trilha = [];
  h.quantidadesNoStripe = [];
  h.falhas = [];
  h.linhasTrocadas = 1;
  h.assinatura = assinaturaCom(2);
  h.medicos = 3;
});

describe("comprar assento vira evento — na ORIGEM, e não no webhook", () => {
  /**
   * ☠️ Mata a mutação `if (Date.now() < 0) await tx.subscriptionEvent.create(…)`,
   * que a trava textual do B91 deixa passar.
   *
   * A asserção é sobre o EFEITO: uma linha nasceu, com o número de antes e o de
   * depois. Nenhuma leitura de arquivo-fonte.
   */
  it("promover o terceiro médico grava a linha, com o número ANTERIOR dentro", async () => {
    await syncSeatQuantity(TENANT);

    expect(h.eventos, "nenhum SubscriptionEvent nasceu da compra de assento").toHaveLength(1);
    expect(h.eventos[0]!.kind).toBe("ASSENTOS_ALTERADOS");
    expect(h.eventos[0]!.fromQuantity).toBe(2);
    expect(h.eventos[0]!.toQuantity).toBe(3);
    expect(h.eventos[0]!.tenantId).toBe(TENANT);
  });

  /**
   * A ORDEM é o coração do B91: o Stripe é avisado primeiro e o webhook já está
   * a caminho quando a cópia local muda. O evento tem de nascer JUNTO com a
   * escrita local — se nascesse antes dela, uma falha de banco deixaria um fato
   * registrado que não aconteceu.
   */
  it("Stripe primeiro, depois a nossa cópia, e o evento junto com ela", async () => {
    await syncSeatQuantity(TENANT);

    expect(h.log).toEqual(["stripe", "banco:quantity=3", "evento"]);
  });

  /**
   * O compare-and-swap: duas mudanças em voo (dois convites aceitos juntos)
   * liam o mesmo valor antigo. A que perde a corrida não casa linha nenhuma —
   * e NÃO PODE gravar evento, senão a aba mostraria "de 2 para 3" duas vezes,
   * ou um `de` que já não era verdade.
   */
  it("quem perde a corrida do compare-and-swap não grava evento nenhum", async () => {
    h.linhasTrocadas = 0;

    await syncSeatQuantity(TENANT);

    expect(h.quantidadesNoStripe).toEqual([3]); // o Stripe foi chamado…
    expect(h.eventos, "a escrita perdedora inventou um fato").toHaveLength(0);
    expect(h.trilha).toHaveLength(0);
  });

  /** Devolver assento também é fato, e o evento tem de saber a direção. */
  it("devolver assento grava o evento na direção contrária", async () => {
    h.assinatura = assinaturaCom(4);
    h.medicos = 2;

    await syncSeatQuantity(TENANT);

    expect(h.eventos[0]!.fromQuantity).toBe(4);
    expect(h.eventos[0]!.toQuantity).toBe(2);
  });

  /**
   * Sem mudança não há fato — o mesmo princípio que o webhook aplica no diff.
   * Um evento por chamada de rotina encheria a aba de linhas "de 3 para 3".
   */
  it("recontagem que dá no mesmo número não grava nada", async () => {
    h.medicos = 2; // igual ao `quantity` atual

    await syncSeatQuantity(TENANT);

    expect(h.log).toEqual([]);
    expect(h.eventos).toHaveLength(0);
  });

  /** Clínica sem assinatura no Stripe não tem o que sincronizar nem o que registrar. */
  it("sem assinatura, nada é chamado e nada é gravado", async () => {
    h.assinatura = null;

    await syncSeatQuantity(TENANT);

    expect(h.log).toEqual([]);
    expect(h.eventos).toHaveLength(0);
  });

  /**
   * O evento nascido na origem NÃO carrega `stripeEventId`, de propósito: a
   * origem foi uma ação nossa, e inventar um `evt_` mandaria quem investiga
   * procurar no dashboard do Stripe uma linha que não existe.
   */
  it("o evento da origem não finge ter vindo de um evento do Stripe", async () => {
    await syncSeatQuantity(TENANT);

    expect(h.eventos[0]!.stripeEventId).toBeNull();
    expect(h.eventos[0]!.stripeEventType).toBe("zyma.seat_sync");
  });
});
