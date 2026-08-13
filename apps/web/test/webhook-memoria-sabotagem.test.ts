import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BillingSubscriptionSnapshot, BillingWebhookEvent } from "@repo/contracts";

/**
 * SABOTAGEM DO WEBHOOK QUE ALIMENTA A LINHA DO TEMPO (Sprint 10) —
 * GATE `testar-sistema:falhas`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE `subscription-events.test.ts` JÁ PROVA — E ONDE ELE PARA
 *
 * Aquele arquivo testa a DERIVAÇÃO: função pura, dois estados entram, fatos
 * saem. 21 casos, e são bons. Mas a função pura nunca vê o que este arquivo
 * ataca, porque as três coisas abaixo acontecem FORA dela:
 *
 *   1. de ONDE vem o `anterior` — de um `findUnique` feito dentro da mesma
 *      transação, sem lock, enquanto outro worker faz o mesmo;
 *   2. QUANDO o evento chega — o Stripe reentrega por até três dias e NÃO
 *      garante ordem, e o snapshot de `customer.subscription.*` vem do PAYLOAD
 *      (estado congelado no instante do evento), não de uma leitura viva;
 *   3. o que acontece com a FONTE DA VERDADE quando a MEMÓRIA falha — os
 *      `create` da linha do tempo entram na mesma transação do `upsert`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE É DUBLÊ E O QUE É REAL
 *
 * REAL: `app/api/webhooks/stripe/route.ts` inteiro e
 * `lib/subscription-events.ts` (a derivação de verdade, não um dublê dela).
 *
 * DUBLÊ: o Prisma (com `$transaction` que DESFAZ, e o unique da PK de
 * `StripeEvent` como reserva imediata), o adapter do Stripe (nenhuma
 * assinatura HMAC é verificada aqui — isso é outro gate), o e-mail e o Sentry.
 * Nenhuma rede, nenhum banco.
 */

interface EventoStripeFalso {
  id: string;
  type: string;
}

interface AssinaturaFalsa {
  tenantId: string;
  stripeCustomerId: string;
  stripeSubId: string;
  status: string;
  priceId: string;
  quantity: number;
  currentPeriodEnd: Date | null;
  plan: string | null;
  billingInterval: string | null;
  extraSeatItemId: string | null;
  cancelAtPeriodEnd: boolean;
}

interface EventoDaLinhaDoTempo {
  tenantId: string;
  kind: string;
  fromQuantity: number | null;
  toQuantity: number | null;
  fromPlan: string | null;
  toPlan: string | null;
  fromStatus: string | null;
  toStatus: string | null;
  stripeEventId: string;
  stripeEventType: string;
  occurredAt: Date;
}

interface EstadoDb {
  stripeEvents: EventoStripeFalso[];
  assinaturas: AssinaturaFalsa[];
  linhaDoTempo: EventoDaLinhaDoTempo[];
  auditoria: { tenantId: string; action: string }[];
}

const h = vi.hoisted(() => ({
  db: {
    stripeEvents: [],
    assinaturas: [],
    linhaDoTempo: [],
    auditoria: [],
  } as EstadoDb,
  /** Reserva imediata da PK de `StripeEvent` — o unique vale antes do commit. */
  reservas: new Set<string>(),
  /** O evento que o adapter falso vai devolver na próxima chamada. */
  proximoEvento: null as BillingWebhookEvent | null,
  /** Sabotagem: a gravação da MEMÓRIA explode. */
  falhaCreateMany: null as Error | null,
  /** Ganchos para forçar o entrelaçamento de dois workers. */
  aposLerAnterior: null as null | (() => Promise<void>),
  sentry: [] as { msg: string; erro: unknown }[],
  emails: [] as string[],
}));

process.env.STRIPE_SECRET_KEY = "sk_test_falsa_do_teste";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_falso";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/billing", () => ({
  billingProviders: { stripe: true },
  buildPayment: () => ({
    parseWebhook: async () => {
      if (!h.proximoEvento) throw new Error("nenhum evento armado no dublê");
      return h.proximoEvento;
    },
  }),
}));

