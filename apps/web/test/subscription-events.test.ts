import { describe, expect, it } from "vitest";
import type { BillingSubscriptionSnapshot } from "@repo/contracts";
import {
  derivarEventosDaAssinatura,
  type EstadoAnterior,
} from "@/lib/subscription-events";

/**
 * A derivação dos eventos de assinatura (Sprint 10).
 *
 * A função é pura de propósito, e é isto que ela compra: as combinações que
 * quebram são justamente as que quase nunca acontecem em produção — evento
 * parcial sem `quantity`, período que anda junto de uma troca de plano,
 * reentrega sem mudança nenhuma. Nenhuma delas é reproduzível à mão no painel.
 */

const EVENTO = {
  id: "evt_1",
  type: "customer.subscription.updated",
  criadoEm: new Date("2026-08-11T14:30:00.000Z"),
};

function anterior(over: Partial<EstadoAnterior> = {}): EstadoAnterior {
  return {
    status: "ACTIVE",
    plan: "CLINICA",
    billingInterval: "month",
    quantity: 3,
    cancelAtPeriodEnd: false,
    currentPeriodEnd: new Date("2026-09-01T00:00:00.000Z"),
    ...over,
  };
}

function snapshot(over: Partial<BillingSubscriptionSnapshot> = {}): BillingSubscriptionSnapshot {
  return {
    stripeCustomerId: "cus_1",
    stripeSubId: "sub_1",
    status: "ACTIVE",
    priceId: "price_1",
    quantity: 3,
    currentPeriodEnd: new Date("2026-09-01T00:00:00.000Z"),
    plan: "CLINICA",
    billingInterval: "month",
    extraSeatItemId: null,
    cancelAtPeriodEnd: false,
    ...over,
  };
}

const derivar = (a: EstadoAnterior | null, s: BillingSubscriptionSnapshot) =>
  derivarEventosDaAssinatura({ anterior: a, snapshot: s, evento: EVENTO });

const tipos = (a: EstadoAnterior | null, s: BillingSubscriptionSnapshot) =>
  derivar(a, s).map((e) => e.kind);

