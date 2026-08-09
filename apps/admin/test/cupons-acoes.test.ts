import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * AS SERVER ACTIONS DOS CUPONS (Sprint 4, Feature 4.1) — GATE `testar-sistema:features`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE ARQUIVO PRECISOU EXISTIR
 *
 * Antes dele, os dois acceptance criteria mais importantes do sprint — "400 SEM
 * chamar o Stripe" — eram exercitados só em `packages/contracts/src/coupon.test.ts`,
 * que testa o SCHEMA. Um schema que recusa prova que o schema recusa. Não prova
 * que a ACTION parou ali: entre o `safeParse` e a rede há uma sequência de
 * passos, e reordenar dois deles (subir a pré-checagem, descer o Zod) mantém os
 * testes de contrato verdes enquanto uma request sai para uma conta de cobrança
 * real a cada formulário mal preenchido.
 *
 * A diferença aqui é o ESPIÃO: o pacote `stripe` inteiro é dublado por uma classe
 * cujos métodos REGISTRAM cada chamada antes de responder. `lib/stripe-admin.ts`
 * roda de verdade — expand, metadata, idempotencyKey, classificação de erro,
 * backoff. O que não roda é o socket. Então "sem chamar o Stripe" deixa de ser
 * uma afirmação do nome do teste e vira `expect(h.chamadas).toHaveLength(0)`.
 *
 * ⚠️ NENHUM recurso é criado em conta nenhuma, e nenhum banco é tocado: o Prisma
 * não é importado (a auditoria e a leitura da trilha são dubladas no limite dos
 * módulos `lib/admin-audit` e `lib/business-data-access`).
 *
 * O rate-limit é o MÓDULO REAL, com estado em memória entre testes — daí o
 * `adminUserId` novo a cada `it` (a chave do limitador é por admin). Quem quiser
 * exercitar o teto usa o mesmo id de propósito; ver `cupons-sabotagem.test.ts`.
 */

/* ── Estado do dublê ──────────────────────────────────────────────────────── */

interface ChamadaStripe {
  metodo: string;
  args: unknown[];
}

const h = vi.hoisted(() => ({
  /** TODA chamada que chegou ao SDK do Stripe, na ordem. O coração do arquivo. */
  chamadas: [] as ChamadaStripe[],
  /** Resposta programada por método. Método não programado = erro barulhento. */
  handlers: new Map<string, (args: unknown[]) => Promise<unknown>>(),
  auditoria: [] as { adminUserId: string; action: string; metadata?: unknown }[],
  falhaAuditoria: null as Error | null,
  idsComTrilha: new Set<string>(),
  adminUserId: "adm_0",
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/env", () => ({
  getAdminEnv: () => ({ STRIPE_ADMIN_RESTRICTED_KEY: "sk_test_chave_falsa_do_teste" }),
}));

vi.mock("@/lib/admin-context", () => ({
  requireAdminContext: async () => ({ adminUserId: h.adminUserId, email: "op@zyma.app" }),
}));

vi.mock("@/lib/admin-audit", () => ({
  recordAdminAudit: async (linha: { adminUserId: string; action: string; metadata?: unknown }) => {
    if (h.falhaAuditoria) throw h.falhaAuditoria;
    h.auditoria.push(linha);
  },
}));

vi.mock("@/lib/business-data-access", () => ({
  readCouponCreationIds: async () => new Set(h.idsComTrilha),
}));

/**
 * O SDK do Stripe, dublado na fronteira do PACOTE — e não na de `stripe-admin.ts`.
 *
 * Dublar `@/lib/stripe-admin` seria mais curto e provaria menos: o `expand`, o
 * `metadata` de origem, as duas idempotencyKeys derivadas, a classificação de
 * erro por `rawType` e o backoff de leitura são todos DE LÁ. Com o dublê aqui,
 * essas decisões executam de verdade e ficam sob teste.
 *
 * `coupons.del` existe no dublê SÓ para poder ser reprovado: o acceptance
 * criterion diz "NUNCA deletar o Coupon", e a única forma de testar uma ausência
 * é oferecer o método e provar que ninguém o chamou.
 */
vi.mock("stripe", () => {
  function espiao(metodo: string) {
    return async (...args: unknown[]) => {
      h.chamadas.push({ metodo, args });
      const fn = h.handlers.get(metodo);
      if (!fn) throw new Error(`[teste] chamada não programada ao Stripe: ${metodo}`);
      return fn(args);
    };
  }
  class FakeStripe {
    prices = { list: espiao("prices.list"), create: espiao("prices.create") };
    coupons = {
      create: espiao("coupons.create"),
      // `coupons.list` é o SEGUNDO lado da reconciliação (o cupom que nasceu sem
      // promotion code). Sem ele no dublê, `listOrphanCoupons` cobriria metade
      // dos desfechos e o teste não teria como notar.
      list: espiao("coupons.list"),
      del: espiao("coupons.del"),
      retrieve: espiao("coupons.retrieve"),
      update: espiao("coupons.update"),
    };
    promotionCodes = {
      list: espiao("promotionCodes.list"),
      create: espiao("promotionCodes.create"),
      update: espiao("promotionCodes.update"),
    };
  }
  return { default: FakeStripe };
});

const { createCoupon, deactivateCoupon, listCoupons, listOrphanCoupons } = await import(
  "@/lib/actions/coupons"
);