vi.mock("@/lib/plan-change", () => ({ applyPendingPlanChange: async () => {} }));
vi.mock("@/lib/billing-emails", () => ({
  sendBillingEmail: async (_t: string, kind: string) => {
    h.emails.push(kind);
  },
}));
vi.mock("@/lib/observability", () => ({
  captureIssue: async (_log: unknown, msg: string, erro: unknown) => {
    h.sentry.push({ msg, erro });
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

  /**
   * ⚠️ A TRANSAÇÃO É UMA FILA DE OPERAÇÕES, E NÃO UMA CÓPIA DO BANCO.
   *
   * Uma cópia-e-substitui seria mais simples de escrever e mediria a coisa
   * errada: duas transações sobrepostas terminariam com a última APAGANDO as
   * linhas que a outra inseriu, o que o Postgres não faz. Aqui cada escrita
   * vira uma operação pendente que só toca `h.db` no commit — inserção APENDA
   * (linhas diferentes convivem) e o `upsert` é last-writer-wins na LINHA.
   *
   * As leituras vão ao estado já COMMITADO, que é o que READ COMMITTED entrega
   * a cada statement — e é justamente por isso que dois workers conseguem ler o
   * mesmo `anterior`.
   */
  type Operacao = () => void;

  const clienteSobre = (estado: EstadoDb, diario: string[], pendentes?: Operacao[]) => ({
    stripeEvent: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        estado.stripeEvents.find((e) => e.id === where.id) ?? null,
      create: async ({ data }: { data: EventoStripeFalso }) => {
        // A PK reserva NO ATO, como o Postgres faz com duas inserções em voo.
        if (h.reservas.has(data.id)) {
          throw new PrismaClientKnownRequestError(
            "Unique constraint failed on the fields: (`id`)",
            "P2002",
          );
        }
        h.reservas.add(data.id);
        diario.push(data.id);
        escrever(pendentes, () => estado.stripeEvents.push({ ...data }));
        return data;
      },
    },
    subscription: {
      findUnique: async ({ where }: { where: { tenantId: string } }) => {
        const achada = estado.assinaturas.find((s) => s.tenantId === where.tenantId) ?? null;
        const gancho = h.aposLerAnterior;
        if (gancho) {
          // Só dispara uma vez: o segundo worker não deve reentrar no gancho.
          h.aposLerAnterior = null;
          await gancho();
        }
        return achada ? { ...achada } : null;
      },
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: { tenantId: string };
        create: AssinaturaFalsa;
        update: Partial<AssinaturaFalsa>;
      }) => {
        escrever(pendentes, () => {
          const i = estado.assinaturas.findIndex((s) => s.tenantId === where.tenantId);
          if (i < 0) estado.assinaturas.push({ ...create });
          else estado.assinaturas[i] = { ...estado.assinaturas[i]!, ...update };
        });
        return create;
      },
      deleteMany: async () => ({ count: 0 }),
    },
    auditLog: {
      create: async ({ data }: { data: { tenantId: string; action: string } }) => {
        escrever(pendentes, () =>
          estado.auditoria.push({ tenantId: data.tenantId, action: data.action }),
        );
        return data;
      },
    },
    subscriptionEvent: {
      createMany: async ({ data }: { data: EventoDaLinhaDoTempo[] }) => {
        if (h.falhaCreateMany) throw h.falhaCreateMany;
        escrever(pendentes, () => estado.linhaDoTempo.push(...data.map((d) => ({ ...d }))));
        return { count: data.length };
      },
    },
  });

  /** Enfileira (dentro de transação) ou aplica na hora (fora dela). */
  const escrever = (pendentes: Operacao[] | undefined, op: Operacao) => {
    if (pendentes) pendentes.push(op);
    else op();
  };

  const rodarTransacao = async <T,>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
    const pendentes: Operacao[] = [];
    const diario: string[] = [];
    try {
      const r = await fn(clienteSobre(h.db, diario, pendentes));
      for (const op of pendentes) op(); // COMMIT
      return r;
    } catch (erro) {
      // ROLLBACK: nada foi aplicado, e a reserva da PK volta.
      for (const id of diario) h.reservas.delete(id);
      throw erro;
    }
  };

  return {
    Prisma: { PrismaClientKnownRequestError },
    prisma: clienteSobre(h.db, []),
    withTenant: async <T,>(_tenantId: string, fn: (tx: unknown) => Promise<T>) =>
      rodarTransacao(fn),
  };
});

