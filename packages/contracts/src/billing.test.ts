import { describe, expect, it } from "vitest";
import { isPreCheckout, isSubscriptionActive, type SubscriptionStatus } from "./billing";

/**
 * `isPreCheckout` é o coração da correção de B2/B3: no onboarding o criador é o
 * primeiro assento e ainda não tem plano, então o teto de profissionais (que
 * resolve ZERO fail-closed sem assinatura) não pode barrá-lo. Fora dessa janela
 * o teto tem de voltar a valer — senão o gate estaria removido, o oposto do fix.
 */
describe("isPreCheckout — janela antes do checkout (B2/B3)", () => {
  it("sem assinatura (undefined/null): é pré-checkout, o teto não se aplica", () => {
    expect(isPreCheckout(undefined)).toBe(true);
    expect(isPreCheckout(null)).toBe(true);
  });

  it("INCOMPLETE (checkout pendente) ainda é pré-checkout", () => {
    expect(isPreCheckout("INCOMPLETE")).toBe(true);
  });

  it("assinatura já iniciada NÃO é pré-checkout: o teto volta a valer", () => {
    const iniciadas: SubscriptionStatus[] = ["TRIALING", "ACTIVE", "PAST_DUE", "CANCELED"];
    for (const status of iniciadas) {
      expect(isPreCheckout(status)).toBe(false);
    }
  });

  it("pré-checkout e app-liberado são eixos distintos", () => {
    // INCOMPLETE pula o teto no onboarding, mas NÃO libera o app (gate de billing).
    expect(isPreCheckout("INCOMPLETE")).toBe(true);
    expect(isSubscriptionActive("INCOMPLETE")).toBe(false);
    // CANCELED não é pré-checkout (o teto se aplica) e também não libera o app.
    expect(isPreCheckout("CANCELED")).toBe(false);
    expect(isSubscriptionActive("CANCELED")).toBe(false);
  });
});
