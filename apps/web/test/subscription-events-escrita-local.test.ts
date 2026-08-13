import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { derivarEventosDaAssinatura, type EstadoAnterior } from "@/lib/subscription-events";

/**
 * 🔴 REPRODUÇÃO — A COMPRA DE ASSENTO NÃO CHEGA À LINHA DO TEMPO.
 * Sprint 10, feature 10.1. Escrito pelo gate `testar-sistema:features`
 * (13/08/2026).
 *
 * ⚠️ ESTE ARQUIVO NASCE VERMELHO, DE PROPÓSITO. Ele prova que o defeito
 * reproduz; quando o coder consertar, ele fica verde e vira a trava permanente.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O PEDIDO LITERAL DO DONO, E O CAMINHO QUE O DESFAZ
 *
 * O sprint 10 nasceu de uma frase: *"…ou se ela comprou um novo assento"*. O
 * `SubscriptionEvent` existe porque `Subscription.quantity` é sobrescrito pelo
 * webhook e o número anterior deixava de existir — a `restricao_de_modelo` do
 * sprint diz isso com todas as letras.
 *
 * A derivação está certa e é bem coberta: sem diferença, sem linha. O problema
 * é QUEM CHEGA PRIMEIRO ao `Subscription.quantity`.
 *
 * Comprar assento no produto é convidar/promover um médico. O caminho é
 * `syncSeatQuantity` (`lib/billing.ts`), e ele faz, nesta ordem:
 *
 *   1. `buildPayment().syncQuantity(...)` → `subscriptions.update` no Stripe.
 *      O Stripe aceita e ENFILEIRA o `customer.subscription.updated`.
 *   2. `tx.subscription.update({ data: { quantity } })` — a nossa cópia, JÁ
 *      com o número novo. Isto commita em milissegundos.
 *   3. segundos depois, o webhook chega. `existing.quantity` já é o novo.
 *
 * No passo 3 o diff é VAZIO, e nenhum `SubscriptionEvent` nasce. A aba fica
 * sem a linha "Comprou 1 assento — de 2 para 3", que é o evento que o sprint
 * foi pedido para registrar.
 *
 * O mesmo vale para a escrita otimista do plano em `lib/actions/plan-change.ts`
 * (B69) — ali o estrago é menor, porque a fonte `PlanChangeIntent` da própria
 * aba ainda mostra o PEDIDO da clínica. Assento não tem fonte de reserva
 * nenhuma: se o diff não pegar, não existe outro lugar de onde tirar o número
 * anterior. Era exatamente o buraco que o model novo veio tapar.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ISTO NÃO APARECEU NOS 21 TESTES DA DERIVAÇÃO
 *
 * Todos eles chamam a função pura com um `anterior` que ainda é o estado
 * ANTIGO — que é o que aconteceria se o webhook fosse o único a escrever.
 * A pergunta que ninguém fez é qual estado o webhook encontra DEPOIS de o
 * próprio app já ter gravado. É a diferença entre testar a função e testar o
 * caminho.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O CONSERTO NÃO É DESTE GATE (o qa-tester não mexe em código de produção).
 * As formas conhecidas: `syncSeatQuantity` gravar o `SubscriptionEvent` na
 * mesma transação em que muda a `quantity` (ele SABE o `from` e o `to` — já os
 * põe no `auditLog` como `subscription.quantity_synced`), ou parar de escrever
 * a cópia local e deixar o webhook ser o único dono do campo.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ CONSERTADO — E ESTE ARQUIVO PASSOU A PROVAR O CONSERTO.
 *
 * O caminho escolhido foi o PRIMEIRO: o evento nasce onde a mudança é
 * conhecida. `syncSeatQuantity` e a escrita otimista do plano gravam o
 * `SubscriptionEvent` na MESMA transação em que mudam a cópia local.
 *
 * Os dois caminhos não se duplicam, pela mesma propriedade que causou o bug:
 * depois que a cópia local muda, o diff do webhook não vê diferença nenhuma. Se
 * a escrita local falhar, o webhook vê o diff e registra. Exatamente um dos
 * dois grava, sempre.
 *
 * Os testes abaixo continuam medindo o DIFF (é o que este arquivo importa), e
 * agora afirmam o que ele deve fazer: NÃO gravar quando o app já gravou. A
 * prova de que o evento nasce na origem está nos testes de `syncSeatQuantity` e
 * de `plan-change`, que é onde a escrita mora.
 */

const raiz = [process.cwd(), `${process.cwd()}/apps/web`]
  .map((base) => base.replace(/\\/g, "/").replace(/\/$/, ""))
  .find((base) => existsSync(`${base}/lib/subscription-events.ts`))!;

const ler = (rel: string) => readFileSync(`${raiz}/${rel}`, "utf8");

const EVENTO = { id: "evt_1", type: "customer.subscription.updated", criadoEm: new Date("2026-08-13T12:00:00Z") };

/** O estado da assinatura de uma clínica com 2 assentos, plano ESSENCIAL. */
const doisAssentos: EstadoAnterior = {
  status: "ACTIVE",
  plan: "CLINICA",
  billingInterval: "month",
  quantity: 2,
  cancelAtPeriodEnd: false,
  currentPeriodEnd: new Date("2026-09-01T00:00:00Z"),
};

/** O snapshot que o Stripe manda depois da compra do terceiro assento. */
const snapshotComTres = {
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
} as never;

