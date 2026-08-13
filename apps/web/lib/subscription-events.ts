import type { BillingSubscriptionSnapshot, PlanId } from "@repo/contracts";

/**
 * O que a assinatura FEZ, derivado da diferença entre o que estava no banco e o
 * snapshot que o Stripe mandou (Sprint 10).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE DIFF, E NÃO "RECEBI UM EVENTO"
 *
 * O Stripe reentrega, e a maioria dos eventos não muda nada que interesse a um
 * humano — `customer.subscription.updated` dispara por mudança de metadata, de
 * método de pagamento, de qualquer coisa. Gravar o recebimento encheria a linha
 * do tempo de linhas que não respondem pergunta nenhuma, e uma linha do tempo
 * que ninguém lê é pior que nenhuma.
 *
 * Então quem grava é a COMPARAÇÃO. Sem diferença, sem linha.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * FUNÇÃO PURA, DE PROPÓSITO
 *
 * Ela não toca banco, não chama Stripe e não sabe o que é uma transação. Recebe
 * dois estados e devolve fatos. É o que torna possível testar as combinações que
 * importam — inclusive as que quase nunca acontecem em produção e são
 * exatamente as que quebram — sem subir nada.
 *
 * Quem grava é o webhook, dentro da transação que já existe: os `create` entram
 * junto do `StripeEvent`, cujo id é PK, então a idempotência é herdada de graça.
 * Reentrega do mesmo evento bate no unique e reverte a transação inteira.
 */

export type SubscriptionEventKind =
  | "ASSINATURA_CRIADA"
  | "ASSENTOS_ALTERADOS"
  | "PLANO_ALTERADO"
  | "STATUS_ALTERADO"
  | "CANCELAMENTO_AGENDADO"
  | "CANCELAMENTO_DESFEITO"
  | "RENOVACAO";

/**
 * O estado que já estava gravado. `null` = a clínica não tinha assinatura.
 *
 * `plan` é `PlanId` (do contrato), e não `string`: é o MESMO vocabulário do enum
 * `Plan` do Prisma, e tipar como texto livre aqui obrigaria um cast na hora de
 * gravar — que é onde um plano inventado passaria despercebido.
 */
export interface EstadoAnterior {
  status: string;
  plan: PlanId | null;
  billingInterval: string | null;
  quantity: number;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: Date | null;
}

/** Uma linha pronta para o `create` — sem `tenantId`, que quem grava conhece. */
export interface EventoDerivado {
  kind: SubscriptionEventKind;
  fromQuantity: number | null;
  toQuantity: number | null;
  fromPlan: PlanId | null;
  toPlan: PlanId | null;
  fromStatus: string | null;
  toStatus: string | null;
  stripeEventId: string;
  stripeEventType: string;
  occurredAt: Date;
}

function linha(
  kind: SubscriptionEventKind,
  evento: { id: string; type: string; criadoEm: Date },
  campos: Partial<Omit<EventoDerivado, "kind" | "stripeEventId" | "stripeEventType" | "occurredAt">> = {},
): EventoDerivado {
  return {
    kind,
    fromQuantity: null,
    toQuantity: null,
    fromPlan: null,
    toPlan: null,
    fromStatus: null,
    toStatus: null,
    ...campos,
    stripeEventId: evento.id,
    stripeEventType: evento.type,
    // ⚠️ O instante do FATO, que vem do `event.created` do Stripe — nunca
    // `new Date()`. O Stripe reentrega por até três dias, e datar pelo
    // processamento poria um fato de terça no lugar de sexta na linha do tempo.
    occurredAt: evento.criadoEm,
  };
}

