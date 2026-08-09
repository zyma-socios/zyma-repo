import { describe, expect, it } from "vitest";
import {
  COUPON_AMOUNT_OFF_MAX_CENTS,
  COUPON_CARIMBO_JANELA_MS,
  COUPON_CODE_MAX,
  COUPON_DURATION_MONTHS_MAX,
  CreateCouponSchema,
  DeactivateCouponSchema,
  ListCouponsSchema,
  carimboForaDaJanela,
  redeemByNoPassado,
  resumoDoCupom,
} from "./coupon";

/**
 * Testes dos contratos de CUPOM (Sprint 4, Feature 4.1).
 *
 * Dois destes são acceptance criteria literais do sprint — "percentOff +
 * amountOffCents juntos → 400 SEM chamar o Stripe" e "repeating sem
 * durationInMonths → 400 SEM chamar o Stripe". Eles são conferíveis aqui, e SÓ
 * aqui, porque este arquivo não tem como falar com a rede: se um deles passar,
 * passou pela regra, não pela recusa da API.
 */

const CARIMBO = "2026-08-08T12:00:00.000Z";
const AGORA = new Date(CARIMBO);

const BASE = {
  code: "PROMO10",
  percentOff: 10,
  amountOffCents: null,
  duration: "once" as const,
  durationInMonths: null,
  maxRedemptions: null,
  redeemBy: null,
  criadoEm: CARIMBO,
};

/** Só o caminho do erro: mensagens por campo, achatadas. */
function erros(input: unknown): Record<string, string[]> {
  const r = CreateCouponSchema.safeParse(input);
  if (r.success) return {};
  const out: Record<string, string[]> = {};
  for (const issue of r.error.issues) {
    const campo = issue.path.join(".") || "_";
    (out[campo] ??= []).push(issue.message);
  }
  return out;
}

describe("CreateCouponSchema — o caminho feliz", () => {
  it("aceita percentual com duração única", () => {
    const r = CreateCouponSchema.safeParse(BASE);
    expect(r.success).toBe(true);
  });

  it("aceita valor fixo com duração para sempre", () => {
    const r = CreateCouponSchema.safeParse({
      ...BASE,
      percentOff: null,
      amountOffCents: 5000,
      duration: "forever",
    });
    expect(r.success).toBe(true);
  });

  it("aceita repeating COM meses", () => {
    const r = CreateCouponSchema.safeParse({
      ...BASE,
      duration: "repeating",
      durationInMonths: 3,
    });
    expect(r.success).toBe(true);
  });

  it("campos opcionais ausentes viram null, não undefined", () => {
    // A action serializa o payload inteiro para a idempotencyKey: `undefined`
    // some do JSON e `null` não, então dois payloads equivalentes gerariam
    // chaves diferentes se a normalização não acontecesse aqui.
    const r = CreateCouponSchema.safeParse({
      code: "PROMO10",
      percentOff: 10,
      duration: "once",
      criadoEm: CARIMBO,
    });
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data.amountOffCents).toBeNull();
    expect(r.data.durationInMonths).toBeNull();
    expect(r.data.maxRedemptions).toBeNull();
    expect(r.data.redeemBy).toBeNull();
  });
});

describe("CreateCouponSchema — código", () => {
  it("normaliza minúsculas e espaços para maiúsculas", () => {
    const r = CreateCouponSchema.safeParse({ ...BASE, code: "  promo10  " });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.code).toBe("PROMO10");
  });

  it("mede o tamanho DEPOIS de aparar — espaço não conta como caractere", () => {
    expect(erros({ ...BASE, code: "  ab  " }).code?.[0]).toMatch(/pelo menos 3/);
  });

  it.each([
    ["hífen", "PROMO-10"],
    ["acento", "PROMOÇÃO"],
    ["espaço no meio", "PROMO 10"],
    ["símbolo", "PROMO@10"],
  ])("recusa %s", (_rotulo, code) => {
    expect(erros({ ...BASE, code }).code?.[0]).toMatch(/apenas letras/);
  });

  it("recusa código acima do teto", () => {
    expect(erros({ ...BASE, code: "A".repeat(COUPON_CODE_MAX + 1) }).code?.[0]).toMatch(
      /até 40/,
    );
  });
});

