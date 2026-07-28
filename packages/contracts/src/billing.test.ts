import { describe, expect, it } from "vitest";
import {
  isPreCheckout,
  isSubscriptionActive,
  pickSessionOrganization,
  type SessionOrgCandidate,
  type SubscriptionStatus,
} from "./billing";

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

/**
 * `pickSessionOrganization` é a saída do loop do B4 no login. Bug: o usuário
 * caía sempre na clínica com assento ativo MAIS ANTIGA, mesmo bloqueada, e
 * deslogar não ajudava. A regra passa a preferir a de assinatura ativa.
 */
describe("pickSessionOrganization — clínica da sessão no login (B4)", () => {
  it("2 memberships (bloqueada antiga + ativa nova): entra na ATIVA", () => {
    const candidates: SessionOrgCandidate[] = [
      { organizationId: "org-antiga", seatActive: true, subscriptionActive: false },
      { organizationId: "org-nova", seatActive: true, subscriptionActive: true },
    ];
    expect(pickSessionOrganization(candidates)).toBe("org-nova");
  });

  it("nenhuma assinatura ativa: mantém o assento ativo mais antigo (comportamento anterior)", () => {
    const candidates: SessionOrgCandidate[] = [
      { organizationId: "org-1", seatActive: true, subscriptionActive: false },
      { organizationId: "org-2", seatActive: true, subscriptionActive: false },
    ];
    expect(pickSessionOrganization(candidates)).toBe("org-1");
  });

  it("não manda para clínica de assinatura ativa onde o assento foi desativado", () => {
    const candidates: SessionOrgCandidate[] = [
      { organizationId: "org-sem-assento", seatActive: false, subscriptionActive: true },
      { organizationId: "org-trabalho", seatActive: true, subscriptionActive: false },
    ];
    expect(pickSessionOrganization(candidates)).toBe("org-trabalho");
  });

  it("sem assento em lugar nenhum: cai no vínculo mais antigo (acesso-suspenso decide)", () => {
    const candidates: SessionOrgCandidate[] = [
      { organizationId: "org-a", seatActive: false, subscriptionActive: false },
      { organizationId: "org-b", seatActive: false, subscriptionActive: false },
    ];
    expect(pickSessionOrganization(candidates)).toBe("org-a");
  });

  it("sem vínculo nenhum: undefined", () => {
    expect(pickSessionOrganization([])).toBeUndefined();
  });
});
