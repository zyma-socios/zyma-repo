import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ✅ TRAVA — O GATE DE ASSINATURA REDIRECIONA DE VERDADE (B351a).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * A MUTAÇÃO QUE PASSAVA VERDE NO REPOSITÓRIO INTEIRO
 *
 * O `evaluator` do sprint 15 aplicou, em `apps/web/lib/billing.ts:94`:
 *
 *     if (false && !isSubscriptionActive(...)) redirect("/ajustes/cobranca")
 *
 * O gate de cobrança MORRE, a string `"/ajustes/cobranca"` continua no arquivo
 * — e `pnpm --filter web test` deu **445/445 verde**. Ou seja: uma clínica com
 * assinatura vencida entraria no app pagando nada, e nenhum teste acenderia.
 *
 * ⚠️ O achado nunca foi sobre o playbook (que era o assunto do sprint): é sobre
 * o PRODUTO. Três comportamentos declarados não tinham quem os guardasse. O (b),
 * o descarte do áudio, ganhou trava em `scribe-worker-audio.test.ts`. Este é o
 * (a). O (c) está em `app-guard-cobertura.test.ts`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE A ASSERÇÃO É "REDIRECIONOU", E NÃO "A STRING ESTÁ LÁ"
 *
 * Porque a string estar lá foi exatamente o que sobreviveu à mutação. `redirect`
 * do Next LANÇA por construção — então o que se afirma aqui é o efeito: a
 * chamada não retorna, e o destino é o da cobrança.
 */

const h = vi.hoisted(() => ({
  status: "ACTIVE" as string | undefined,
  redirecionadoPara: [] as string[],
}));

vi.mock("server-only", () => ({}));

vi.mock("next/navigation", () => ({
  redirect: (destino: string) => {
    h.redirecionadoPara.push(destino);
    /* O `redirect` real do Next lança para interromper o render. Reproduzir isso
       importa: um dublê que só registrasse deixaria passar um gate que
       redireciona e SEGUE executando. */
    throw new Error(`NEXT_REDIRECT:${destino}`);
  },
}));

/*
 * ☠️ O DUBLÊ VAI POR BAIXO, NO BANCO — e a primeira versão deste arquivo errou
 * aqui, de um jeito que vale registrar.
 *
 * A tentativa foi `vi.spyOn(mod, "getSubscription")`. Não funciona: o
 * `enforceSubscriptionGate` chama `getSubscription` por ligação DIRETA dentro do
 * módulo, não pelo objeto de exports — trocar o export não troca a chamada. E
 * `getSubscription` ainda está embrulhado em `cache()` do React.
 *
 * Dublar `withTenant` resolve os dois de uma vez e tem uma vantagem que não é
 * acidental: o caminho REAL do gate (cache → withTenant → findUnique) continua
 * sendo exercido. O que se troca é só a resposta do banco.
 */
vi.mock("@repo/db", () => ({
  prisma: {},
  withTenant: async (
    _t: string,
    fn: (tx: {
      subscription: { findUnique: () => Promise<{ status: string } | null> };
    }) => Promise<unknown>,
  ) =>
    fn({
      subscription: {
        findUnique: async () => (h.status ? { status: h.status } : null),
      },
    }),
}));

vi.mock("@repo/core/adapters", () => ({ StripePaymentAdapter: class {} }));
vi.mock("@/lib/plan-pricing", () => ({ buildPlanPriceResolvers: () => ({}) }));
vi.mock("./subscription-events", () => ({ eventoDeAssentos: () => ({}) }));
vi.mock("@/lib/observability", () => ({
  captureIssue: () => {},
  log: { info: () => {}, warn: () => {}, error: () => {} },
}));

beforeEach(() => {
  h.status = "ACTIVE";
  h.redirecionadoPara = [];
  /* O gate só existe com Stripe configurado — sem a env ele é desligado de
     propósito (dev roda livre). Sem esta linha o teste mediria o caminho aberto
     e passaria com o defeito dentro. */
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_para_o_teste");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

/**
 * Importa o módulo JÁ com a env de pé.
 *
 * ⚠️ A ordem importa: `billingProviders.stripe` é lido no escopo do módulo, uma
 * vez. Importar antes do `stubEnv` congelaria `false` e o gate sairia pelo ramo
 * de dev — verde com o defeito dentro.
 */
async function carregarGate() {
  return import("@/lib/billing");
}

describe("enforceSubscriptionGate — B351a", () => {
  it("assinatura INATIVA redireciona para a cobrança", async () => {
    h.status = "CANCELED";
    const { enforceSubscriptionGate } = await carregarGate();

    await expect(enforceSubscriptionGate("t1")).rejects.toThrow(/NEXT_REDIRECT/);
    expect(h.redirecionadoPara).toEqual(["/ajustes/cobranca"]);
  });

  it("sem assinatura NENHUMA também redireciona", async () => {
    /*
     * `undefined` e `"CANCELED"` chegam por caminhos diferentes (clínica que
     * nunca assinou × clínica que deixou de pagar) e precisam do mesmo desfecho.
     *
     * ⚠️ E os status são MAIÚSCULOS (`ACTIVE_SUBSCRIPTION_STATUSES` em
     * `@repo/contracts`): a primeira versão deste arquivo usou `"active"` por
     * crença e o caso do caminho FELIZ reprovou — o teste pegou a fixture
     * escrita a partir do que eu achava, que é a armadilha que a B388 já pagou
     * nesta base. Conferido no contrato, não suposto.
     */
    h.status = undefined;
    const { enforceSubscriptionGate } = await carregarGate();

    await expect(enforceSubscriptionGate("t1")).rejects.toThrow(/NEXT_REDIRECT/);
    expect(h.redirecionadoPara).toEqual(["/ajustes/cobranca"]);
  });

  it("assinatura ATIVA passa — e é este caso que impede o gate de barrar todo mundo", async () => {
    /*
     * ⚠️ O par obrigatório. Sem ele, um gate que redirecionasse SEMPRE passaria
     * nos dois casos acima — e o defeito seria pior que o original, porque
     * ninguém entraria no produto.
     */
    h.status = "ACTIVE";
    const { enforceSubscriptionGate } = await carregarGate();

    await expect(enforceSubscriptionGate("t1")).resolves.toBeUndefined();
    expect(h.redirecionadoPara).toEqual([]);
  });
});
