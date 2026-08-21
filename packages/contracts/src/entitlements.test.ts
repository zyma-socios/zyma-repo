import { describe, expect, it } from "vitest";
import { PLANS, PLAN_IDS } from "./billing";
import {
  COMPARISON_KEYS,
  ENTITLEMENTS,
  ENTITLEMENT_KEYS,
  PLAN_ENTITLEMENT_SEED,
  decodeEntitlementValue,
  encodeEntitlementValue,
  fitsWithin,
  limitOf,
  planEntitlementsFromCatalog,
  ZERO_ENTITLEMENTS,
  type ResolvedEntitlements,
} from "./entitlements";

/**
 * Épico 21, Bloco 2. O que estes testes seguram:
 *
 * 1. o seed reproduz EXATAMENTE os limites de hoje (nada muda no dia 1);
 * 2. ausência e valor corrompido nunca viram "ilimitado" (fail-closed);
 * 3. a tabela do site só pode falar de capacidade que existe no catálogo.
 */

describe("seed reproduz os limites atuais de PLANS", () => {
  it("cada plano gera exatamente o que PLANS diz", () => {
    for (const planId of PLAN_IDS) {
      const plan = PLANS[planId];
      const seed = PLAN_ENTITLEMENT_SEED[planId];

      expect(seed.included_doctors).toBe(plan.includedDoctors);
      expect(seed.extra_doctor_cents).toBe(plan.extraDoctorCents);
      expect(seed.free_secretaries).toBe(plan.freeSecretaries);
      expect(seed.ai_consults_per_month).toBe(plan.aiConsultsPerMonth);
      expect(seed.ai_assistant_messages_per_month).toBe(
        plan.aiAssistantMessagesPerMonth,
      );
      // `maxDoctors: null` em PLANS quer dizer "sem teto"; no catálogo isso é
      // explícito, porque null-significa-infinito foi a origem dos caminhos
      // que hoje liberam tudo por omissão.
      expect(seed.max_doctors).toBe(
        plan.maxDoctors === null ? "unlimited" : plan.maxDoctors,
      );
    }
  });

  it("os três planos concretos continuam com os números conhecidos", () => {
    // `ai_imports_per_month` nasce "unlimited" em todo plano (Sprint 2, 2.2): a
    // franquia numérica por plano é decisão de produto pendente. Ver o TODO em
    // `planEntitlementsFromCatalog`.
    expect(PLAN_ENTITLEMENT_SEED.SOLO).toEqual({
      included_doctors: 1,
      max_doctors: 1,
      extra_doctor_cents: null,
      free_secretaries: 1,
      ai_consults_per_month: 50,
      ai_imports_per_month: "unlimited",
      ai_assistant_messages_per_month: 150,
    });
    expect(PLAN_ENTITLEMENT_SEED.CLINICA).toEqual({
      included_doctors: 3,
      max_doctors: 10,
      extra_doctor_cents: 12900,
      free_secretaries: "unlimited",
      ai_consults_per_month: 200,
      ai_imports_per_month: "unlimited",
      ai_assistant_messages_per_month: 500,
    });
    expect(PLAN_ENTITLEMENT_SEED.PRO).toEqual({
      included_doctors: 6,
      max_doctors: "unlimited",
      extra_doctor_cents: 11900,
      free_secretaries: "unlimited",
      ai_consults_per_month: "unlimited",
      ai_imports_per_month: "unlimited",
      ai_assistant_messages_per_month: 1500,
    });
  });

  it("o seed cobre TODA chave do catálogo, em todo plano", () => {
    for (const planId of PLAN_IDS) {
      for (const key of ENTITLEMENT_KEYS) {
        expect(PLAN_ENTITLEMENT_SEED[planId]).toHaveProperty(key);
      }
    }
  });

  it("planEntitlementsFromCatalog é a fonte do seed (sem segunda cópia dos números)", () => {
    for (const planId of PLAN_IDS) {
      expect(planEntitlementsFromCatalog(planId)).toEqual(
        PLAN_ENTITLEMENT_SEED[planId],
      );
    }
  });
});