const { POST } = await import("@/app/api/webhooks/stripe/route");

/* ══════════════════════════════════════════════════════════════════════════
 * FIXTURES
 * ══════════════════════════════════════════════════════════════════════════ */

const TENANT = "org_andorinha";
const T0 = new Date("2026-08-10T12:00:00.000Z").getTime();
const emT = (offsetMs: number) => new Date(T0 + offsetMs);

function snapshot(over: Partial<BillingSubscriptionSnapshot> = {}): BillingSubscriptionSnapshot {
  return {
    stripeCustomerId: "cus_1",
    stripeSubId: "sub_1",
    status: "ACTIVE",
    priceId: "price_1",
    quantity: 3,
    currentPeriodEnd: emT(30 * 24 * 3600 * 1000),
    plan: "CLINICA",
    billingInterval: "month",
    extraSeatItemId: null,
    cancelAtPeriodEnd: false,
    ...over,
  } as BillingSubscriptionSnapshot;
}

function evento(over: Partial<BillingWebhookEvent> = {}): BillingWebhookEvent {
  return {
    id: "evt_1",
    type: "customer.subscription.updated",
    criadoEm: emT(0),
    tenantId: TENANT,
    subscription: snapshot(),
    ...over,
  } as BillingWebhookEvent;
}

/** Dispara o webhook com o evento dado. O corpo é irrelevante: o adapter é dublê. */
async function entregar(e: BillingWebhookEvent) {
  h.proximoEvento = e;
  return POST(
    new Request("https://app/api/webhooks/stripe", {
      method: "POST",
      headers: { "stripe-signature": "t=1,v1=falsa" },
      body: "{}",
    }) as never,
  );
}

function semearAssinatura(over: Partial<AssinaturaFalsa> = {}) {
  h.db.assinaturas.push({
    tenantId: TENANT,
    stripeCustomerId: "cus_1",
    stripeSubId: "sub_1",
    status: "ACTIVE",
    priceId: "price_1",
    quantity: 3,
    currentPeriodEnd: emT(0),
    plan: "CLINICA",
    billingInterval: "month",
    extraSeatItemId: null,
    cancelAtPeriodEnd: false,
    ...over,
  });
}

const assinaturaAtual = () => h.db.assinaturas.find((s) => s.tenantId === TENANT)!;
const linhaDoTempo = () => h.db.linhaDoTempo;

beforeEach(() => {
  h.db.stripeEvents = [];
  h.db.assinaturas = [];
  h.db.linhaDoTempo = [];
  h.db.auditoria = [];
  h.reservas.clear();
  h.proximoEvento = null;
  h.falhaCreateMany = null;
  h.aposLerAnterior = null;
  h.sentry.length = 0;
  h.emails.length = 0;
});

/* ══════════════════════════════════════════════════════════════════════════
 * 1. REENTREGA — o Stripe reentrega por até três dias
 * ══════════════════════════════════════════════════════════════════════════ */