describe("CreateCouponSchema — percentOff XOR amountOffCents (acceptance criteria)", () => {
  it("percentOff E amountOffCents juntos → erro, SEM chamar o Stripe", () => {
    // Acceptance criteria literal do sprint. Este arquivo não tem rede: se
    // passar, passou pelo schema.
    const e = erros({ ...BASE, percentOff: 10, amountOffCents: 5000 });
    expect(e.percentOff?.[0]).toMatch(/um tipo de desconto só/);
  });

  it("nenhum dos dois → erro (senão nasceria um desconto de zero)", () => {
    const e = erros({ ...BASE, percentOff: null, amountOffCents: null });
    expect(e.percentOff?.[0]).toMatch(/Informe o desconto/);
  });

  it.each([
    ["zero", 0],
    ["negativo", -10],
    ["acima de 100", 101],
    ["fracionário", 33.5],
  ])("recusa percentual %s", (_rotulo, percentOff) => {
    expect(erros({ ...BASE, percentOff }).percentOff).toBeDefined();
  });

  it.each([
    ["zero", 0],
    ["negativo", -100],
    ["fracionário (centavo quebrado)", 10.5],
    ["acima do teto de sanidade", COUPON_AMOUNT_OFF_MAX_CENTS + 1],
  ])("recusa valor fixo %s", (_rotulo, amountOffCents) => {
    expect(
      erros({ ...BASE, percentOff: null, amountOffCents }).amountOffCents,
    ).toBeDefined();
  });
});

describe("CreateCouponSchema — duração × meses (acceptance criteria)", () => {
  it("repeating SEM durationInMonths → erro, SEM chamar o Stripe", () => {
    // O segundo acceptance criteria literal do sprint.
    const e = erros({ ...BASE, duration: "repeating", durationInMonths: null });
    expect(e.durationInMonths?.[0]).toMatch(/quantos meses/);
  });

  it.each(["once", "forever"] as const)(
    "%s COM durationInMonths → erro (o Stripe recusaria a request inteira)",
    (duration) => {
      const e = erros({ ...BASE, duration, durationInMonths: 3 });
      expect(e.durationInMonths?.[0]).toMatch(/só vale para a duração/);
    },
  );

  it("recusa duração desconhecida", () => {
    expect(erros({ ...BASE, duration: "mensal" }).duration).toBeDefined();
  });

  it.each([
    ["zero", 0],
    ["fracionário", 2.5],
    ["acima do teto de digitação", COUPON_DURATION_MONTHS_MAX + 1],
  ])("recusa meses %s", (_rotulo, durationInMonths) => {
    expect(
      erros({ ...BASE, duration: "repeating", durationInMonths }).durationInMonths,
    ).toBeDefined();
  });
});

describe("CreateCouponSchema — limite de usos e prazo", () => {
  it.each([
    ["zero", 0],
    ["negativo", -1],
    ["fracionário", 1.5],
  ])("recusa limite de usos %s", (_rotulo, maxRedemptions) => {
    expect(erros({ ...BASE, maxRedemptions }).maxRedemptions).toBeDefined();
  });

  it("aceita redeemBy em ISO com Z e com offset", () => {
    for (const redeemBy of ["2026-12-31T23:59:59.000Z", "2026-12-31T20:59:59-03:00"]) {
      expect(CreateCouponSchema.safeParse({ ...BASE, redeemBy }).success).toBe(true);
    }
  });

  it.each([
    ["data solta", "31/12/2026"],
    ["sem fuso", "2026-12-31T23:59:59"],
    ["texto", "amanhã"],
  ])("recusa redeemBy %s — forma é 400, não 422", (_rotulo, redeemBy) => {
    expect(erros({ ...BASE, redeemBy }).redeemBy).toBeDefined();
  });

  it("redeemBy no PASSADO passa no Zod — é 422 na action, não 400", () => {
    // A separação é deliberada: o Zod não consulta relógio (seria
    // não-determinístico); quem recusa valor implausível é a server action.
    const r = CreateCouponSchema.safeParse({
      ...BASE,
      redeemBy: "2020-01-01T00:00:00.000Z",
    });
    expect(r.success).toBe(true);
  });
});

describe("CreateCouponSchema — criadoEm", () => {
  it("é obrigatório: sem ele não há idempotência estável", () => {
    const semCarimbo: Record<string, unknown> = { ...BASE };
    delete semCarimbo.criadoEm;
    expect(erros(semCarimbo).criadoEm).toBeDefined();
  });

  it("recusa carimbo malformado", () => {
    expect(erros({ ...BASE, criadoEm: "ontem" }).criadoEm).toBeDefined();
  });
});