describe("fail-closed: ausência e corrupção nunca viram ilimitado", () => {
  const values: ResolvedEntitlements = {
    included_doctors: 3,
    max_doctors: 10,
    extra_doctor_cents: 12900,
    free_secretaries: "unlimited",
    ai_consults_per_month: 200,
    ai_imports_per_month: "unlimited",
    ai_assistant_messages_per_month: 500,
  };

  it('"unlimited" é o ÚNICO valor que significa sem teto', () => {
    expect(limitOf(values, "free_secretaries")).toBeNull();
    expect(limitOf(values, "max_doctors")).toBe(10);
  });

  it("capacidade que não se aplica (null) vira teto ZERO, não infinito", () => {
    // É a diferença entre "o Solo não vende profissional adicional" e "o Solo
    // vende profissional adicional sem limite". A segunda leitura custa caro.
    const solo: ResolvedEntitlements = {
      ...values,
      extra_doctor_cents: null,
    };
    expect(limitOf(solo, "extra_doctor_cents")).toBe(0);
    expect(fitsWithin(solo, "extra_doctor_cents", 0)).toBe(false);
  });

  it("valor corrompido no banco devolve undefined, e não um ilimitado", () => {
    expect(decodeEntitlementValue("não é json")).toBeUndefined();
    expect(decodeEntitlementValue('"ilimitado"')).toBeUndefined(); // pt-BR não é a chave
    expect(decodeEntitlementValue("-5")).toBeUndefined(); // negativo é inválido
    expect(decodeEntitlementValue("{}")).toBeUndefined();
    expect(decodeEntitlementValue("true")).toBeUndefined(); // booleano não é valor de capacidade
  });

  it("ida e volta pelo banco preserva os três formatos válidos", () => {
    for (const value of [0, 50, "unlimited", null] as const) {
      expect(decodeEntitlementValue(encodeEntitlementValue(value))).toBe(value);
    }
  });
});

describe("fitsWithin", () => {
  const clinica: ResolvedEntitlements = PLAN_ENTITLEMENT_SEED.CLINICA;

  it("respeita o teto do plano", () => {
    expect(fitsWithin(clinica, "max_doctors", 9)).toBe(true); // 9 + 1 = 10
    expect(fitsWithin(clinica, "max_doctors", 10)).toBe(false); // 10 + 1 = 11
  });

  it("sem teto sempre cabe", () => {
    expect(fitsWithin(PLAN_ENTITLEMENT_SEED.PRO, "max_doctors", 9_999)).toBe(true);
  });

  it("Solo não comporta o segundo profissional", () => {
    expect(fitsWithin(PLAN_ENTITLEMENT_SEED.SOLO, "max_doctors", 1)).toBe(false);
  });
});

describe("catálogo e tabela do site", () => {
  it("toda chave tem definição, rótulo e descrição", () => {
    for (const key of ENTITLEMENT_KEYS) {
      const def = ENTITLEMENTS[key];
      expect(def.key).toBe(key);
      expect(def.label.length).toBeGreaterThan(0);
      expect(def.description.length).toBeGreaterThan(0);
    }
  });

  it("a comparação só mostra chaves que existem no catálogo", () => {
    // É a trava que impede a tabela de voltar a vender o que não existe:
    // "API e multiunidade" não tem chave, então não tem como aparecer.
    for (const key of COMPARISON_KEYS) {
      expect(ENTITLEMENT_KEYS).toContain(key);
    }
  });

  it("não existe capacidade chamada api nem multiunidade", () => {
    const keys: readonly string[] = ENTITLEMENT_KEYS;
    expect(keys).not.toContain("api");
    expect(keys).not.toContain("api_access");
    expect(keys).not.toContain("multi_unit");
    expect(keys).not.toContain("multiunidade");
  });

  it("a formatação do valor é legível em pt-BR nos três formatos", () => {
    expect(ENTITLEMENTS.ai_consults_per_month.format("unlimited")).toBe(
      "Ilimitadas (uso justo)",
    );
    expect(ENTITLEMENTS.ai_consults_per_month.format(50)).toBe("50");
    expect(ENTITLEMENTS.free_secretaries.format(1)).toBe("1 pessoa, sem custo");
    expect(ENTITLEMENTS.free_secretaries.format("unlimited")).toBe(
      "Ilimitadas, sem custo",
    );
    expect(ENTITLEMENTS.max_doctors.format("unlimited")).toBe("Sem limite");
    expect(ENTITLEMENTS.included_doctors.format(1)).toBe("1 profissional");
    expect(ENTITLEMENTS.included_doctors.format(6)).toBe("6 profissionais");
    // `Intl` separa "R$" do numero com espaco NAO quebravel (U+00A0).
    // Comparar com um literal aqui so funcionaria colando esse caractere
    // invisivel no fonte, que o lint proibe com razao. Verifico as partes.
    const extra = ENTITLEMENTS.extra_doctor_cents.format(12900);
    expect(extra.startsWith("R$")).toBe(true);
    expect(extra).toContain("129");
    expect(extra.endsWith("/mês")).toBe(true);
    expect(ENTITLEMENTS.extra_doctor_cents.format(null)).toBe("Não disponível");
  });
});

