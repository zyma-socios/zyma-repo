import { describe, expect, it } from "vitest";
import { stripeKeyMode } from "@/lib/stripe-admin";

/**
 * O modo da chave do Stripe (Sprint 4, Feature 4.1).
 *
 * ⚠️ ESTE ARQUIVO EXISTE POR CAUSA DE UM RAMO INALCANÇÁVEL POR ENV.
 *
 * `lib/env.ts:52-62` recusa o boot com `sk_live_`/`rk_live_` (finding Y1), então
 * nenhum teste que dependa de `process.env` consegue produzir o resultado
 * "live" — e "live" é justamente o ramo que decide se o badge da tela avisa que
 * o cupom vai descontar dinheiro de verdade. Por isso `stripeKeyMode` é PURA e
 * recebe a chave como parâmetro: é o único jeito de cobrir os dois lados sem
 * relaxar a recusa (que é decisão de D8 e pertence ao go-live, não a um teste).
 */
describe("stripeKeyMode", () => {
  it.each([
    ["secret key de teste", "sk_test_51AbCdEf"],
    ["restricted key de teste", "rk_test_51AbCdEf"],
    ["o placeholder do .env.example", "rk_test_placeholder"],
  ])("reconhece %s como test", (_rotulo, key) => {
    expect(stripeKeyMode(key)).toBe("test");
  });

  it.each([
    ["secret key live", "sk_live_51AbCdEf"],
    ["restricted key live", "rk_live_51AbCdEf"],
  ])("reconhece %s como live", (_rotulo, key) => {
    expect(stripeKeyMode(key)).toBe("live");
  });

  it("ignora espaço em volta — chave colada de um gerenciador de segredos", () => {
    expect(stripeKeyMode("  sk_test_51AbCdEf  ")).toBe("test");
    expect(stripeKeyMode("\nrk_live_51AbCdEf\n")).toBe("live");
  });

  it.each([
    ["vazia", ""],
    ["truncada", "sk_"],
    ["formato desconhecido", "stripe_key_novo_formato_2027"],
    ["prefixo parecido mas não é", "sk_testing_51AbCdEf"],
    ["publishable key (nunca deveria estar aqui)", "pk_test_51AbCdEf"],
  ])("cai em live quando a chave é %s — erra para o lado que faz conferir", (_rotulo, key) => {
    // Os dois erros não custam igual: dizer "test" numa conta live faz a pessoa
    // criar desconto real achando que é ensaio. Dizer "live" numa conta test faz
    // a pessoa conferir. O default é o segundo.
    expect(stripeKeyMode(key)).toBe("live");
  });

  it("é case-sensitive: `SK_TEST_` não é uma chave do Stripe", () => {
    expect(stripeKeyMode("SK_TEST_51AbCdEf")).toBe("live");
  });
});