describe("DeactivateCouponSchema", () => {
  it("normaliza o código igual à criação — senão o 404 seria por case", () => {
    const r = DeactivateCouponSchema.safeParse({ promotionCode: "promo10" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.promotionCode).toBe("PROMO10");
  });

  it("recusa código ausente (400 do contrato)", () => {
    expect(DeactivateCouponSchema.safeParse({}).success).toBe(false);
    expect(DeactivateCouponSchema.safeParse({ promotionCode: "" }).success).toBe(false);
  });
});

describe("ListCouponsSchema — cursor, não página", () => {
  it("sem cursor vira null (primeira página)", () => {
    const r = ListCouponsSchema.safeParse({});
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.cursor).toBeNull();
  });

  it("preserva o cursor opaco do Stripe", () => {
    const r = ListCouponsSchema.safeParse({ cursor: "promo_1AbC" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.cursor).toBe("promo_1AbC");
  });
});

describe("redeemByNoPassado — a regra do 422", () => {
  it("null nunca está no passado", () => {
    expect(redeemByNoPassado(null, AGORA)).toBe(false);
  });

  it("prazo anterior a agora está no passado", () => {
    expect(redeemByNoPassado("2026-08-08T11:59:59.000Z", AGORA)).toBe(true);
  });

  it("prazo futuro não está", () => {
    expect(redeemByNoPassado("2026-08-08T12:00:01.000Z", AGORA)).toBe(false);
  });

  it("prazo EXATAMENTE agora ainda vale — a comparação é estrita", () => {
    expect(redeemByNoPassado(CARIMBO, AGORA)).toBe(false);
  });
});

describe("carimboForaDaJanela — os dois sentidos", () => {
  it("carimbo de agora está dentro", () => {
    expect(carimboForaDaJanela(CARIMBO, AGORA)).toBe(false);
  });

  it("carimbo 23h no passado ainda protege", () => {
    const iso = new Date(AGORA.getTime() - 23 * 60 * 60 * 1000).toISOString();
    expect(carimboForaDaJanela(iso, AGORA)).toBe(false);
  });

  it("carimbo além de 24h no passado não protege mais (a chave do Stripe expirou)", () => {
    const iso = new Date(AGORA.getTime() - COUPON_CARIMBO_JANELA_MS - 1000).toISOString();
    expect(carimboForaDaJanela(iso, AGORA)).toBe(true);
  });

  it("carimbo muito à frente também é recusado (relógio adiantado)", () => {
    const iso = new Date(AGORA.getTime() + COUPON_CARIMBO_JANELA_MS + 1000).toISOString();
    expect(carimboForaDaJanela(iso, AGORA)).toBe(true);
  });

  it("carimbo ilegível é tratado como fora da janela", () => {
    expect(carimboForaDaJanela("qualquer coisa", AGORA)).toBe(true);
  });
});

describe("resumoDoCupom — a frase que a etapa 2 do diálogo mostra", () => {
  const data = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

  it("monta o exemplo da SPEC", () => {
    expect(
      resumoDoCupom(
        {
          desconto: { tipo: "percentual", percentOff: 50 },
          duracao: { tipo: "repeating", meses: 3 },
          maxResgates: 100,
          validoAte: "2026-12-31T23:59:59.000Z",
        },
        data,
      ),
    ).toBe("50% de desconto por 3 meses, até 100 usos, válido até 31/12/2026.");
  });

  it("omite limite e prazo quando não existem", () => {
    expect(
      resumoDoCupom(
        {
          desconto: { tipo: "percentual", percentOff: 20 },
          duracao: { tipo: "forever" },
          maxResgates: null,
          validoAte: null,
        },
        data,
      ),
    ).toBe("20% de desconto em todas as cobranças.");
  });

  it("formata valor fixo em reais, com separador de milhar", () => {
    expect(
      resumoDoCupom(
        {
          desconto: { tipo: "valor", amountOffCents: 123456, moeda: "brl" },
          duracao: { tipo: "once" },
          maxResgates: 1,
          validoAte: null,
        },
        data,
      ),
    ).toBe("R$ 1.234,56 de desconto na primeira cobrança, até 1 uso.");
  });

  it("singulariza mês", () => {
    expect(
      resumoDoCupom(
        {
          desconto: { tipo: "percentual", percentOff: 10 },
          duracao: { tipo: "repeating", meses: 1 },
          maxResgates: null,
          validoAte: null,
        },
        data,
      ),
    ).toBe("10% de desconto por 1 mês.");
  });
});