/* ── Fábricas ─────────────────────────────────────────────────────────────── */

/** Uma string em inglês, com cara de mensagem do SDK, que NÃO pode vazar. */
const MENSAGEM_CRUA_DA_API =
  "The promotion code `LANCAMENTO20` already exists for this account (percent_off).";

function erroStripe(over: {
  rawType?: string;
  type?: string;
  code?: string;
  statusCode?: number;
  message?: string;
}): Error {
  const e = new Error(over.message ?? MENSAGEM_CRUA_DA_API);
  Object.assign(e, over);
  return e;
}

function cupomFalso(over: Record<string, unknown> = {}) {
  return {
    id: "cpn_1",
    percent_off: 20,
    amount_off: null,
    currency: null,
    duration: "once",
    duration_in_months: null,
    redeem_by: null,
    metadata: {},
    ...over,
  };
}

function codigoFalso(over: Record<string, unknown> = {}) {
  const { coupon, ...resto } = over as { coupon?: Record<string, unknown> };
  return {
    id: "promo_1",
    code: "LANCAMENTO20",
    active: true,
    times_redeemed: 0,
    max_redemptions: null,
    expires_at: null,
    // `restrictions` SEMPRE presente no objeto de resposta do Stripe (é campo
    // não-opcional de `PromotionCode`); um código antigo vem com o objeto vazio,
    // que é como `paraLinha` descobre que ele nasceu sem a trava do B42.
    restrictions: {},
    metadata: {},
    promotion: { type: "coupon", coupon: cupomFalso(coupon ?? {}) },
    ...resto,
  };
}

function pagina(data: unknown[], has_more = false) {
  return { object: "list", data, has_more };
}

/**
 * Payload válido de criação, com carimbo dentro da janela de 24h.
 *
 * ⚠️ ACOPLAMENTO CONHECIDO COM A ASSINATURA DO `CreateCouponSchema`
 *
 * Esta fábrica é o ÚNICO ponto deste arquivo que conhece a forma do payload —
 * todo teste que espera `ok: true` passa por aqui. Foi por onde a correção do
 * gate entrou: `primeiraCompraApenas` virou campo OBRIGATÓRIO do schema (sem
 * default, para o silêncio não virar "cupom aberto"), e bastou acrescentá-lo
 * aqui e em `cupons-sabotagem.test.ts`. Nenhuma outra asserção precisou mudar,
 * porque as de corpo usam `toMatchObject`/`toHaveProperty` e não igualdade
 * estrita do objeto inteiro.
 *
 * O default da fábrica é `true` de propósito: o caminho restrito é o que a
 * maioria dos testes deveria exercitar, e quem quiser o aberto pede explícito.
 * A exigência de `restrictions.first_time_transaction` é afirmada no bloco B42
 * abaixo — onde antes morava o `it` marcado "ACHADO 🔴".
 */
function payload(over: Record<string, unknown> = {}) {
  return {
    code: "LANCAMENTO20",
    percentOff: 20,
    amountOffCents: null,
    duration: "once",
    durationInMonths: null,
    maxRedemptions: 100,
    redeemBy: null,
    primeiraCompraApenas: true,
    criadoEm: new Date().toISOString(),
    ...over,
  };
}

function chamadasDe(metodo: string): ChamadaStripe[] {
  return h.chamadas.filter((c) => c.metodo === metodo);
}

/** O primeiro argumento (o corpo) da n-ésima chamada de um método. */
function corpoDe(metodo: string, n = 0): Record<string, unknown> {
  return chamadasDe(metodo)[n]?.args[0] as Record<string, unknown>;
}

/** As opções (2º argumento) — onde mora a `idempotencyKey`. */
function opcoesDe(metodo: string, n = 0): Record<string, unknown> {
  return chamadasDe(metodo)[n]?.args[1] as Record<string, unknown>;
}

let seq = 0;
beforeEach(() => {
  h.chamadas.length = 0;
  h.handlers.clear();
  h.auditoria.length = 0;
  h.falhaAuditoria = null;
  h.idsComTrilha = new Set();
  /*
   * O segundo lado da reconciliação (Coupons sem promotion code) é consultado em
   * TODA `listOrphanCoupons`, e na esmagadora maioria dos testes ele não é o
   * assunto. Um padrão vazio aqui evita repetir a mesma linha em cada `it`; quem
   * quiser exercitar o lado 2 reprograma o handler.
   */
  h.handlers.set("coupons.list", async () => pagina([]));
  // Chave nova do rate-limit a cada teste: o módulo é o real e guarda estado.
  h.adminUserId = `adm_${++seq}`;
});

/* ══════════════════════════════════════════════════════════════════════════
 * ACCEPTANCE CRITERION 1 — percentOff + amountOffCents → 400 SEM CHAMAR O STRIPE
 * ══════════════════════════════════════════════════════════════════════════ */

