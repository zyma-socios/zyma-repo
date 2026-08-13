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
 */

const raiz = [process.cwd(), `${process.cwd()}/apps/web`]
  .map((base) => base.replace(/\\/g, "/").replace(/\/$/, ""))
  .find((base) => existsSync(`${base}/lib/subscription-events.ts`))!;

const ler = (rel: string) => readFileSync(`${raiz}/${rel}`, "utf8");

const EVENTO = { id: "evt_1", type: "customer.subscription.updated", criadoEm: new Date("2026-08-13T12:00:00Z") };

/** O estado da assinatura de uma clínica com 2 assentos, plano ESSENCIAL. */
const doisAssentos: EstadoAnterior = {
  status: "ACTIVE",
  plan: "ESSENCIAL",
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
  plan: "ESSENCIAL",
  billingInterval: "month",
  extraSeatItemId: null,
  cancelAtPeriodEnd: false,
} as never;

describe("compra de assento — a corrida entre a escrita local e o webhook", () => {
  /* ── As premissas, fixadas antes da acusação ────────────────────────── */

  it("`syncSeatQuantity` escreve a `quantity` na NOSSA cópia (a premissa)", () => {
    const fonte = ler("lib/billing.ts");
    expect(fonte).toContain("syncSeatQuantity");
    expect(fonte).toMatch(/tx\.subscription\.update\(\s*\{\s*where:\s*\{\s*tenantId\s*\}[^)]*quantity/s);
  });

  it("e ela escreve DEPOIS de mandar o Stripe mudar — o webhook já está a caminho", () => {
    const fonte = ler("lib/billing.ts");
    const doStripe = fonte.indexOf("syncQuantity({");
    const doBanco = fonte.indexOf("tx.subscription.update");
    expect(doStripe).toBeGreaterThan(-1);
    expect(doBanco).toBeGreaterThan(doStripe);
  });

  it("o webhook é o ÚNICO lugar que deriva evento de assinatura", () => {
    const rota = ler("app/api/webhooks/stripe/route.ts");
    expect(rota).toContain("derivarEventosDaAssinatura");
    // Nenhum outro caminho grava a tabela — então o que o diff não pegar, some.
    expect(ler("lib/billing.ts")).not.toContain("subscriptionEvent");
    expect(ler("lib/actions/plan-change.ts")).not.toContain("subscriptionEvent");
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

  /* ── 🔴 O DEFEITO ───────────────────────────────────────────────────── */

  it("o webhook chega DEPOIS da escrita local e o assento não vira evento", () => {
    // O que `syncSeatQuantity` deixou no banco antes de o webhook chegar:
    // a mesma linha, já com 3.
    const jaGravadoPeloApp: EstadoAnterior = { ...doisAssentos, quantity: 3 };

    const eventos = derivarEventosDaAssinatura({
      anterior: jaGravadoPeloApp,
      snapshot: snapshotComTres,
      evento: EVENTO,
    });

    expect(
      eventos.map((e) => e.kind),
      "a compra do 3º assento não produziu `ASSENTOS_ALTERADOS`: `syncSeatQuantity` " +
        "já havia gravado `quantity: 3` na nossa cópia, então o diff do webhook viu " +
        "dois estados iguais. O número anterior (2) não existe mais em lugar nenhum, " +
        "que é exatamente o buraco que o `SubscriptionEvent` foi criado para tapar.",
    ).toContain("ASSENTOS_ALTERADOS");
  });

  /**
   * A mesma classe pelo plano. Menos grave — a aba ainda mostra o PEDIDO da
   * clínica pela fonte `PlanChangeIntent` — mas a linha do que o Stripe
   * CONFIRMOU some do mesmo jeito, e é ela que vale numa divergência.
   */
  it("a escrita otimista do plano (B69) apaga o `PLANO_ALTERADO` confirmado", () => {
    const jaGravadoPeloApp: EstadoAnterior = { ...doisAssentos, plan: "PROFISSIONAL" };
    const snapshotProfissional = { ...(snapshotComTres as object), quantity: 2, plan: "PROFISSIONAL" } as never;

    const eventos = derivarEventosDaAssinatura({
      anterior: jaGravadoPeloApp,
      snapshot: snapshotProfissional,
      evento: EVENTO,
    });

    expect(
      eventos.map((e) => e.kind),
      "`confirmPlanChange` grava `plan` localmente antes do webhook (B69), então o " +
        "diff não enxerga a troca que o Stripe confirmou",
    ).toContain("PLANO_ALTERADO");
  });
});