describe("compra de assento — a corrida entre a escrita local e o webhook", () => {
  /* ── As premissas, fixadas antes da acusação ────────────────────────── */

  it("`syncSeatQuantity` escreve a `quantity` na NOSSA cópia (a premissa)", () => {
    const fonte = ler("lib/billing.ts");
    expect(fonte).toContain("syncSeatQuantity");
    // Virou `updateMany` com o valor ANTIGO no `where` — compare-and-swap, para
    // duas mudanças em voo não produzirem um evento com um `de` que já mudou.
    expect(fonte).toMatch(/tx\.subscription\.updateMany\(\s*\{\s*where:[^)]*quantity/s);
  });

  it("e ela escreve DEPOIS de mandar o Stripe mudar — o webhook já está a caminho", () => {
    const fonte = ler("lib/billing.ts");
    const doStripe = fonte.indexOf("syncQuantity({");
    const doBanco = fonte.indexOf("tx.subscription.updateMany");
    expect(doStripe).toBeGreaterThan(-1);
    expect(doBanco).toBeGreaterThan(doStripe);
  });

  /*
   * ⚠️ ESTE TESTE MUDOU DE LADO, e a inversão É o conserto.
   *
   * Ele afirmava que o webhook era o ÚNICO a gravar evento de assinatura — e
   * era exatamente essa exclusividade que fazia a compra de assento sumir: o
   * app escreve a cópia local antes, e quando o webhook chega o diff está
   * vazio.
   *
   * Agora os TRÊS lugares que mudam a cópia local gravam o evento junto, na
   * mesma transação. O webhook continua derivando — como rede do que só o
   * Stripe sabe (falha de pagamento, cancelamento pelo dashboard, renovação).
   */
  it("os três lugares que mudam a cópia local gravam o evento junto", () => {
    const rota = ler("app/api/webhooks/stripe/route.ts");
    expect(rota).toContain("derivarEventosDaAssinatura");

    // A origem grava o que ela sabe…
    expect(ler("lib/billing.ts")).toContain("subscriptionEvent");
    expect(ler("lib/actions/plan-change.ts")).toContain("subscriptionEvent");

    // …e as duas escritas ficam DENTRO da transação da mudança que descrevem:
    // evento sem a mudança correspondente seria pior que ausência.
    const billing = ler("lib/billing.ts");
    const daTransacao = billing.indexOf("withTenant(tenantId, async (tx)");
    const doEvento = billing.indexOf("tx.subscriptionEvent.create");
    expect(daTransacao).toBeGreaterThan(-1);
    expect(doEvento).toBeGreaterThan(daTransacao);
  });

  /* ── O controle: quando o webhook chega primeiro, funciona ──────────── */

  it("CONTROLE — se o webhook encontrasse o estado antigo, o evento nasceria", () => {
    const eventos = derivarEventosDaAssinatura({
      anterior: doisAssentos,
      snapshot: snapshotComTres,
      evento: EVENTO,
    });
    expect(eventos.map((e) => e.kind)).toContain("ASSENTOS_ALTERADOS");
  });

  /* ── O CONSERTO: quem grava é a ORIGEM, e o diff não duplica ────────── */

  it("o webhook chega DEPOIS da escrita local e NÃO duplica o evento", () => {
    // O que `syncSeatQuantity` deixou no banco antes de o webhook chegar: a
    // mesma linha, já com 3 — E o `SubscriptionEvent` já gravado por ele.
    const jaGravadoPeloApp: EstadoAnterior = { ...doisAssentos, quantity: 3 };

    const eventos = derivarEventosDaAssinatura({
      anterior: jaGravadoPeloApp,
      snapshot: snapshotComTres,
      evento: EVENTO,
    });

    expect(
      eventos.map((e) => e.kind),
      "o diff do webhook não pode gravar de novo o que a origem já gravou — " +
        "a ausência aqui é o que impede a linha dobrada na aba",
    ).not.toContain("ASSENTOS_ALTERADOS");
  });

  /**
   * ⚠️ E O CONTRÁRIO TAMBÉM PRECISA VALER: quando a escrita local NÃO acontece
   * (assento mexido direto no dashboard do Stripe, ou `syncSeatQuantity` que
   * falhou), o webhook é o único que sabe — e aí ele TEM que gravar.
   *
   * É esse par que faz "exatamente um dos dois grava, sempre".
   */
  it("mas quando a origem NÃO gravou, o webhook é quem registra", () => {
    const eventos = derivarEventosDaAssinatura({
      anterior: doisAssentos,
      snapshot: snapshotComTres,
      evento: EVENTO,
    });

    expect(eventos.map((e) => e.kind)).toContain("ASSENTOS_ALTERADOS");
    expect(eventos[0]).toMatchObject({ fromQuantity: 2, toQuantity: 3 });
  });

  /**
   * A mesma dupla pelo plano. A aba mostra o PEDIDO da clínica pela fonte
   * `PlanChangeIntent` e o EFEITO confirmado pelo `SubscriptionEvent` — são
   * fatos diferentes, e é a segunda que vale numa divergência com o Stripe.
   */
  it("a escrita otimista do plano também não duplica — a origem já gravou", () => {
    const jaGravadoPeloApp: EstadoAnterior = { ...doisAssentos, plan: "PRO" };
    const snapshotProfissional = { ...(snapshotComTres as object), quantity: 2, plan: "PRO" } as never;

    const eventos = derivarEventosDaAssinatura({
      anterior: jaGravadoPeloApp,
      snapshot: snapshotProfissional,
      evento: EVENTO,
    });

    expect(
      eventos.map((e) => e.kind),
      "`confirmPlanChange` grava `plan` E o evento na mesma transação, então o " +
        "diff do webhook não deve registrar a mesma troca uma segunda vez",
    ).not.toContain("PLANO_ALTERADO");
  });
});