describe("1. Reentrega do MESMO evento não duplica a memória", () => {
  it("segunda entrega bate no fast path e não grava nada", async () => {
    semearAssinatura({ quantity: 2 });

    const primeira = await entregar(evento());
    expect(primeira.status).toBe(200);
    expect(linhaDoTempo()).toHaveLength(1);
    expect(linhaDoTempo()[0]!.kind).toBe("ASSENTOS_ALTERADOS");

    const segunda = await entregar(evento());
    expect(await segunda.json()).toEqual({ ok: true, duplicate: true });
    expect(linhaDoTempo()).toHaveLength(1);
  });

  it("reentrega que ESCAPA do fast path (corrida) bate no unique e reverte TUDO", async () => {
    semearAssinatura({ quantity: 2 });
    await entregar(evento());
    expect(linhaDoTempo()).toHaveLength(1);

    // Apaga só a linha que o fast path consulta, mantendo a RESERVA da PK: é
    // exatamente o estado de dois workers com o mesmo evento em voo — o
    // `findUnique` do segundo não vê o do primeiro, que ainda não commitou.
    h.db.stripeEvents = [];

    const res = await entregar(evento());
    expect(await res.json()).toEqual({ ok: true, duplicate: true });
    // Nenhuma linha a mais: o `createMany` estava DENTRO da transação revertida.
    expect(linhaDoTempo()).toHaveLength(1);
  });

  it("a reentrega não reescreve a assinatura com um estado mais velho", async () => {
    semearAssinatura({ quantity: 2 });
    await entregar(evento({ subscription: snapshot({ quantity: 5 }) }));
    expect(assinaturaAtual().quantity).toBe(5);

    await entregar(evento({ subscription: snapshot({ quantity: 5 }) }));
    expect(assinaturaAtual().quantity).toBe(5);
    expect(linhaDoTempo()).toHaveLength(1);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * 2. ⚠️ ACHADO S10-B — DOIS WORKERS, DOIS EVENTOS DIFERENTES, O MESMO `anterior`
 *
 * O `findUnique` que produz o `anterior` roda DENTRO da transação e SEM lock de
 * linha. Sob READ COMMITTED (o padrão do Postgres), duas transações
 * sobrepostas leem o MESMO estado antigo, cada uma calcula o diff contra ele, e
 * as duas commitam. A `Subscription` termina com o valor de quem commitou por
 * último — e a linha do tempo guarda DOIS eventos partindo do mesmo lugar.
 *
 * É a MESMA classe do B65 (`lastMessageAt` do suporte), que já está aberto em
 * docs/BUGS.md: comparação em memória entre leitura e escrita.
 * ══════════════════════════════════════════════════════════════════════════ */

describe("2. ACHADO S10-B: dois eventos concorrentes derivam do mesmo estado", () => {
  /**
   * Entrelaça de verdade: o worker A para logo depois de ler o `anterior`, o
   * worker B roda inteiro, e só então A segue e commita.
   */
  async function doisWorkersEntrelacados() {
    semearAssinatura({ quantity: 2 });

    let bTerminou: Promise<Response> | null = null;
    h.aposLerAnterior = async () => {
      // B entra AQUI, com A parado entre o `findUnique` e o `upsert`.
      bTerminou = entregar(
        evento({ id: "evt_B", criadoEm: emT(1000), subscription: snapshot({ quantity: 4 }) }),
      );
      await bTerminou;
    };

    const a = await entregar(
      evento({ id: "evt_A", criadoEm: emT(0), subscription: snapshot({ quantity: 3 }) }),
    );
    await bTerminou;
    return a;
  }

  it("os dois eventos são aceitos — nenhum erro aparece para o Stripe", async () => {
    const a = await doisWorkersEntrelacados();
    expect(a.status).toBe(200);
    expect(linhaDoTempo()).toHaveLength(2);
  });

  it("⚠️ os DOIS partem de `2`: o segundo não enxergou o primeiro", async () => {
    await doisWorkersEntrelacados();

    const assentos = linhaDoTempo().filter((e) => e.kind === "ASSENTOS_ALTERADOS");
    expect(assentos.map((e) => [e.fromQuantity, e.toQuantity])).toEqual([
      [2, 4],
      [2, 3],
    ]);
  });

  it.fails(
    "S10-B: a cadeia de assentos é contínua (o `to` de um é o `from` do seguinte)",
    async () => {
      await doisWorkersEntrelacados();

      const cronologica = linhaDoTempo()
        .filter((e) => e.kind === "ASSENTOS_ALTERADOS")
        .sort((x, y) => x.occurredAt.getTime() - y.occurredAt.getTime());

      for (let i = 1; i < cronologica.length; i++) {
        expect(cronologica[i]!.fromQuantity).toBe(cronologica[i - 1]!.toQuantity);
      }
    },
  );

  it("⚠️ e a `Subscription` fica com o valor de quem commitou por ÚLTIMO, não com o mais novo", async () => {
    await doisWorkersEntrelacados();
    // O evento mais NOVO (evt_B, 4 assentos) commitou primeiro; o mais velho
    // (evt_A, 3) sobrescreveu depois. O gate de acesso passa a decidir por 3.
    expect(assinaturaAtual().quantity).toBe(3);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * 3. ⚠️ ACHADO S10-C — EVENTO FORA DE ORDEM (o Stripe não garante ordem, e
 *    reentrega por até três dias)
 *
 * O snapshot de `customer.subscription.*` vem do PAYLOAD do evento — estado
 * congelado no instante em que ele nasceu, não uma leitura viva (só as rotas de
 * `invoice.*` e `checkout.session.completed` releem o Stripe). Um evento de
 * terça que chega na sexta é comparado contra o estado de SEXTA, e o fato
 * derivado descreve o caminho INVERSO, datado na terça.
 * ══════════════════════════════════════════════════════════════════════════ */

describe("3. ACHADO S10-C: o evento atrasado conta a história ao contrário", () => {
  /** Terça: 2 → 3 assentos. Sexta: 3 → 5. O de terça chega DEPOIS. */
  async function forDeOrdem() {
    semearAssinatura({ quantity: 2 });
    const terca = evento({
      id: "evt_terca",
      criadoEm: emT(0),
      subscription: snapshot({ quantity: 3 }),
    });
    const sexta = evento({
      id: "evt_sexta",
      criadoEm: emT(3 * 24 * 3600 * 1000),
      subscription: snapshot({ quantity: 5 }),
    });

    await entregar(sexta);
    await entregar(terca);
  }

  it("o evento atrasado é aceito e datado pelo FATO, não pelo processamento", async () => {
    await forDeOrdem();
    const atrasado = linhaDoTempo().find((e) => e.stripeEventId === "evt_terca")!;
    expect(atrasado.occurredAt).toEqual(emT(0));
  });

  it("⚠️ mas ele foi derivado contra o estado de SEXTA: a linha diz 5 → 3 na terça", async () => {
    await forDeOrdem();
    const atrasado = linhaDoTempo().find((e) => e.stripeEventId === "evt_terca")!;
    expect([atrasado.fromQuantity, atrasado.toQuantity]).toEqual([5, 3]);
  });

  it.fails("S10-C: a leitura cronológica da aba não inverte a realidade", async () => {
    await forDeOrdem();

    const cronologica = linhaDoTempo()
      .filter((e) => e.kind === "ASSENTOS_ALTERADOS")
      .sort((x, y) => x.occurredAt.getTime() - y.occurredAt.getTime());

    // A clínica saiu de 2 e chegou a 5. Nenhuma linha pode afirmar que ela
    // esteve em 5 ANTES de estar em 3.
    expect(cronologica[0]!.fromQuantity).toBe(2);
  });

  it("⚠️ a `Subscription` também retrocede — o payload velho sobrescreve o novo", async () => {
    await forDeOrdem();
    expect(assinaturaAtual().quantity).toBe(3);
  });

  it("o mesmo vale para o STATUS: cancelamento antigo reabre o que já tinha mudado", async () => {
    semearAssinatura({ status: "ACTIVE" });
    await entregar(
      evento({ id: "evt_novo", criadoEm: emT(1000), subscription: snapshot({ status: "PAST_DUE" }) }),
    );
    await entregar(
      evento({ id: "evt_velho", criadoEm: emT(0), subscription: snapshot({ status: "ACTIVE" }) }),
    );

    expect(assinaturaAtual().status).toBe("ACTIVE");
    const status = linhaDoTempo().filter((e) => e.kind === "STATUS_ALTERADO");
    expect(status.map((e) => [e.fromStatus, e.toStatus])).toEqual([
      ["ACTIVE", "PAST_DUE"],
      ["PAST_DUE", "ACTIVE"],
    ]);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * 4. EVENTO PARCIAL — o Stripe manda o que quer
 * ══════════════════════════════════════════════════════════════════════════ */

describe("4. Evento parcial: campo ausente não vira mudança", () => {
  it("`quantity` nula não grava perda de assento NEM zera a coluna", async () => {
    semearAssinatura({ quantity: 4 });

    await entregar(evento({ subscription: snapshot({ quantity: null }) }));

    expect(linhaDoTempo().filter((e) => e.kind === "ASSENTOS_ALTERADOS")).toHaveLength(0);
    expect(assinaturaAtual().quantity).toBe(4);
  });

  it("`plan` nulo não apaga o plano nem inventa troca", async () => {
    semearAssinatura({ plan: "CLINICA" });

    await entregar(evento({ subscription: snapshot({ plan: null, billingInterval: null }) }));

    expect(linhaDoTempo().filter((e) => e.kind === "PLANO_ALTERADO")).toHaveLength(0);
    expect(assinaturaAtual().plan).toBe("CLINICA");
  });

  it("evento que não muda NADA não deixa linha nenhuma na aba", async () => {
    semearAssinatura();

    await entregar(evento({ subscription: snapshot({ currentPeriodEnd: emT(0) }) }));

    expect(linhaDoTempo()).toHaveLength(0);
    // …mas a trilha da CLÍNICA registra o recebimento, como sempre registrou.
    expect(h.db.auditoria).toHaveLength(1);
  });

  it("`currentPeriodEnd` nula (assinatura incompleta) não vira renovação", async () => {
    semearAssinatura({ currentPeriodEnd: null });

    await entregar(evento({ subscription: snapshot({ currentPeriodEnd: null }) }));

    expect(linhaDoTempo().filter((e) => e.kind === "RENOVACAO")).toHaveLength(0);
  });

  it("primeira assinatura da clínica vira UM fato, não quatro", async () => {
    await entregar(evento({ type: "checkout.session.completed" }));

    expect(linhaDoTempo().map((e) => e.kind)).toEqual(["ASSINATURA_CRIADA"]);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * 5. ⚠️ ACHADO S10-D — A MEMÓRIA DERRUBA A FONTE DA VERDADE
 *
 * `subscriptionEvent.createMany` está DENTRO da transação do `upsert`. Isso dá
 * idempotência de graça (o comentário do código explica, e está certo), mas
 * inverte a gravidade: a tabela NOVA — que só existe para responder "o que
 * aconteceu com esta clínica" — passa a poder derrubar a sincronização da
 * assinatura, que é o que o gate de acesso lê.
 * ══════════════════════════════════════════════════════════════════════════ */

describe("5. ACHADO S10-D: a memória falhando leva a assinatura junto", () => {
  it("`createMany` explodindo devolve 500 e o Stripe vai reentregar", async () => {
    semearAssinatura({ quantity: 2 });
    h.falhaCreateMany = new Error("permission denied for table SubscriptionEvent");

    const res = await entregar(evento());
    expect(res.status).toBe(500);
    expect(h.sentry.at(-1)!.msg).toContain("falha ao persistir");
  });

  it("⚠️ e o `upsert` da assinatura é revertido junto — o estado NÃO acompanha o Stripe", async () => {
    semearAssinatura({ quantity: 2 });
    h.falhaCreateMany = new Error("permission denied for table SubscriptionEvent");

    await entregar(evento({ subscription: snapshot({ quantity: 9 }) }));

    expect(assinaturaAtual().quantity).toBe(2);
    expect(h.db.stripeEvents).toHaveLength(0); // reentrega vai tentar de novo
  });

  it("o evento SEM diff passa incólume pela mesma sabotagem — o `createMany` nem é chamado", async () => {
    semearAssinatura();
    h.falhaCreateMany = new Error("permission denied for table SubscriptionEvent");

    const res = await entregar(evento({ subscription: snapshot({ currentPeriodEnd: emT(0) }) }));

    // A prova de que a condição `eventos.length > 0` protege o caminho comum:
    // clínica sem mudança nenhuma continua sincronizando mesmo com a tabela
    // nova quebrada. O estrago fica restrito a quem MEXEU no plano.
    expect(res.status).toBe(200);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * 6. BORDA: o que NÃO deve virar linha do tempo
 * ══════════════════════════════════════════════════════════════════════════ */

describe("6. Eventos que não carregam assinatura", () => {
  it("evento sem tenant é ignorado com 200, sem gravar memória", async () => {
    const res = await entregar(evento({ tenantId: null }));
    expect(await res.json()).toEqual({ ok: true, ignored: true });
    expect(linhaDoTempo()).toHaveLength(0);
  });

  it("checkout expirado limpa a INCOMPLETE e não escreve na linha do tempo", async () => {
    const res = await entregar(
      evento({ id: "evt_exp", type: "checkout.session.expired", subscription: null }),
    );
    expect(res.status).toBe(200);
    expect(linhaDoTempo()).toHaveLength(0);
  });

  it("assinatura sem tenant NEM snapshot não deixa `StripeEvent` — reentrega repete o nada", async () => {
    await entregar(evento({ tenantId: null, subscription: null }));
    expect(h.db.stripeEvents).toHaveLength(0);
  });
});