/* ── Sprint 4, feature 4.1 (D112) ─────────────────────────────────────── */

describe("a franquia do assistente existe nas QUATRO derivações", () => {
  /*
   * ☠️ POR QUE QUATRO ASSERÇÕES E NÃO UMA.
   *
   * `ENTITLEMENT_KEYS` é a lista; `ENTITLEMENTS` é o catálogo com rótulo e
   * formatação; `planEntitlementsFromCatalog` é o que vira seed e fallback; e
   * `ZERO_ENTITLEMENTS` é o fail-closed. Estar em três e faltar na quarta é um
   * defeito SILENCIOSO diferente em cada uma:
   *
   * - fora de `ENTITLEMENT_KEYS` → o editor de `/planos` não lista a capacidade
   *   (ele itera a lista), e o teto vira código em vez de dado;
   * - fora de `ENTITLEMENTS` → o `Record` não compila, então esta é a única das
   *   quatro que o compilador já pegaria;
   * - fora de `planEntitlementsFromCatalog` → idem, não compila;
   * - fora de `ZERO_ENTITLEMENTS` → idem.
   *
   * ⚠️ Ou seja: TRÊS das quatro o compilador cobra sozinho, e a que ele NÃO
   * cobra é justamente a primeira — acrescentar a chave em `ENTITLEMENT_KEYS`
   * é o que faz as outras três passarem a ser exigidas. O teste que vale é o
   * da lista; os outros três são registro de que a exigência é de compilação,
   * não de runtime. Escrevo os quatro assim mesmo, e escrevo o porquê, para
   * ninguém "simplificar" isto para uma linha achando que cobre o mesmo.
   */
  it("@spec:AC-4.1.2 a chave está na lista, no catálogo, no seed e no zero", () => {
    const keys: readonly string[] = ENTITLEMENT_KEYS;
    expect(keys).toContain("ai_assistant_messages_per_month");
    expect(ENTITLEMENTS.ai_assistant_messages_per_month.key).toBe(
      "ai_assistant_messages_per_month",
    );
    for (const planId of PLAN_IDS) {
      expect(
        planEntitlementsFromCatalog(planId).ai_assistant_messages_per_month,
      ).toBe(PLANS[planId].aiAssistantMessagesPerMonth);
    }
    expect(ZERO_ENTITLEMENTS.ai_assistant_messages_per_month).toBe(0);
  });

  it("@spec:AC-4.1.2 o ZERO é 0, e 0 não cabe nem uma mensagem", () => {
    // O fail-closed inteiro: sem assinatura, sem plano resolvido ou com algo
    // dando errado, a franquia é ZERO e a primeira mensagem já não passa.
    // `null` aqui seria "não se aplica", que `limitOf` também lê como 0 — a
    // asserção é sobre o valor gravado, não sobre o efeito, porque os dois
    // caminhos convergem e só um deles é o desenho.
    expect(ZERO_ENTITLEMENTS.ai_assistant_messages_per_month).not.toBeNull();
    expect(fitsWithin(ZERO_ENTITLEMENTS, "ai_assistant_messages_per_month", 0)).toBe(
      false,
    );
  });

  it("@spec:AC-4.1.2 fica FORA da tabela comparativa do site", () => {
    expect(ENTITLEMENTS.ai_assistant_messages_per_month.hiddenInComparison).toBe(
      true,
    );
    expect(COMPARISON_KEYS).not.toContain("ai_assistant_messages_per_month");
  });

  it("@spec:AC-4.1.3 os três planos são 150 / 500 / 1500, e NENHUM é ilimitado", () => {
    expect(PLAN_ENTITLEMENT_SEED.SOLO.ai_assistant_messages_per_month).toBe(150);
    expect(PLAN_ENTITLEMENT_SEED.CLINICA.ai_assistant_messages_per_month).toBe(500);
    expect(PLAN_ENTITLEMENT_SEED.PRO.ai_assistant_messages_per_month).toBe(1500);
    /*
     * ⚠️ O Pro é `"unlimited"` em consultas e NÃO é aqui, e isso é desenho, não
     * esquecimento (D113): consulta gasta porque alguém foi atendido, o
     * assistente gasta porque alguém está curioso. Sem esta linha, alguém
     * "corrige" a assimetria um dia achando que é bug.
     */
    for (const planId of PLAN_IDS) {
      expect(
        limitOf(PLAN_ENTITLEMENT_SEED[planId], "ai_assistant_messages_per_month"),
      ).not.toBeNull();
    }
  });
});