export function derivarEventosDaAssinatura(input: {
  anterior: EstadoAnterior | null;
  snapshot: BillingSubscriptionSnapshot;
  evento: { id: string; type: string; criadoEm: Date };
}): EventoDerivado[] {
  const { anterior, snapshot, evento } = input;

  /*
   * PRIMEIRA ASSINATURA — um fato só, e nenhum diff.
   *
   * Sem estado anterior, TUDO "mudou": plano, assentos, status, período. Emitir
   * quatro linhas para o mesmo instante descreveria a mesma coisa quatro vezes e
   * enterraria o fato que importa ("esta clínica assinou") no meio do ruído.
   */
  if (!anterior) {
    return [
      linha("ASSINATURA_CRIADA", evento, {
        toQuantity: snapshot.quantity ?? null,
        toPlan: snapshot.plan ?? null,
        toStatus: snapshot.status,
      }),
    ];
  }

  const eventos: EventoDerivado[] = [];

  /*
   * ASSENTOS — o pedido literal do dono ("se ela comprou um novo assento").
   *
   * `quantity` nulo no snapshot significa "o Stripe não mandou este campo neste
   * evento", e NÃO "virou zero". Tratar nulo como mudança produziria um evento
   * falso de perda de assentos toda vez que chegasse um evento parcial — o mesmo
   * cuidado que o `upsert` do webhook já tem com `plan`.
   */
  if (snapshot.quantity != null && snapshot.quantity !== anterior.quantity) {
    eventos.push(
      linha("ASSENTOS_ALTERADOS", evento, {
        fromQuantity: anterior.quantity,
        toQuantity: snapshot.quantity,
      }),
    );
  }

  // PLANO — inclui troca de periodicidade (mensal ↔ anual), que é mudança de
  // plano para quem paga mesmo quando o nome do plano não muda.
  const trocouPlano =
    snapshot.plan != null &&
    (snapshot.plan !== anterior.plan || snapshot.billingInterval !== anterior.billingInterval);
  if (trocouPlano) {
    eventos.push(
      linha("PLANO_ALTERADO", evento, {
        fromPlan: anterior.plan,
        toPlan: snapshot.plan ?? null,
      }),
    );
  }

  // STATUS — ativa → inadimplente → cancelada. É por aqui que "cancelar" de
  // verdade aparece, e também a falha de pagamento.
  if (snapshot.status !== anterior.status) {
    eventos.push(
      linha("STATUS_ALTERADO", evento, {
        fromStatus: anterior.status,
        toStatus: snapshot.status,
      }),
    );
  }

  /*
   * CANCELAMENTO AGENDADO / DESFEITO.
   *
   * Separado do status de propósito: `cancelAtPeriodEnd` é a clínica dizendo
   * "não renove", e a assinatura segue ATIVA até o fim do ciclo. Quem lê a linha
   * do tempo precisa ver a decisão no dia em que ela foi tomada, não só o
   * cancelamento efetivo semanas depois — é a janela em que dá para ligar para o
   * cliente e perguntar o que houve.
   */
  if (snapshot.cancelAtPeriodEnd !== anterior.cancelAtPeriodEnd) {
    eventos.push(
      linha(snapshot.cancelAtPeriodEnd ? "CANCELAMENTO_AGENDADO" : "CANCELAMENTO_DESFEITO", evento),
    );
  }

  /*
   * RENOVAÇÃO — e a regra é "o período andou e MAIS NADA mudou".
   *
   * O período também anda numa troca de plano e num upgrade de assentos. Sem a
   * condição de exclusividade, cada uma dessas viraria duas linhas no mesmo
   * instante: a mudança real e uma "renovação" que ninguém pediu. O que a
   * renovação tem de próprio é justamente ser o evento em que nada além do ciclo
   * mudou.
   */
  const periodoAndou =
    snapshot.currentPeriodEnd != null &&
    anterior.currentPeriodEnd != null &&
    snapshot.currentPeriodEnd.getTime() > anterior.currentPeriodEnd.getTime();
  if (periodoAndou && eventos.length === 0) {
    eventos.push(linha("RENOVACAO", evento, { toStatus: snapshot.status }));
  }

  return eventos;
}