describe("createCoupon: percentual E valor fixo juntos", () => {
  it("recusa com 400 (validation)", async () => {
    const r = await createCoupon(payload({ percentOff: 20, amountOffCents: 5000 }));
    expect(r).toMatchObject({ ok: false, code: "validation" });
  });

  it("⚠️ NENHUM byte sai para a rede — o critério literal do sprint", async () => {
    await createCoupon(payload({ percentOff: 20, amountOffCents: 5000 }));
    expect(h.chamadas).toEqual([]);
  });

  it("a mensagem é em português e nomeia a escolha, não o campo da API", async () => {
    const r = await createCoupon(payload({ percentOff: 20, amountOffCents: 5000 }));
    if (r.ok) throw new Error("deveria ter recusado");
    expect(r.error).toContain("percentual");
    expect(r.error).not.toMatch(/percent_off|amount_off/);
  });

  it("não grava linha de criação na trilha — nada aconteceu", async () => {
    await createCoupon(payload({ percentOff: 20, amountOffCents: 5000 }));
    expect(h.auditoria).toEqual([]);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * ACCEPTANCE CRITERION 2 — repeating sem meses → 400 SEM CHAMAR O STRIPE
 * ══════════════════════════════════════════════════════════════════════════ */

describe("createCoupon: repeating sem durationInMonths", () => {
  it("recusa com 400 (validation)", async () => {
    const r = await createCoupon(payload({ duration: "repeating", durationInMonths: null }));
    expect(r).toMatchObject({ ok: false, code: "validation" });
  });

  it("⚠️ NENHUM byte sai para a rede", async () => {
    await createCoupon(payload({ duration: "repeating", durationInMonths: null }));
    expect(h.chamadas).toEqual([]);
  });

  it("a outra direção também para antes da rede: meses com duração 'once'", async () => {
    const r = await createCoupon(payload({ duration: "once", durationInMonths: 3 }));
    expect(r).toMatchObject({ ok: false, code: "validation" });
    expect(h.chamadas).toEqual([]);
  });
});

describe("createCoupon: as outras recusas que também são anteriores à rede", () => {
  it("nenhum desconto informado → 400 sem rede (senão nasceria desconto de zero)", async () => {
    const r = await createCoupon(payload({ percentOff: null, amountOffCents: null }));
    expect(r).toMatchObject({ ok: false, code: "validation" });
    expect(h.chamadas).toEqual([]);
  });

  it("código com caractere fora de A-Z0-9 → 400 sem rede", async () => {
    const r = await createCoupon(payload({ code: "PROMO-2026" }));
    expect(r).toMatchObject({ ok: false, code: "validation" });
    expect(h.chamadas).toEqual([]);
  });

  it("percentual fracionário → 400 sem rede", async () => {
    const r = await createCoupon(payload({ percentOff: 33.33 }));
    expect(r).toMatchObject({ ok: false, code: "validation" });
    expect(h.chamadas).toEqual([]);
  });

  it("input que não é objeto → 400 sem rede (a action recebe `unknown`)", async () => {
    const r = await createCoupon("não sou um cupom");
    expect(r).toMatchObject({ ok: false, code: "validation" });
    expect(h.chamadas).toEqual([]);
  });

  it("redeemBy no PASSADO → 422 sem rede", async () => {
    const ontem = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const r = await createCoupon(payload({ redeemBy: ontem }));
    expect(r).toMatchObject({ ok: false, code: "unprocessable" });
    expect(h.chamadas).toEqual([]);
  });

  it("carimbo fora da janela do passado → 422 sem rede (idempotência já venceu)", async () => {
    const velho = new Date(Date.now() - 30 * 60 * 60 * 1000).toISOString();
    const r = await createCoupon(payload({ criadoEm: velho }));
    expect(r).toMatchObject({ ok: false, code: "unprocessable" });
    expect(h.chamadas).toEqual([]);
  });

  it("⚠️ carimbo de 2h atrás também é 422 — a janela agora é de 1h, não de 24h", async () => {
    // O caso que a janela simétrica de 24h deixava passar: dentro da retenção da
    // chave no Stripe, mas longe demais para ainda ser "o mesmo clique". Validar
    // até o limite da retenção autorizava justamente o reenvio que a checagem
    // existe para barrar.
    const duasHoras = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const r = await createCoupon(payload({ criadoEm: duasHoras }));
    expect(r).toMatchObject({ ok: false, code: "unprocessable" });
    expect(h.chamadas).toEqual([]);
  });

  it("⚠️ relógio adiantado meia hora → 422 sem rede (o futuro só tolera skew)", async () => {
    const adiantado = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const r = await createCoupon(payload({ criadoEm: adiantado }));
    expect(r).toMatchObject({ ok: false, code: "unprocessable" });
    expect(h.chamadas).toEqual([]);
  });

  it("cursor com texto livre → 400 sem rede (ele vai para o metadata da trilha)", async () => {
    const r = await listCoupons({ cursor: "promo_1 ; DROP" });
    expect(r).toMatchObject({ ok: false, code: "validation" });
    expect(h.chamadas).toEqual([]);
    expect(h.auditoria).toEqual([]);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * ACCEPTANCE CRITERION 3 — código duplicado → 409 em PORTUGUÊS
 * ══════════════════════════════════════════════════════════════════════════ */

describe("createCoupon: promotion code duplicado", () => {
  it("pré-checagem acha o código → 409, e a criação NEM É TENTADA", async () => {
    h.handlers.set("promotionCodes.list", async () => pagina([codigoFalso()]));

    const r = await createCoupon(payload());

    expect(r).toMatchObject({ ok: false, code: "conflict" });
    expect(chamadasDe("coupons.create")).toHaveLength(0);
    expect(chamadasDe("promotionCodes.create")).toHaveLength(0);
  });

  it("a mensagem é em português, cita o código, e NÃO vaza a string da API", async () => {
    h.handlers.set("promotionCodes.list", async () => pagina([codigoFalso()]));

    const r = await createCoupon(payload());
    if (r.ok) throw new Error("deveria ter recusado");

    expect(r.error).toContain("LANCAMENTO20");
    expect(r.error).toMatch(/já existe/i);
    expect(r.error).not.toContain(MENSAGEM_CRUA_DA_API);
    expect(r.error).not.toMatch(/[Tt]he promotion code/);
  });

  it("CORRIDA: pré-checagem vazia e o Stripe recusa por duplicado → 409 traduzido", async () => {
    // O caso que a pré-checagem NÃO cobre: outra confirmação criou o mesmo
    // código entre a leitura e a escrita. Se este ramo virasse 502, a pessoa
    // veria "o Stripe está fora" para um problema que ela resolve trocando uma
    // letra do código.
    h.handlers.set("promotionCodes.list", async () => pagina([]));
    h.handlers.set("coupons.create", async () => {
      throw erroStripe({ rawType: "invalid_request_error", code: "resource_already_exists" });
    });

    const r = await createCoupon(payload());
    if (r.ok) throw new Error("deveria ter recusado");

    expect(r.code).toBe("conflict");
    expect(r.error).toContain("LANCAMENTO20");
    expect(r.error).not.toContain(MENSAGEM_CRUA_DA_API);
  });

  it("a pré-checagem consulta pelo código NORMALIZADO em maiúsculas", async () => {
    h.handlers.set("promotionCodes.list", async () => pagina([codigoFalso()]));
    await createCoupon(payload({ code: " lancamento20 " }));
    expect(corpoDe("promotionCodes.list")).toMatchObject({ code: "LANCAMENTO20", limit: 1 });
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * CAMINHO FELIZ — metadata de origem, idempotência e trilha
 * ══════════════════════════════════════════════════════════════════════════ */

/** Programa o dublê para uma criação que dá certo. */
function armarCriacaoFeliz() {
  h.handlers.set("promotionCodes.list", async () => pagina([]));
  h.handlers.set("coupons.create", async () => cupomFalso({ id: "cpn_novo" }));
  h.handlers.set("promotionCodes.create", async () => ({
    id: "promo_novo",
    code: "LANCAMENTO20",
  }));
}

describe("createCoupon: o caminho que chega ao Stripe", () => {
  it("devolve os dois ids que a reconciliação precisa", async () => {
    armarCriacaoFeliz();
    const r = await createCoupon(payload());
    expect(r).toEqual({ ok: true, data: { couponId: "cpn_novo", promotionCode: "LANCAMENTO20" } });
  });

  it("o metadata de ORIGEM vai no Coupon E no Promotion Code (D51)", async () => {
    armarCriacaoFeliz();
    const carimbo = new Date().toISOString();
    await createCoupon(payload({ criadoEm: carimbo }));

    const esperado = { origem: "admin", adminUserId: h.adminUserId, criadoEm: carimbo };
    expect(corpoDe("coupons.create").metadata).toEqual(esperado);
    expect(corpoDe("promotionCodes.create").metadata).toEqual(esperado);
  });

  it("o vínculo usa a forma POLIMÓRFICA — a antiga foi removida da API", async () => {
    armarCriacaoFeliz();
    await createCoupon(payload());
    const corpo = corpoDe("promotionCodes.create");
    expect(corpo.promotion).toEqual({ type: "coupon", coupon: "cpn_novo" });
    expect(corpo).not.toHaveProperty("coupon");
  });

  it("as duas escritas levam idempotencyKey DERIVADA da mesma raiz (-c e -p)", async () => {
    armarCriacaoFeliz();
    await createCoupon(payload());

    const kc = opcoesDe("coupons.create").idempotencyKey as string;
    const kp = opcoesDe("promotionCodes.create").idempotencyKey as string;

    expect(kc).toMatch(/^admin-coupon-[0-9a-f]{32}-c$/);
    expect(kp).toBe(`${kc.slice(0, -2)}-p`);
  });

  it("MESMA confirmação (mesmo carimbo) → MESMA chave: retry não cria segundo cupom", async () => {
    const mesmoPayload = payload();

    armarCriacaoFeliz();
    await createCoupon(mesmoPayload);
    const primeira = opcoesDe("coupons.create").idempotencyKey;

    h.chamadas.length = 0;
    armarCriacaoFeliz();
    await createCoupon(mesmoPayload);
    const segunda = opcoesDe("coupons.create").idempotencyKey;

    expect(segunda).toBe(primeira);
  });

  it("confirmação NOVA (carimbo novo) → chave DIFERENTE: cupom novo é cupom novo", async () => {
    armarCriacaoFeliz();
    await createCoupon(payload({ criadoEm: new Date(Date.now() - 1000).toISOString() }));
    const primeira = opcoesDe("coupons.create").idempotencyKey;

    h.chamadas.length = 0;
    armarCriacaoFeliz();
    await createCoupon(payload({ criadoEm: new Date().toISOString() }));
    const segunda = opcoesDe("coupons.create").idempotencyKey;

    expect(segunda).not.toBe(primeira);
  });

  it("`currency` acompanha o valor fixo e NUNCA o percentual", async () => {
    armarCriacaoFeliz();
    await createCoupon(payload({ percentOff: null, amountOffCents: 5000 }));
    expect(corpoDe("coupons.create")).toMatchObject({ amount_off: 5000, currency: "brl" });
    expect(corpoDe("coupons.create")).not.toHaveProperty("percent_off");

    h.chamadas.length = 0;
    armarCriacaoFeliz();
    await createCoupon(payload({ percentOff: 20, amountOffCents: null }));
    expect(corpoDe("coupons.create")).toMatchObject({ percent_off: 20 });
    expect(corpoDe("coupons.create")).not.toHaveProperty("currency");
  });

  it("a trilha guarda o payload INTEIRO, mais o que o Stripe devolveu", async () => {
    armarCriacaoFeliz();
    const carimbo = new Date().toISOString();
    const prazo = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    await createCoupon(
      payload({
        percentOff: null,
        amountOffCents: 5000,
        duration: "repeating",
        durationInMonths: 3,
        maxRedemptions: 100,
        redeemBy: prazo,
        criadoEm: carimbo,
      }),
    );

    const linha = h.auditoria.find((a) => a.action === "coupon.created");
    expect(linha).toBeDefined();
    expect(linha?.adminUserId).toBe(h.adminUserId);
    // Toda chave do payload + os ids do Stripe + a chave de idempotência + o modo.
    expect(linha?.metadata).toMatchObject({
      couponId: "cpn_novo",
      promotionCode: "LANCAMENTO20",
      code: "LANCAMENTO20",
      percentOff: null,
      amountOffCents: 5000,
      duration: "repeating",
      durationInMonths: 3,
      maxRedemptions: 100,
      redeemBy: prazo,
      primeiraCompraApenas: true,
      criadoEm: carimbo,
      modo: "test",
    });
    expect((linha?.metadata as Record<string, unknown>).idempotencyKey).toMatch(
      /^admin-coupon-[0-9a-f]{32}$/,
    );
  });

  /**
   * Chave desconhecida no payload é DESCARTADA pelo Zod (o `z.object` não é
   * `.strict()`, então ela não vira 400 — é removida antes de qualquer uso).
   *
   * Vale por dois motivos. Segurança: o cliente não consegue contrabandear campo
   * nenhum para dentro do corpo que vai ao Stripe nem para o metadata da trilha.
   * E manutenção: é o que permite a este arquivo já mandar um campo que o schema
   * ainda não tem, sem quebrar hoje — ver a nota de acoplamento em `payload()`.
   */
  it("chave desconhecida no payload é descartada, não vira 400 nem chega ao Stripe", async () => {
    armarCriacaoFeliz();
    const r = await createCoupon(payload({ campoInventado: "x", metadata: { origem: "cliente" } }));

    expect(r.ok).toBe(true);
    expect(corpoDe("coupons.create")).not.toHaveProperty("campoInventado");
    expect(corpoDe("coupons.create").metadata).toEqual({
      origem: "admin",
      adminUserId: h.adminUserId,
      criadoEm: expect.any(String),
    });
  });

  /**
   * ⚠️ ERA O ACHADO 🔴 do gate `verificar-seguranca:full` (replay do B42), e
   * AGORA É A ASSERÇÃO DA CORREÇÃO — invertido, como o `it` anterior mandava.
   *
   * `createStripeCoupon` passou a mandar `restrictions.first_time_transaction`
   * SEMPRE, com o valor que veio do formulário. É a trava que o B42 provou ser
   * necessária: sem ela, quem já pagou (reassinatura, cliente antigo) resgata um
   * cupom pensado para atrair gente nova.
   *
   * ⚠️ A trava é IMUTÁVEL depois de criada — `PromotionCodeUpdateParams` do SDK
   * 22.x não tem `first_time_transaction`. Um cupom que nascer sem ela fica sem
   * ela para sempre, e é por isso que estes testes exercitam o corpo da REQUEST
   * e não um estado depois.
   */
  it("⚠️ B42: o Promotion Code nasce COM `restrictions.first_time_transaction`", async () => {
    armarCriacaoFeliz();
    await createCoupon(payload({ primeiraCompraApenas: true }));
    expect(corpoDe("promotionCodes.create").restrictions).toEqual({
      first_time_transaction: true,
    });
  });

  it("a escolha ABERTA também vai explícita — omitir deixaria o cupom ambíguo", async () => {
    armarCriacaoFeliz();
    await createCoupon(payload({ primeiraCompraApenas: false }));
    expect(corpoDe("promotionCodes.create").restrictions).toEqual({
      first_time_transaction: false,
    });
  });

  it("⚠️ sem a escolha no payload → 400 SEM rede: o silêncio não vira 'aberto'", async () => {
    const semTrava = payload();
    delete (semTrava as Record<string, unknown>).primeiraCompraApenas;

    const r = await createCoupon(semTrava);

    expect(r).toMatchObject({ ok: false, code: "validation" });
    expect(h.chamadas).toEqual([]);
  });

  it("⚠️ a trava entra na idempotencyKey — trocá-la é outro cupom, não o mesmo", async () => {
    // Sem isto, corrigir a escolha logo depois de errá-la (mesmo código, mesmo
    // desconto, mesmo carimbo) colidiria na MESMA chave, e o Stripe devolveria o
    // cupom ERRADO como se tivesse criado o certo — numa restrição permanente.
    const carimbo = new Date().toISOString();

    armarCriacaoFeliz();
    await createCoupon(payload({ criadoEm: carimbo, primeiraCompraApenas: true }));
    const restrito = opcoesDe("coupons.create").idempotencyKey;

    h.chamadas.length = 0;
    armarCriacaoFeliz();
    await createCoupon(payload({ criadoEm: carimbo, primeiraCompraApenas: false }));
    const aberto = opcoesDe("coupons.create").idempotencyKey;

    expect(aberto).not.toBe(restrito);
    expect(restrito).toMatch(/^admin-coupon-[0-9a-f]{32}-c$/);
  });

  it("a trilha guarda a trava — é ela que diz quem podia resgatar aquele cupom", async () => {
    armarCriacaoFeliz();
    await createCoupon(payload({ primeiraCompraApenas: true }));
    const meta = h.auditoria.find((a) => a.action === "coupon.created")?.metadata as Record<
      string,
      unknown
    >;
    expect(meta.primeiraCompraApenas).toBe(true);
  });

  /**
   * ⚠️ ACHADO 🟡 (mesmo gate) — `maxRedemptions` é opcional, e `null` significa
   * SEM TETO: nenhum `max_redemptions` é enviado, nem no Coupon nem no código.
   *
   * Continua sendo o comportamento QUANDO A TRAVA ESTÁ LIGADA, e as duas metades
   * do achado hoje estão fechadas. A primeira virou a D60: a trava de primeira
   * compra é campo obrigatório, sem default. A segunda foi o ajuste da D60: a
   * COMBINAÇÃO `primeiraCompraApenas: false` + sem teto passou a ser 400 (regra 3
   * do `superRefine`, `@repo/contracts/coupon`) — ver o `it` seguinte.
   *
   * Sobra este caso, que é escolha comercial legítima: cupom restrito a quem
   * nunca assinou e sem limite de vagas. A trava contém o replay sozinha (cada
   * cliente resgata no máximo uma vez, na vida) e a confirmação da etapa 2 diz em
   * português que não há teto.
   */
  it("maxRedemptions ausente cria cupom SEM teto de resgates (decisão, não lacuna)", async () => {
    armarCriacaoFeliz();
    await createCoupon(payload({ maxRedemptions: null, primeiraCompraApenas: true }));
    expect(corpoDe("coupons.create")).not.toHaveProperty("max_redemptions");
    expect(corpoDe("promotionCodes.create")).not.toHaveProperty("max_redemptions");
    // …mas a trava do B42 continua lá, que era a parte que dava replay.
    expect(corpoDe("promotionCodes.create")).toHaveProperty("restrictions");
  });

  /**
   * ⚠️ O AJUSTE DA D60, DO LADO DA ACTION — e o `expect(h.chamadas).toEqual([])`
   * é a metade que importa deste teste.
   *
   * Cupom ABERTO e sem teto é o B42 sem nenhum limite: resgatável para sempre,
   * por qualquer cliente, quantas vezes ele quiser. O Stripe aceitaria esse
   * Promotion Code de bom grado — é a única regra do contrato sem segunda linha
   * de defesa na API —, e `max_redemptions` NÃO é editável depois da criação, do
   * mesmo jeito que `restrictions`. Um cupom que nascer assim nasce errado para
   * sempre.
   *
   * Por isso a recusa é do Zod, na borda, e o espião prova que ela é ANTES da
   * rede: se um dia a regra sair do contrato e o Stripe passar a ser quem
   * recusa, `h.chamadas` deixa de estar vazio e este teste fica vermelho.
   */
  it("⚠️ aberto + sem teto → 400 SEM rede: o B42 sem limite não sai da borda", async () => {
    const r = await createCoupon(
      payload({ primeiraCompraApenas: false, maxRedemptions: null }),
    );

    expect(r).toMatchObject({ ok: false, code: "validation" });
    expect(h.chamadas).toEqual([]);
  });

  it("aberto COM teto continua criando — a regra é da COMBINAÇÃO, não do campo", async () => {
    // O contrapeso do teste acima: se alguém tornar o teto obrigatório sempre, é
    // este que cai — junto do caso restrito sem teto, dois `it` acima.
    armarCriacaoFeliz();
    const r = await createCoupon(
      payload({ primeiraCompraApenas: false, maxRedemptions: 50 }),
    );

    expect(r.ok).toBe(true);
    expect(corpoDe("promotionCodes.create").max_redemptions).toBe(50);
  });

  it("⚠️ `couponId` na trilha é a ÂNCORA da reconciliação — sem ele ela cega", async () => {
    armarCriacaoFeliz();
    await createCoupon(payload());
    const meta = h.auditoria.find((a) => a.action === "coupon.created")?.metadata as Record<
      string,
      unknown
    >;
    expect(meta.couponId).toBe("cpn_novo");
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * DESATIVAR — active=false no código, NUNCA delete no Coupon
 * ══════════════════════════════════════════════════════════════════════════ */

describe("deactivateCoupon", () => {
  it("seta active=false no PROMOTION CODE, pelo id interno", async () => {
    h.handlers.set("promotionCodes.list", async () => pagina([codigoFalso({ id: "promo_42" })]));
    h.handlers.set("promotionCodes.update", async () => ({ id: "promo_42", active: false }));

    const r = await deactivateCoupon({ promotionCode: "LANCAMENTO20" });

    expect(r).toEqual({ ok: true, data: null });
    expect(chamadasDe("promotionCodes.update")[0]?.args[0]).toBe("promo_42");
    expect(chamadasDe("promotionCodes.update")[0]?.args[1]).toEqual({ active: false });
  });

  it("⚠️ NUNCA chama delete no Coupon — quem já resgatou mantém o desconto", async () => {
    h.handlers.set("promotionCodes.list", async () => pagina([codigoFalso()]));
    h.handlers.set("promotionCodes.update", async () => ({ id: "promo_1", active: false }));

    await deactivateCoupon({ promotionCode: "LANCAMENTO20" });

    expect(chamadasDe("coupons.del")).toHaveLength(0);
    expect(chamadasDe("coupons.update")).toHaveLength(0);
    // E nenhum método do recurso `coupons` foi tocado, de forma nenhuma.
    expect(h.chamadas.filter((c) => c.metodo.startsWith("coupons."))).toEqual([]);
  });

  it("código inexistente → 404, e NADA é escrito", async () => {
    h.handlers.set("promotionCodes.list", async () => pagina([]));
    const r = await deactivateCoupon({ promotionCode: "NAOEXISTE" });
    expect(r).toMatchObject({ ok: false, code: "not_found" });
    expect(chamadasDe("promotionCodes.update")).toHaveLength(0);
    expect(h.auditoria).toEqual([]);
  });

  it("já inativo → 422, e NADA é escrito (clicar duas vezes não mente)", async () => {
    h.handlers.set("promotionCodes.list", async () => pagina([codigoFalso({ active: false })]));
    const r = await deactivateCoupon({ promotionCode: "LANCAMENTO20" });
    expect(r).toMatchObject({ ok: false, code: "unprocessable" });
    expect(chamadasDe("promotionCodes.update")).toHaveLength(0);
    expect(h.auditoria).toEqual([]);
  });

  it("código malformado → 400 SEM rede", async () => {
    const r = await deactivateCoupon({ promotionCode: "" });
    expect(r).toMatchObject({ ok: false, code: "validation" });
    expect(h.chamadas).toEqual([]);
  });

  it("a trilha guarda o ESTADO do cupom no momento da desativação", async () => {
    h.handlers.set("promotionCodes.list", async () =>
      pagina([
        codigoFalso({
          id: "promo_42",
          times_redeemed: 7,
          max_redemptions: 100,
          expires_at: 1_800_000_000,
        }),
      ]),
    );
    h.handlers.set("promotionCodes.update", async () => ({ id: "promo_42", active: false }));

    await deactivateCoupon({ promotionCode: "LANCAMENTO20" });

    const linha = h.auditoria.find((a) => a.action === "coupon.deactivated");
    expect(linha?.adminUserId).toBe(h.adminUserId);
    expect(linha?.metadata).toMatchObject({
      promotionCode: "LANCAMENTO20",
      promotionCodeId: "promo_42",
      couponId: "cpn_1",
      resgatesNoMomento: 7,
      maxResgates: 100,
      modo: "test",
    });
    // desconto e duração estruturados — o que a investigação futura vai querer.
    expect((linha?.metadata as Record<string, unknown>).desconto).toEqual({
      tipo: "percentual",
      percentOff: 20,
    });
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * LISTAR — modo da chave, auditoria antes do dado, cursor
 * ══════════════════════════════════════════════════════════════════════════ */

describe("listCoupons", () => {
  it("devolve o MODO junto da lista, no mesmo payload", async () => {
    h.handlers.set("promotionCodes.list", async () => pagina([codigoFalso()]));
    const r = await listCoupons({});
    if (!r.ok) throw new Error("deveria ter listado");
    expect(r.data.modo).toBe("test");
    expect(r.data.rows).toHaveLength(1);
  });

  it("⚠️ audita ANTES de consultar o Stripe: auditoria falhou ⇒ Stripe nem foi tocado", async () => {
    h.falhaAuditoria = new Error("banco fora");
    h.handlers.set("promotionCodes.list", async () => pagina([codigoFalso()]));

    const r = await listCoupons({});

    expect(r.ok).toBe(false);
    expect(h.chamadas).toEqual([]);
  });

  it("toda leitura carrega o `expand` do cupom — sem ele a linha não monta", async () => {
    h.handlers.set("promotionCodes.list", async () => pagina([codigoFalso()]));
    await listCoupons({});
    expect(corpoDe("promotionCodes.list").expand).toEqual(["data.promotion.coupon"]);
  });

  it("nextCursor é o id do ÚLTIMO item, e só quando há mais página", async () => {
    h.handlers.set("promotionCodes.list", async () =>
      pagina([codigoFalso({ id: "promo_a" }), codigoFalso({ id: "promo_b" })], true),
    );
    const r = await listCoupons({});
    if (!r.ok) throw new Error("deveria ter listado");
    expect(r.data.hasMore).toBe(true);
    expect(r.data.nextCursor).toBe("promo_b");
  });

  it("sem próxima página, nextCursor é null", async () => {
    h.handlers.set("promotionCodes.list", async () => pagina([codigoFalso()], false));
    const r = await listCoupons({});
    if (!r.ok) throw new Error("deveria ter listado");
    expect(r.data.nextCursor).toBeNull();
  });

  it("o cursor recebido vira `starting_after` — paginação por cursor, não por página", async () => {
    h.handlers.set("promotionCodes.list", async () => pagina([]));
    await listCoupons({ cursor: "promo_b" });
    expect(corpoDe("promotionCodes.list")).toMatchObject({ starting_after: "promo_b" });
  });

  it("cupom criado FORA do painel é marcado como origem 'externo'", async () => {
    h.handlers.set("promotionCodes.list", async () =>
      pagina([codigoFalso({ code: "FUNDADOR", coupon: { id: "cpn_fundador", metadata: {} } })]),
    );
    const r = await listCoupons({});
    if (!r.ok) throw new Error("deveria ter listado");
    expect(r.data.rows[0]?.origem).toBe("externo");
  });

  it("cupom com metadata de origem do painel é marcado como 'admin'", async () => {
    h.handlers.set("promotionCodes.list", async () =>
      pagina([codigoFalso({ coupon: { metadata: { origem: "admin", criadoEm: "2026-08-08T10:00:00.000Z" } } })]),
    );
    const r = await listCoupons({});
    if (!r.ok) throw new Error("deveria ter listado");
    expect(r.data.rows[0]?.origem).toBe("admin");
    expect(r.data.rows[0]?.criadoEm).toBe("2026-08-08T10:00:00.000Z");
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * RECONCILIAÇÃO — o cruzamento que sustenta D51
 * ══════════════════════════════════════════════════════════════════════════ */

describe("listOrphanCoupons", () => {
  it("audita a abertura da reconciliação em ação PRÓPRIA", async () => {
    h.handlers.set("promotionCodes.list", async () => pagina([]));
    await listOrphanCoupons();
    expect(h.auditoria.map((a) => a.action)).toContain("coupons.reconciliation_viewed");
  });

  it("só olha para origem 'admin' — o FUNDADOR do script não é órfão", async () => {
    h.handlers.set("promotionCodes.list", async () =>
      pagina([codigoFalso({ code: "FUNDADOR", coupon: { id: "cpn_fundador", metadata: {} } })]),
    );
    const r = await listOrphanCoupons();
    if (!r.ok) throw new Error("deveria ter listado");
    expect(r.data.orfaos).toEqual([]);
  });

  it("cupom do painel COM linha na trilha não é órfão", async () => {
    h.idsComTrilha = new Set(["cpn_com_trilha"]);
    h.handlers.set("promotionCodes.list", async () =>
      pagina([codigoFalso({ coupon: { id: "cpn_com_trilha", metadata: { origem: "admin" } } })]),
    );
    const r = await listOrphanCoupons();
    if (!r.ok) throw new Error("deveria ter listado");
    expect(r.data.orfaos).toEqual([]);
  });

  it("o cruzamento é por couponId, e NÃO pelo código (que pode ser reaproveitado)", async () => {
    // Mesmo código visível, cupons diferentes: um tem trilha, o outro não. Se o
    // cruzamento fosse por código, o segundo se esconderia atrás do primeiro.
    h.idsComTrilha = new Set(["cpn_antigo"]);
    h.handlers.set("promotionCodes.list", async () =>
      pagina([
        codigoFalso({ id: "promo_1", coupon: { id: "cpn_antigo", metadata: { origem: "admin" } } }),
        codigoFalso({ id: "promo_2", coupon: { id: "cpn_novo", metadata: { origem: "admin" } } }),
      ]),
    );

    const r = await listOrphanCoupons();
    if (!r.ok) throw new Error("deveria ter listado");
    expect(r.data.orfaos.map((o) => o.couponId)).toEqual(["cpn_novo"]);
  });

  it("varredura que termina sozinha marca `varreduraCompleta: true`", async () => {
    h.handlers.set("promotionCodes.list", async () => pagina([], false));
    const r = await listOrphanCoupons();
    if (!r.ok) throw new Error("deveria ter listado");
    expect(r.data.varreduraCompleta).toBe(true);
  });

  it("⚠️ teto de páginas atingido → `varreduraCompleta: false` (lista vazia NÃO é 'não há órfãos')", async () => {
    let n = 0;
    h.handlers.set("promotionCodes.list", async () =>
      pagina([codigoFalso({ id: `promo_${++n}`, coupon: { id: `cpn_${n}`, metadata: {} } })], true),
    );

    const r = await listOrphanCoupons();
    if (!r.ok) throw new Error("deveria ter listado");

    expect(r.data.varreduraCompleta).toBe(false);
    /*
     * O teto é 5 páginas de 100 (`RECONCILIACAO_PAGE_SIZE`), e não mais 25 de
     * 20: mesma cobertura de 500 registros por cinco vezes menos requests numa
     * cota que o checkout do cliente divide com o painel. Sem teto nenhum isto
     * seria um laço infinito.
     */
    expect(chamadasDe("promotionCodes.list")).toHaveLength(5);
    expect(corpoDe("promotionCodes.list")).toMatchObject({ limit: 100 });
  });
});
