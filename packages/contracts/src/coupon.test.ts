import { describe, expect, it } from "vitest";
import {
  COUPON_AMOUNT_OFF_MAX_CENTS,
  COUPON_CARIMBO_FUTURO_MS,
  COUPON_CARIMBO_PASSADO_MS,
  COUPON_CODE_MAX,
  COUPON_DURATION_MONTHS_MAX,
  COUPON_TETO_SEM_TRAVA_MSG,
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

/**
 * Payload válido mínimo.
 *
 * ⚠️ `primeiraCompraApenas: true` COM `maxRedemptions: null` não é escolha
 * estética: é a única forma de a BASE ser válida e ainda deixar o teto em
 * branco. Desde o ajuste da D60, cupom ABERTO exige teto (regra 3 do
 * `superRefine`) — a base anterior (`false` + sem teto) é justamente a
 * combinação que hoje reprova, e ela virou um `it` explícito no bloco de
 * cruzamentos lá embaixo.
 *
 * Manter o teto em `null` aqui preserva o que a BASE existia para dar de graça a
 * dezenas de testes: um payload em que os campos opcionais estão de fato
 * ausentes. Quem precisar do caso aberto pede os dois campos juntos.
 */
const BASE = {
  code: "PROMO10",
  percentOff: 10,
  amountOffCents: null,
  duration: "once" as const,
  durationInMonths: null,
  maxRedemptions: null,
  redeemBy: null,
  primeiraCompraApenas: true,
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
      // `true` porque o teto está ausente: a regra 3 só permite omitir o teto
      // quando a trava de primeira compra contém o replay sozinha.
      primeiraCompraApenas: true,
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

/**
 * A TRAVA DO B42 no contrato (correção do 🔴 de `verificar-seguranca:full`).
 *
 * O ponto destes testes é a AUSÊNCIA DE DEFAULT. Um `.default(false)` deixaria
 * todos eles verdes menos o primeiro — e é justamente o primeiro que impede o
 * silêncio de virar "cupom aberto para quem já paga", numa restrição que o
 * Stripe não deixa mudar depois de criada.
 */
describe("CreateCouponSchema — primeiraCompraApenas (B42)", () => {
  it("⚠️ é OBRIGATÓRIO: omitir é 400, e NÃO cai num default silencioso", () => {
    const semTrava: Record<string, unknown> = { ...BASE };
    delete semTrava.primeiraCompraApenas;

    const r = CreateCouponSchema.safeParse(semTrava);
    expect(r.success).toBe(false);
    expect(erros(semTrava).primeiraCompraApenas).toBeDefined();
  });

  it("a mensagem pergunta em português, sem citar o campo da API", () => {
    const semTrava: Record<string, unknown> = { ...BASE };
    delete semTrava.primeiraCompraApenas;

    const mensagem = erros(semTrava).primeiraCompraApenas?.[0] ?? "";
    expect(mensagem).toMatch(/nunca assinou/i);
    expect(mensagem).not.toMatch(/first_time_transaction|restrictions/);
  });

  // O `false` vem acompanhado de teto: sozinho ele cai na regra 3, e o assunto
  // deste bloco é a AUSÊNCIA DE DEFAULT, não o cruzamento com o teto.
  it.each([
    [true, null],
    [false, 100],
  ])("aceita a escolha explícita %s", (primeiraCompraApenas, maxRedemptions) => {
    const r = CreateCouponSchema.safeParse({
      ...BASE,
      primeiraCompraApenas,
      maxRedemptions,
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.primeiraCompraApenas).toBe(primeiraCompraApenas);
  });

  it.each([
    ["string", "true"],
    ["número", 1],
    ["null", null],
  ])("recusa %s no lugar do booleano — 'quase true' não vira true", (_rotulo, valor) => {
    expect(erros({ ...BASE, primeiraCompraApenas: valor }).primeiraCompraApenas).toBeDefined();
  });
});

/**
 * REGRA 3 — cupom ABERTO exige teto de resgates (ajuste da D60).
 *
 * A D60 fechou a metade cara do achado do gate: a trava de primeira compra virou
 * obrigatória e sem default. Sobrou a COMBINAÇÃO — `primeiraCompraApenas: false`
 * junto de `maxRedemptions: null` é o B42 inteiro de volta e agora sem limite
 * nenhum: resgatável para sempre, por qualquer cliente, quantas vezes ele
 * quiser. E o Stripe aceita esse Promotion Code sem reclamar, o que faz desta a
 * única regra do arquivo que não tem uma segunda linha de defesa na API.
 *
 * Os quatro cruzamentos abaixo existem para travar o ESCOPO da regra, não só o
 * seu efeito: SÓ UM dos quatro reprova. Um `.refine()` mal escrito — teto
 * obrigatório sempre — deixaria dois vermelhos e encareceria justamente o caso
 * seguro, que é o que se quer fácil de escolher.
 */
describe("CreateCouponSchema — trava × teto: os quatro cruzamentos (D60)", () => {
  const COM_TETO = 100;
  const SEM_TETO = null;

  it("restrito + COM teto → PASSA (as duas barreiras juntas)", () => {
    const r = CreateCouponSchema.safeParse({
      ...BASE,
      primeiraCompraApenas: true,
      maxRedemptions: COM_TETO,
    });
    expect(r.success).toBe(true);
  });

  it("restrito + SEM teto → PASSA (a trava contém o replay sozinha)", () => {
    // Promoção de lançamento restrita e sem limite de vagas é caso de uso real,
    // e cada cliente resgata no máximo uma vez, na vida. Exigir teto aqui seria
    // encarecer o caminho seguro sem fechar risco nenhum.
    const r = CreateCouponSchema.safeParse({
      ...BASE,
      primeiraCompraApenas: true,
      maxRedemptions: SEM_TETO,
    });
    expect(r.success).toBe(true);
  });

  it("aberto + COM teto → PASSA (o teto assume a barreira que a trava não faz)", () => {
    const r = CreateCouponSchema.safeParse({
      ...BASE,
      primeiraCompraApenas: false,
      maxRedemptions: COM_TETO,
    });
    expect(r.success).toBe(true);
  });

  it("⚠️ aberto + SEM teto → REPROVA — o ÚNICO dos quatro, e é o B42 sem limite", () => {
    const e = erros({ ...BASE, primeiraCompraApenas: false, maxRedemptions: SEM_TETO });
    expect(e.maxRedemptions).toBeDefined();
  });

  it("o issue aponta `maxRedemptions` — é o campo que a tela marca em vermelho", () => {
    // Apontar `primeiraCompraApenas` empurraria para a saída que muda QUEM pode
    // resgatar; a mensagem oferece as duas, mas o destaque vai para a barata.
    const r = CreateCouponSchema.safeParse({
      ...BASE,
      primeiraCompraApenas: false,
      maxRedemptions: SEM_TETO,
    });
    expect(r.success).toBe(false);
    if (r.success) return;
    expect(r.error.issues.map((i) => i.path.join("."))).toEqual(["maxRedemptions"]);
  });

  it("a mensagem explica o PORQUÊ e oferece as duas saídas — não é 'campo obrigatório'", () => {
    const mensagem =
      erros({ ...BASE, primeiraCompraApenas: false, maxRedemptions: SEM_TETO })
        .maxRedemptions?.[0] ?? "";

    expect(mensagem).toBe(COUPON_TETO_SEM_TRAVA_MSG);
    // O porquê: sem a trava, o teto é a única barreira contra resgate repetido.
    expect(mensagem).toMatch(/única barreira/i);
    expect(mensagem).toMatch(/resgatar o cupom de novo/i);
    // As duas saídas, porque restringir costuma ser o que a pessoa queria.
    expect(mensagem).toMatch(/limite de usos/i);
    expect(mensagem).toMatch(/nunca assinou/i);
    // Nem vocabulário de API, nem a fórmula que faria alguém digitar 1 e seguir.
    expect(mensagem).not.toMatch(/obrigatóri/i);
    expect(mensagem).not.toMatch(/max_redemptions|first_time_transaction|restrictions/);
  });

  it("⚠️ o teto NÃO virou obrigatório sempre — 3 dos 4 cruzamentos passam", () => {
    // A asserção que impede a próxima simplificação: quem trocar a regra por um
    // `maxRedemptions` não-anulável derruba ESTE teste, não os outros três.
    const cruzamentos = [
      { primeiraCompraApenas: true, maxRedemptions: COM_TETO },
      { primeiraCompraApenas: true, maxRedemptions: SEM_TETO },
      { primeiraCompraApenas: false, maxRedemptions: COM_TETO },
      { primeiraCompraApenas: false, maxRedemptions: SEM_TETO },
    ];
    const aprovados = cruzamentos.filter(
      (c) => CreateCouponSchema.safeParse({ ...BASE, ...c }).success,
    );
    expect(aprovados).toHaveLength(3);
    expect(aprovados).not.toContainEqual({
      primeiraCompraApenas: false,
      maxRedemptions: SEM_TETO,
    });
  });

  it("teto AUSENTE conta como sem teto — omitir não é uma terceira via", () => {
    // `nullish().transform(v => v ?? null)` roda ANTES do superRefine, então o
    // campo omitido chega como `null` e cai na mesma regra. Sem esta asserção, a
    // tela poderia contornar a validação simplesmente não mandando o campo.
    const semCampo: Record<string, unknown> = { ...BASE, primeiraCompraApenas: false };
    delete semCampo.maxRedemptions;
    expect(erros(semCampo).maxRedemptions).toBeDefined();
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

  /**
   * O cursor não vai só para `starting_after`: ele é copiado inteiro para o
   * `metadata` da linha `coupons.viewed` (`coupons.ts`). Sem formato, um link
   * forjado escreve texto arbitrário numa trilha append-only que vive para
   * sempre. A regex é a MESMA que a URL da tela já aplica.
   */
  it.each([
    ["espaço e texto livre", "promo_1 ; DROP"],
    ["vírgula (quebraria a trilha da URL)", "promo_1,promo_2"],
    ["quebra de linha (forja linha de log)", "promo_1\npromo_2"],
    ["hífen, que o id do Stripe não tem", "promo-1"],
    ["longo demais", "p".repeat(256)],
  ])("recusa cursor com %s", (_rotulo, cursor) => {
    expect(ListCouponsSchema.safeParse({ cursor }).success).toBe(false);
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

/**
 * A JANELA ASSIMÉTRICA (correção do 🟡 do gate de segurança).
 *
 * A versão anterior era simétrica e de 24h — do tamanho exato da retenção da
 * chave de idempotência do Stripe. No limite, a garantia já tinha vencido e a
 * validação ainda passava; e o lado futuro, generoso, ampliava o vazio em vez de
 * fechá-lo, porque quem carimba é o relógio que não se controla.
 *
 * Os testes abaixo travam as DUAS propriedades que importam: a janela do passado
 * é folgadamente MENOR que a retenção, e a do futuro é muito menor que a do
 * passado. Escritos sobre as constantes, não sobre números soltos, para que
 * afrouxar qualquer um dos lados seja uma mudança visível.
 */
describe("carimboForaDaJanela — os dois sentidos, com tamanhos diferentes", () => {
  const RETENCAO_DA_CHAVE_NO_STRIPE_MS = 24 * 60 * 60 * 1000;

  it("⚠️ a janela do passado é MENOR que a retenção da chave no Stripe", () => {
    // A propriedade que a versão simétrica de 24h violava: validar até o limite
    // exato da retenção autoriza o reenvio que a checagem existe para barrar.
    expect(COUPON_CARIMBO_PASSADO_MS).toBeLessThan(RETENCAO_DA_CHAVE_NO_STRIPE_MS);
  });

  it("⚠️ o lado FUTURO é bem mais apertado que o passado — ele não protege nada", () => {
    expect(COUPON_CARIMBO_FUTURO_MS).toBeLessThan(COUPON_CARIMBO_PASSADO_MS);
  });

  it("carimbo de agora está dentro", () => {
    expect(carimboForaDaJanela(CARIMBO, AGORA)).toBe(false);
  });

  it("carimbo poucos minutos no passado ainda protege (uso normal)", () => {
    const iso = new Date(AGORA.getTime() - 5 * 60 * 1000).toISOString();
    expect(carimboForaDaJanela(iso, AGORA)).toBe(false);
  });

  it("no limite do passado ainda vale — o último segundo de um prazo conta", () => {
    const iso = new Date(AGORA.getTime() - COUPON_CARIMBO_PASSADO_MS).toISOString();
    expect(carimboForaDaJanela(iso, AGORA)).toBe(false);
  });

  it("passado além da janela é recusado", () => {
    const iso = new Date(AGORA.getTime() - COUPON_CARIMBO_PASSADO_MS - 1000).toISOString();
    expect(carimboForaDaJanela(iso, AGORA)).toBe(true);
  });

  it("⚠️ um carimbo de 2h atrás é recusado — a janela simétrica de 24h o aceitava", () => {
    // O caso concreto que a correção fecha: dentro da retenção do Stripe, mas
    // longe demais da confirmação para ainda ser "o mesmo clique".
    const iso = new Date(AGORA.getTime() - 2 * 60 * 60 * 1000).toISOString();
    expect(carimboForaDaJanela(iso, AGORA)).toBe(true);
  });

  it("skew de relógio para frente é tolerado (dentro do teto do futuro)", () => {
    const iso = new Date(AGORA.getTime() + COUPON_CARIMBO_FUTURO_MS - 1000).toISOString();
    expect(carimboForaDaJanela(iso, AGORA)).toBe(false);
  });

  it("⚠️ relógio adiantado meia hora é recusado — o futuro ALARGA o vazio", () => {
    const iso = new Date(AGORA.getTime() + 30 * 60 * 1000).toISOString();
    expect(carimboForaDaJanela(iso, AGORA)).toBe(true);
  });

  it("os limites são parametrizáveis — nada de relógio nem constante escondida", () => {
    const doisMinutosAtras = new Date(AGORA.getTime() - 2 * 60 * 1000).toISOString();
    expect(
      carimboForaDaJanela(doisMinutosAtras, AGORA, { passadoMs: 60_000, futuroMs: 1_000 }),
    ).toBe(true);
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
          primeiraCompraApenas: true,
        },
        data,
      ),
    ).toBe(
      "50% de desconto por 3 meses, até 100 usos, válido até 31/12/2026, só para quem nunca assinou.",
    );
  });

  it("omite limite e prazo quando não existem", () => {
    expect(
      resumoDoCupom(
        {
          desconto: { tipo: "percentual", percentOff: 20 },
          duracao: { tipo: "forever" },
          maxResgates: null,
          validoAte: null,
          primeiraCompraApenas: false,
        },
        data,
      ),
    ).toBe("20% de desconto em todas as cobranças, para qualquer cliente.");
  });

  it("formata valor fixo em reais, com separador de milhar", () => {
    expect(
      resumoDoCupom(
        {
          desconto: { tipo: "valor", amountOffCents: 123456, moeda: "brl" },
          duracao: { tipo: "once" },
          maxResgates: 1,
          validoAte: null,
          primeiraCompraApenas: false,
        },
        data,
      ),
    ).toBe("R$ 1.234,56 de desconto na primeira cobrança, até 1 uso, para qualquer cliente.");
  });

  it("singulariza mês", () => {
    expect(
      resumoDoCupom(
        {
          desconto: { tipo: "percentual", percentOff: 10 },
          duracao: { tipo: "repeating", meses: 1 },
          maxResgates: null,
          validoAte: null,
          primeiraCompraApenas: false,
        },
        data,
      ),
    ).toBe("10% de desconto por 1 mês, para qualquer cliente.");
  });

  /**
   * ⚠️ A RESTRIÇÃO DO B42 NA FRASE — o achado do `design-review`, e não é
   * cosmético.
   *
   * Esta função é a MESMA string da etapa 2 de confirmação, que existe só para a
   * pessoa conferir o que vai criar. `primeiraCompraApenas` é uma restrição
   * PERMANENTE (imutável no Stripe) que decide quem consegue tirar dinheiro da
   * conta; omiti-la da conferência desmonta a razão de a etapa existir.
   *
   * Os DOIS valores viram texto de propósito: "para qualquer cliente" é
   * informação, não ausência dela. Uma frase que só falasse do caso restrito
   * ensinaria, pelo silêncio, que o caso aberto não tem consequência — e o caso
   * aberto é exatamente o que o B42 mostrou custar dinheiro.
   */
  describe("a restrição de quem pode resgatar aparece SEMPRE (B42)", () => {
    const base = {
      desconto: { tipo: "percentual", percentOff: 30 },
      duracao: { tipo: "once" },
      maxResgates: null,
      validoAte: null,
    } as const;

    it("cupom restrito diz que é só para quem nunca assinou", () => {
      const frase = resumoDoCupom({ ...base, primeiraCompraApenas: true }, data);
      expect(frase).toContain("só para quem nunca assinou");
      expect(frase).not.toContain("para qualquer cliente");
    });

    it("cupom aberto diz que vale para qualquer cliente — o silêncio não é opção", () => {
      const frase = resumoDoCupom({ ...base, primeiraCompraApenas: false }, data);
      expect(frase).toContain("para qualquer cliente");
      expect(frase).not.toContain("nunca assinou");
    });

    it("a cláusula fecha a frase, depois dos números", () => {
      const frase = resumoDoCupom(
        {
          desconto: { tipo: "percentual", percentOff: 30 },
          duracao: { tipo: "once" },
          maxResgates: 5,
          validoAte: "2026-12-31T23:59:59.000Z",
          primeiraCompraApenas: true,
        },
        data,
      );
      expect(frase.endsWith("só para quem nunca assinou.")).toBe(true);
      expect(frase.indexOf("até 5 usos")).toBeLessThan(frase.indexOf("nunca assinou"));
    });

    it("nenhuma variação do resumo sai sem dizer quem pode resgatar", () => {
      for (const primeiraCompraApenas of [true, false]) {
        for (const duracao of [
          { tipo: "once" },
          { tipo: "forever" },
          { tipo: "repeating", meses: 2 },
        ] as const) {
          const frase = resumoDoCupom(
            { ...base, duracao, primeiraCompraApenas },
            data,
          );
          expect(frase).toMatch(/nunca assinou|qualquer cliente/);
        }
      }
    });
  });
});