/* ═══════════════════════════════════════════════════════════════════════════
 * O DIFF É A CONDIÇÃO — não o recebimento
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("sem diferença, sem linha", () => {
  /**
   * O caso mais comum de todos, e o que decide se a aba é legível ou lixo: o
   * Stripe reentrega e dispara `customer.subscription.updated` por mudança de
   * metadata, de método de pagamento, de qualquer coisa. Se o recebimento
   * gerasse linha, a linha do tempo encheria de eventos que não respondem
   * pergunta nenhuma.
   */
  it("estado idêntico não produz evento nenhum", () => {
    expect(derivar(anterior(), snapshot())).toEqual([]);
  });

  it("mudança que não olhamos (priceId, item de assento extra) também não produz", () => {
    expect(
      tipos(anterior(), snapshot({ priceId: "price_novo", extraSeatItemId: "si_novo" })),
    ).toEqual([]);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * PRIMEIRA ASSINATURA
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("clínica que ainda não tinha assinatura", () => {
  it("produz UM evento, e não quatro", () => {
    // Sem estado anterior tudo "mudou". Emitir plano+assentos+status+período
    // descreveria a mesma coisa quatro vezes no mesmo instante e enterraria o
    // fato que importa.
    expect(tipos(null, snapshot())).toEqual(["ASSINATURA_CRIADA"]);
  });

  it("o evento carrega para ONDE a assinatura nasceu, sem inventar um `from`", () => {
    const [e] = derivar(null, snapshot({ quantity: 5, plan: "PRO" }));

    expect(e).toMatchObject({
      toQuantity: 5,
      toPlan: "PRO",
      toStatus: "ACTIVE",
      fromQuantity: null,
      fromPlan: null,
      fromStatus: null,
    });
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * ASSENTOS — o pedido literal do dono
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("assentos", () => {
  it("comprou um assento: registra de quantos para quantos", () => {
    const [e] = derivar(anterior({ quantity: 3 }), snapshot({ quantity: 4 }));

    expect(e).toMatchObject({
      kind: "ASSENTOS_ALTERADOS",
      fromQuantity: 3,
      toQuantity: 4,
    });
  });

  it("devolveu assento também é evento — a linha do tempo não escolhe lado", () => {
    expect(tipos(anterior({ quantity: 4 }), snapshot({ quantity: 2 }))).toEqual([
      "ASSENTOS_ALTERADOS",
    ]);
  });

  /**
   * ⚠️ O caso que produziria evento FALSO todo dia.
   *
   * `quantity` nulo no snapshot significa "o Stripe não mandou este campo neste
   * evento", nunca "virou zero". Tratar nulo como mudança inventaria uma perda
   * de assentos a cada evento parcial — e o `upsert` do webhook já tem esse
   * mesmo cuidado com `plan`, pelo mesmo motivo.
   */
  it("`quantity` ausente no evento NÃO vira perda de assento", () => {
    expect(tipos(anterior({ quantity: 3 }), snapshot({ quantity: null }))).toEqual([]);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * PLANO
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("plano", () => {
  it("upgrade de plano registra de onde para onde", () => {
    const [e] = derivar(anterior({ plan: "SOLO" }), snapshot({ plan: "PRO" }));

    expect(e).toMatchObject({ kind: "PLANO_ALTERADO", fromPlan: "SOLO", toPlan: "PRO" });
  });

  /**
   * Mensal → anual é mudança de plano para quem PAGA, mesmo com o nome do plano
   * igual. Olhar só o nome faria a troca mais cara do catálogo passar invisível.
   */
  it("mensal → anual conta como troca, mesmo com o plano igual", () => {
    expect(
      tipos(
        anterior({ plan: "CLINICA", billingInterval: "month" }),
        snapshot({ plan: "CLINICA", billingInterval: "year" }),
      ),
    ).toEqual(["PLANO_ALTERADO"]);
  });

  it("`plan` ausente no evento não apaga o plano da linha do tempo", () => {
    expect(tipos(anterior({ plan: "CLINICA" }), snapshot({ plan: null }))).toEqual([]);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * CANCELAR E VOLTAR ATRÁS
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("cancelamento", () => {
  /**
   * `cancelAtPeriodEnd` é a clínica dizendo "não renove", e a assinatura segue
   * ATIVA até o fim do ciclo. É a janela em que dá para ligar e perguntar o que
   * houve — por isso ela precisa aparecer no dia da decisão, e não só semanas
   * depois quando o status finalmente vira CANCELED.
   */
  it("agendar o cancelamento é evento no dia da DECISÃO", () => {
    expect(tipos(anterior(), snapshot({ cancelAtPeriodEnd: true }))).toEqual([
      "CANCELAMENTO_AGENDADO",
    ]);
  });

  it("voltar atrás antes do fim do ciclo também é evento", () => {
    expect(
      tipos(anterior({ cancelAtPeriodEnd: true }), snapshot({ cancelAtPeriodEnd: false })),
    ).toEqual(["CANCELAMENTO_DESFEITO"]);
  });

  it("o cancelamento EFETIVO chega pelo status", () => {
    const [e] = derivar(anterior(), snapshot({ status: "CANCELED" }));

    expect(e).toMatchObject({ kind: "STATUS_ALTERADO", fromStatus: "ACTIVE", toStatus: "CANCELED" });
  });

  it("falha de pagamento também — é o mesmo eixo", () => {
    expect(tipos(anterior(), snapshot({ status: "PAST_DUE" }))).toEqual(["STATUS_ALTERADO"]);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * RENOVAÇÃO — a regra que impede a linha dupla
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("renovação", () => {
  const proximoCiclo = new Date("2026-10-01T00:00:00.000Z");

  it("o ciclo virou e nada mais mudou: renovou", () => {
    expect(tipos(anterior(), snapshot({ currentPeriodEnd: proximoCiclo }))).toEqual(["RENOVACAO"]);
  });

  /**
   * ⚠️ A CONDIÇÃO DE EXCLUSIVIDADE, e o motivo dela existir.
   *
   * O período TAMBÉM anda numa troca de plano e num upgrade de assentos. Sem a
   * regra "e mais nada mudou", cada uma dessas viraria duas linhas no mesmo
   * instante: a mudança real e uma renovação que ninguém pediu.
   */
  it("troca de plano que move o ciclo NÃO vira renovação também", () => {
    expect(
      tipos(anterior({ plan: "SOLO" }), snapshot({ plan: "PRO", currentPeriodEnd: proximoCiclo })),
    ).toEqual(["PLANO_ALTERADO"]);
  });

  it("compra de assento que move o ciclo também não duplica", () => {
    expect(
      tipos(anterior({ quantity: 2 }), snapshot({ quantity: 3, currentPeriodEnd: proximoCiclo })),
    ).toEqual(["ASSENTOS_ALTERADOS"]);
  });

  it("ciclo que ANDA PARA TRÁS não é renovação", () => {
    // Não deveria acontecer; se acontecer, é dado estranho — e inventar uma
    // renovação para trás na linha do tempo seria pior que não registrar.
    expect(
      tipos(anterior(), snapshot({ currentPeriodEnd: new Date("2026-08-01T00:00:00.000Z") })),
    ).toEqual([]);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * VÁRIAS COISAS DE UMA VEZ, E O CARIMBO
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("um evento do Stripe pode carregar mais de um fato", () => {
  it("upgrade com assento novo produz as DUAS linhas", () => {
    expect(
      tipos(
        anterior({ plan: "SOLO", quantity: 1 }),
        snapshot({ plan: "CLINICA", quantity: 3 }),
      ),
    ).toEqual(["ASSENTOS_ALTERADOS", "PLANO_ALTERADO"]);
  });

  it("cada linha carrega o id e o tipo do evento que a originou", () => {
    for (const e of derivar(anterior({ plan: "SOLO", quantity: 1 }), snapshot({ quantity: 3 }))) {
      expect(e.stripeEventId).toBe("evt_1");
      expect(e.stripeEventType).toBe("customer.subscription.updated");
    }
  });

  /**
   * ⚠️ A data é a do FATO no Stripe, nunca a do processamento.
   *
   * O Stripe reentrega por até três dias. Datar pelo `new Date()` do handler
   * poria um fato de terça no lugar de sexta — errado na data e, pior, fora de
   * ordem em relação ao que veio depois. Numa linha do tempo, ordem errada é
   * pior que dado ausente: ela conta uma história que não aconteceu.
   */
  it("a data vem do evento do Stripe, não da hora em que processamos", () => {
    const [e] = derivar(anterior({ quantity: 1 }), snapshot({ quantity: 2 }));

    expect(e!.occurredAt.toISOString()).toBe("2026-08-11T14:30:00.000Z");
  });
});
