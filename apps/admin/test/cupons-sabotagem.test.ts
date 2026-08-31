import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Redis } from "@upstash/redis";
import {
  ADMIN_COUPON_LIST_LIMIT,
  ADMIN_COUPON_WRITE_LIMIT,
  __setRedisClientForTest,
  rateLimit,
} from "@/lib/rate-limit";

/**
 * SABOTAGEM DOS CUPONS (Sprint 4) — GATE `testar-sistema:falhas`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ESTE ARQUIVO SABOTA, E POR QUE CADA UM
 *
 *   1. STRIPE FORA (rede/timeout) nas quatro actions — o caso alternativo
 *      "erro claro e tela não quebrada; sem cache de escrita".
 *   2. 429 DO STRIPE — traduzido, COM retry em leitura e SEM retry em escrita.
 *      Mais o rate limit NOSSO (`lib/rate-limit.ts`), que é outro caminho e dá
 *      outra mensagem.
 *   3. CREDENCIAL RECUSADA (`authentication_error`) — alerta explícito, não
 *      crash silencioso e não indistinguível de "o Stripe caiu".
 *   4. O ÓRFÃO DA D51 — o Stripe cria e a auditoria falha.
 *   8. UPSTASH FORA (31/08/2026) — a política fail-closed (escrita) × fail-open
 *      (leitura), e a propriedade que a troca do Map em memória por Redis
 *      existe para garantir: duas "instâncias" do cliente Upstash apontando
 *      para o MESMO backing store enxergam o MESMO balde (ver bloco no fim do
 *      arquivo, "SABOTAGEM 8").
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A CONTA STRIPE FALSA TEM ESTADO — e é isso que torna o item 4 uma PROVA
 *
 * O dublê não devolve respostas soltas: ele guarda os cupons criados numa
 * "conta" e os devolve nas listagens. E `readCouponCreationIds` deriva da MESMA
 * trilha que `recordAdminAudit` grava. Logo, o órfão do teste não é um objeto
 * colocado à mão para a reconciliação achar — ele é PRODUZIDO por uma
 * `createCoupon` real cuja auditoria falhou, e depois procurado por uma
 * `listOrphanCoupons` real. O cruzamento inteiro fica sob teste.
 *
 * ⚠️ Nenhuma chamada de rede, nenhum recurso criado em conta nenhuma, nenhum
 * banco tocado. `stripe` e os módulos de borda são dublados; `stripe-admin.ts`,
 * `rate-limit.ts` e as actions são os REAIS.
 */

/* ── Estado do dublê ──────────────────────────────────────────────────────── */

interface ChamadaStripe {
  metodo: string;
  args: unknown[];
}

interface CupomNaConta {
  id: string;
  metadata: Record<string, string>;
  percent_off: number | null;
  amount_off: number | null;
  currency: string | null;
  duration: string;
  duration_in_months: number | null;
  redeem_by: number | null;
}

interface CodigoNaConta {
  id: string;
  code: string;
  active: boolean;
  times_redeemed: number;
  max_redemptions: number | null;
  expires_at: number | null;
  /** `restrictions` do Stripe: `{}` num código criado sem a trava do B42. */
  restrictions: { first_time_transaction?: boolean };
  metadata: Record<string, string>;
  couponId: string;
}

const h = vi.hoisted(() => ({
  chamadas: [] as ChamadaStripe[],
  /** Falha programada por método: a sabotagem. `null` = método responde normal. */
  sabotagem: new Map<string, () => Error>(),
  /** A conta Stripe falsa, com estado. */
  cupons: [] as CupomNaConta[],
  codigos: [] as CodigoNaConta[],
  /** A `AdminAuditLog` falsa. */
  auditoria: [] as { adminUserId: string; action: string; metadata?: unknown }[],
  falhaAuditoria: null as Error | null,
  adminUserId: "adm_0",
  seq: 0,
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

/**
 * A leitura da trilha DERIVA da auditoria gravada — não é uma lista fixa.
 *
 * É o que fecha o laço: se `createCoupon` não conseguir gravar a linha, o
 * `couponId` não entra aqui, e a reconciliação tem que descobrir sozinha.
 */
vi.mock("@/lib/business-data-access", () => ({
  readCouponCreationIds: async () => {
    const ids = new Set<string>();
    for (const linha of h.auditoria) {
      if (linha.action !== "coupon.created") continue;
      const meta = linha.metadata as Record<string, unknown> | undefined;
      if (typeof meta?.couponId === "string") ids.add(meta.couponId);
    }
    return ids;
  },
}));

vi.mock("stripe", () => {
  function espiao(metodo: string, corpo: (args: unknown[]) => unknown) {
    return async (...args: unknown[]) => {
      h.chamadas.push({ metodo, args });
      const falha = h.sabotagem.get(metodo);
      if (falha) throw falha();
      return corpo(args);
    };
  }

  const paraSaida = (c: CodigoNaConta) => {
    const cupom = h.cupons.find((x) => x.id === c.couponId);
    return {
      id: c.id,
      code: c.code,
      active: c.active,
      times_redeemed: c.times_redeemed,
      max_redemptions: c.max_redemptions,
      expires_at: c.expires_at,
      restrictions: c.restrictions,
      metadata: c.metadata,
      promotion: { type: "coupon", coupon: cupom },
    };
  };

  class FakeStripe {
    prices = { list: espiao("prices.list", () => ({ data: [] })) };
    coupons = {
      create: espiao("coupons.create", (args) => {
        const corpo = args[0] as Record<string, unknown>;
        const novo: CupomNaConta = {
          id: `cpn_${++h.seq}`,
          metadata: (corpo.metadata as Record<string, string>) ?? {},
          percent_off: (corpo.percent_off as number) ?? null,
          amount_off: (corpo.amount_off as number) ?? null,
          currency: (corpo.currency as string) ?? null,
          duration: (corpo.duration as string) ?? "once",
          duration_in_months: (corpo.duration_in_months as number) ?? null,
          redeem_by: (corpo.redeem_by as number) ?? null,
        };
        h.cupons.push(novo);
        return novo;
      }),
      /*
       * O SEGUNDO lado da reconciliação: `listStripeCouponsByOrigin` também varre
       * `coupons.list` para achar o Coupon que nasceu SEM promotion code (a
       * criação parcial). Pagina sobre a mesma "conta" com estado, para que o
       * órfão do teste continue sendo PRODUZIDO por uma criação real e não
       * plantado à mão.
       */
      list: espiao("coupons.list", (args) => {
        const q = (args[0] ?? {}) as { starting_after?: string; limit?: number };
        let lista = h.cupons;
        if (q.starting_after) {
          const i = lista.findIndex((c) => c.id === q.starting_after);
          lista = i >= 0 ? lista.slice(i + 1) : lista;
        }
        const limite = q.limit ?? 10;
        const pagina = lista.slice(0, limite);
        return { object: "list", data: pagina, has_more: lista.length > limite };
      }),
      del: espiao("coupons.del", () => ({ deleted: true })),
    };
    promotionCodes = {
      list: espiao("promotionCodes.list", (args) => {
        const q = (args[0] ?? {}) as { code?: string; starting_after?: string; limit?: number };
        let lista = h.codigos;
        if (q.code) {
          lista = lista.filter((c) => c.code.toUpperCase() === q.code!.toUpperCase());
        }
        if (q.starting_after) {
          const i = lista.findIndex((c) => c.id === q.starting_after);
          lista = i >= 0 ? lista.slice(i + 1) : lista;
        }
        const limite = q.limit ?? 20;
        const pagina = lista.slice(0, limite);
        return { object: "list", data: pagina.map(paraSaida), has_more: lista.length > limite };
      }),
      create: espiao("promotionCodes.create", (args) => {
        const corpo = args[0] as Record<string, unknown>;
        const promocao = corpo.promotion as { coupon: string };
        const novo: CodigoNaConta = {
          id: `promo_${++h.seq}`,
          code: corpo.code as string,
          active: true,
          times_redeemed: 0,
          max_redemptions: (corpo.max_redemptions as number) ?? null,
          expires_at: (corpo.expires_at as number) ?? null,
          restrictions: (corpo.restrictions as { first_time_transaction?: boolean }) ?? {},
          metadata: (corpo.metadata as Record<string, string>) ?? {},
          couponId: promocao.coupon,
        };
        h.codigos.push(novo);
        return { id: novo.id, code: novo.code };
      }),
      update: espiao("promotionCodes.update", (args) => {
        const alvo = h.codigos.find((c) => c.id === args[0]);
        if (alvo) alvo.active = false;
        return { id: alvo?.id, active: false };
      }),
    };
  }
  return { default: FakeStripe };
});

const { createCoupon, deactivateCoupon, listCoupons, listOrphanCoupons } = await import(
  "@/lib/actions/coupons"
);

/* ── Falhas do SDK, na forma que `classificarErroStripe` lê ───────────────── */

/** O texto em inglês que NÃO pode chegar à tela em nenhum dos cenários. */
const TEXTO_CRU_DA_API =
  "Request failed: connect ETIMEDOUT api.stripe.com:443 (request-id req_abc123)";

const quedaDeRede = () => {
  const e = new Error(TEXTO_CRU_DA_API);
  Object.assign(e, { type: "StripeConnectionError" });
  return e;
};

const timeoutDoSdk = () => {
  const e = new Error(TEXTO_CRU_DA_API);
  Object.assign(e, { rawType: "api_error", statusCode: 500 });
  return e;
};

const rateLimitDoStripe = () => {
  const e = new Error("Too many requests. Please retry after a moment.");
  Object.assign(e, { rawType: "rate_limit_error", statusCode: 429 });
  return e;
};

const credencialRecusada = () => {
  const e = new Error("Invalid API Key provided: rk_test_***********xyz");
  Object.assign(e, { rawType: "authentication_error", statusCode: 401 });
  return e;
};

/* ── Utilitários ──────────────────────────────────────────────────────────── */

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

/**
 * Roda com relógio falso só para `setTimeout`, para não esperar o backoff real
 * (300ms + 1200ms por leitura sabotada). `Date` continua REAL — o rate-limit e a
 * janela do carimbo dependem dele.
 */
async function semEsperarOBackoff<T>(fn: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  try {
    const promessa = fn();
    await vi.advanceTimersByTimeAsync(10_000);
    return await promessa;
  } finally {
    vi.useRealTimers();
  }
}

let logErro: ReturnType<typeof vi.spyOn>;
let logAviso: ReturnType<typeof vi.spyOn>;

/**
 * Serializa um argumento de log do jeito que o `console.error` do Node serializa:
 * percorrendo a CADEIA DE `cause`.
 *
 * ⚠️ Não é detalhe de conveniência. `comoErroDoAdmin` embrulha o erro do SDK num
 * `StripeAdminError` cuja `message` é nossa ("Falha ao ler a lista de cupons") e
 * cujo `cause` guarda o original — que é o único lugar onde sobrevivem o
 * `ETIMEDOUT` e o `request-id` que alguém vai usar para abrir chamado na Stripe.
 * Um serializador que parasse na mensagem do topo faria o teste de "o erro
 * original vai inteiro para o log" passar a mentir: ele mediria o embrulho.
 */
function textoDe(valor: unknown, profundidade = 0): string {
  if (typeof valor === "string") return valor;
  if (profundidade > 4) return "…";
  if (valor instanceof Error) {
    const causa = (valor as { cause?: unknown }).cause;
    const cauda = causa === undefined ? "" : ` [cause] ${textoDe(causa, profundidade + 1)}`;
    return `${valor.name}: ${valor.message}${cauda}`;
  }
  if (valor !== null && typeof valor === "object") {
    return Object.entries(valor as Record<string, unknown>)
      .map(([k, v]) => `${k}=${textoDe(v, profundidade + 1)}`)
      .join(" ");
  }
  return String(valor);
}

/** Tudo que foi para o log do servidor, concatenado — para procurar por termo. */
function logCompleto(): string {
  return [...logErro.mock.calls, ...logAviso.mock.calls]
    .map((args) => args.map((a) => textoDe(a)).join(" "))
    .join("\n");
}

let seq = 0;
beforeEach(() => {
  h.chamadas.length = 0;
  h.sabotagem.clear();
  h.cupons.length = 0;
  h.codigos.length = 0;
  h.auditoria.length = 0;
  h.falhaAuditoria = null;
  h.seq = 0;
  // Chave nova do rate-limit real a cada teste (a menos que o teste queira o teto).
  h.adminUserId = `sab_${++seq}`;
  logErro = vi.spyOn(console, "error").mockImplementation(() => {});
  logAviso = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

/* ══════════════════════════════════════════════════════════════════════════
 * SABOTAGEM 1 — O STRIPE ESTÁ FORA
 * ══════════════════════════════════════════════════════════════════════════ */

describe("Stripe fora: as quatro actions", () => {
  it("listCoupons: erro traduzido, sem vazar a string do SDK", async () => {
    h.sabotagem.set("promotionCodes.list", quedaDeRede);

    const r = await semEsperarOBackoff(() => listCoupons({}));

    if (r.ok) throw new Error("deveria ter falhado");
    expect(r.error).not.toContain(TEXTO_CRU_DA_API);
    expect(r.error).not.toMatch(/ETIMEDOUT|api\.stripe\.com|req_/);
    expect(r.error).toMatch(/[çãáéêõ]/); // é português, não a mensagem do SDK
  });

  it("createCoupon: 502 e NADA foi criado na conta", async () => {
    h.sabotagem.set("promotionCodes.list", quedaDeRede);

    const r = await semEsperarOBackoff(() => createCoupon(payload()));

    expect(r).toMatchObject({ ok: false, code: "bad_gateway" });
    expect(h.cupons).toEqual([]);
    expect(h.codigos).toEqual([]);
    expect(h.auditoria).toEqual([]);
  });

  it("createCoupon: a queda na ESCRITA também deixa a conta intocada", async () => {
    h.sabotagem.set("coupons.create", timeoutDoSdk);

    const r = await semEsperarOBackoff(() => createCoupon(payload()));

    expect(r).toMatchObject({ ok: false, code: "bad_gateway" });
    expect(h.cupons).toEqual([]);
    expect(h.codigos).toEqual([]);
  });

  it("createCoupon: a mensagem diz o que a pessoa deve FAZER, não o que quebrou", async () => {
    h.sabotagem.set("coupons.create", timeoutDoSdk);
    const r = await semEsperarOBackoff(() => createCoupon(payload()));
    if (r.ok) throw new Error("deveria ter falhado");
    expect(r.error).toMatch(/confira a lista/i);
  });

  it("deactivateCoupon: 502, e o cupom continua ATIVO (nada foi alterado)", async () => {
    h.cupons.push({
      id: "cpn_1",
      metadata: { origem: "admin" },
      percent_off: 20,
      amount_off: null,
      currency: null,
      duration: "once",
      duration_in_months: null,
      redeem_by: null,
    });
    h.codigos.push({
      id: "promo_1",
      code: "LANCAMENTO20",
      active: true,
      times_redeemed: 0,
      max_redemptions: null,
      expires_at: null,
      restrictions: {},
      metadata: { origem: "admin" },
      couponId: "cpn_1",
    });
    h.sabotagem.set("promotionCodes.update", quedaDeRede);

    const r = await semEsperarOBackoff(() =>
      deactivateCoupon({ promotionCode: "LANCAMENTO20" }),
    );

    expect(r).toMatchObject({ ok: false, code: "bad_gateway" });
    expect(h.codigos[0]?.active).toBe(true);
    expect(r.ok === false && r.error).toMatch(/nada foi alterado/i);
  });

  it("listOrphanCoupons: falha traduzida, sem vazar a string do SDK", async () => {
    h.sabotagem.set("promotionCodes.list", quedaDeRede);

    const r = await semEsperarOBackoff(() => listOrphanCoupons());

    if (r.ok) throw new Error("deveria ter falhado");
    expect(r.error).not.toContain(TEXTO_CRU_DA_API);
    expect(r.error).toMatch(/órfãos|tente de novo/i);
  });

  it("o erro ORIGINAL vai INTEIRO para o log do servidor (é lá que ele serve)", async () => {
    h.sabotagem.set("promotionCodes.list", quedaDeRede);
    await semEsperarOBackoff(() => listCoupons({}));
    expect(logCompleto()).toContain("ETIMEDOUT");
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * A RÉGUA DO CÓDIGO DE ERRO — 502 é deles, 500 é nosso
 * ══════════════════════════════════════════════════════════════════════════
 *
 * As quatro actions usavam os dois códigos para a MESMA causa (502 na criação e
 * na desativação, 500 na listagem e na reconciliação), o que fazia o código
 * dizer qual função quebrou em vez de o que quebrou. Agora quem decide é o TIPO
 * do erro, não o call-site.
 *
 * ⚠️ DIVERGÊNCIA CONSCIENTE com a `api_spec`, que lista 500 em `listCoupons`,
 * `deactivateCoupon` e `listOrphanCoupons`. Estes testes travam o código, e a
 * SPEC é conciliada pelo `docs-writer` no fechamento do sprint.
 */
describe("502 quando o Stripe falha, 500 quando falhamos nós", () => {
  it.each<[string, () => Promise<{ ok: boolean }>]>([
    ["listCoupons", () => listCoupons({})],
    ["listOrphanCoupons", () => listOrphanCoupons()],
  ])("%s: Stripe fora → 502 (bad_gateway), não 500", async (_rotulo, acao) => {
    h.sabotagem.set("promotionCodes.list", quedaDeRede);
    const r = await semEsperarOBackoff(acao);
    expect(r).toMatchObject({ ok: false, code: "bad_gateway" });
  });

  it("createCoupon e deactivateCoupon continuam em 502 — as quatro batem", async () => {
    h.sabotagem.set("promotionCodes.list", quedaDeRede);
    const criar = await semEsperarOBackoff(() => createCoupon(payload()));
    expect(criar).toMatchObject({ ok: false, code: "bad_gateway" });

    h.adminUserId = "sab_regua_desativar";
    const desativar = await semEsperarOBackoff(() =>
      deactivateCoupon({ promotionCode: "LANCAMENTO20" }),
    );
    expect(desativar).toMatchObject({ ok: false, code: "bad_gateway" });
  });

  it("⚠️ a AUDITORIA falhando é falha NOSSA → 500 (internal), Stripe intocado", async () => {
    // O outro lado da régua: `internal` fica reservado para o nosso lado. Se a
    // auditoria (que roda ANTES da leitura) virasse 502, o código de erro
    // mandaria procurar defeito no Stripe para um banco fora do ar.
    h.falhaAuditoria = new Error("connection terminated unexpectedly");
    const r = await listCoupons({});
    expect(r).toMatchObject({ ok: false, code: "internal" });
    expect(h.chamadas).toEqual([]);
  });

  it("na reconciliação a régua é a mesma: trilha fora → 500", async () => {
    h.falhaAuditoria = new Error("connection terminated unexpectedly");
    const r = await listOrphanCoupons();
    expect(r).toMatchObject({ ok: false, code: "internal" });
  });

  /**
   * `idempotency_error` tem ramo PRÓPRIO, e não cai no genérico.
   *
   * Dois submits concorrentes da mesma confirmação fazem o Stripe recusar o
   * segundo — e o desfecho provável é que o PRIMEIRO deu certo. Um "não foi
   * possível criar" ali convida a pessoa a repetir; com carimbo novo, o retry
   * vira um segundo desconto ativo.
   */
  it("⚠️ submit duplo (idempotency_error) NÃO diz 'não foi possível criar'", async () => {
    const chaveEmVoo = () => {
      const e = new Error("Keys for idempotent requests can only be used with the same parameters.");
      Object.assign(e, { rawType: "idempotency_error", statusCode: 409 });
      return e;
    };
    h.sabotagem.set("coupons.create", chaveEmVoo);

    const r = await semEsperarOBackoff(() => createCoupon(payload()));

    if (r.ok) throw new Error("deveria ter recusado");
    expect(r.code).toBe("conflict");
    expect(r.error).toMatch(/já foi enviada/i);
    expect(r.error).toMatch(/NÃO repita/);
    expect(r.error).not.toMatch(/não foi possível criar/i);
    // E não vaza a mensagem do SDK.
    expect(r.error).not.toMatch(/idempotent requests/);
  });

  it("submit duplo é UMA tentativa — não se repete uma escrita em voo", async () => {
    const chaveEmVoo = () => {
      const e = new Error("Keys for idempotent requests can only be used with the same parameters.");
      Object.assign(e, { rawType: "idempotency_error", statusCode: 409 });
      return e;
    };
    h.sabotagem.set("coupons.create", chaveEmVoo);

    await semEsperarOBackoff(() => createCoupon(payload()));

    expect(chamadasDe("coupons.create")).toHaveLength(1);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * A TRAVA DO B42, PONTA A PONTA NA CONTA COM ESTADO
 * ══════════════════════════════════════════════════════════════════════════ */

describe("B42: a restrição de primeira compra chega à conta", () => {
  it("o promotion code criado carrega `restrictions.first_time_transaction`", async () => {
    await createCoupon(payload({ primeiraCompraApenas: true }));
    const corpo = chamadasDe("promotionCodes.create")[0]?.args[0] as Record<string, unknown>;
    expect(corpo.restrictions).toEqual({ first_time_transaction: true });
  });

  it("⚠️ a listagem LÊ a trava de volta — não é suposição nossa", async () => {
    // Um código criado por fora do painel (sem `restrictions`) precisa aparecer
    // como `false`, que é a verdade sobre ele. Se a tela supusesse `true`, a
    // frase da confirmação mentiria justamente sobre quem pode gastar dinheiro.
    h.cupons.push({
      id: "cpn_antigo",
      metadata: {},
      percent_off: 20,
      amount_off: null,
      currency: null,
      duration: "once",
      duration_in_months: null,
      redeem_by: null,
    });
    h.codigos.push({
      id: "promo_antigo",
      code: "ANTIGO",
      active: true,
      times_redeemed: 0,
      max_redemptions: null,
      expires_at: null,
      restrictions: {},
      metadata: {},
      couponId: "cpn_antigo",
    });

    const r = await listCoupons({});
    if (!r.ok) throw new Error("deveria ter listado");
    expect(r.data.rows[0]?.primeiraCompraApenas).toBe(false);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * SABOTAGEM 2 — 429: O DO STRIPE E O NOSSO
 * ══════════════════════════════════════════════════════════════════════════ */

describe("429 do Stripe", () => {
  it("é traduzido e sai como rate_limit, não como 502 genérico", async () => {
    h.sabotagem.set("promotionCodes.list", rateLimitDoStripe);

    const r = await semEsperarOBackoff(() => listCoupons({}));

    expect(r).toMatchObject({ ok: false, code: "rate_limit" });
    if (r.ok) throw new Error("impossível");
    expect(r.error).toMatch(/diminuir o ritmo/i);
    expect(r.error).not.toMatch(/Too many requests/);
  });

  it("⚠️ LEITURA tem retry: três tentativas antes de desistir", async () => {
    h.sabotagem.set("promotionCodes.list", rateLimitDoStripe);

    await semEsperarOBackoff(() => listCoupons({}));

    expect(chamadasDe("promotionCodes.list")).toHaveLength(3);
  });

  it("⚠️ ESCRITA não tem retry: UMA tentativa, e só", async () => {
    // Reenviar um POST /v1/coupons às cegas cria um SEGUNDO desconto ativo. O
    // que protege a escrita é a idempotencyKey, não a insistência.
    h.sabotagem.set("coupons.create", rateLimitDoStripe);

    await semEsperarOBackoff(() => createCoupon(payload()));

    expect(chamadasDe("coupons.create")).toHaveLength(1);
    expect(h.cupons).toEqual([]);
  });

  it("⚠️ a desativação também é escrita: UMA tentativa", async () => {
    h.cupons.push({
      id: "cpn_1",
      metadata: {},
      percent_off: 20,
      amount_off: null,
      currency: null,
      duration: "once",
      duration_in_months: null,
      redeem_by: null,
    });
    h.codigos.push({
      id: "promo_1",
      code: "LANCAMENTO20",
      active: true,
      times_redeemed: 0,
      max_redemptions: null,
      expires_at: null,
      restrictions: {},
      metadata: {},
      couponId: "cpn_1",
    });
    h.sabotagem.set("promotionCodes.update", rateLimitDoStripe);

    await semEsperarOBackoff(() => deactivateCoupon({ promotionCode: "LANCAMENTO20" }));

    expect(chamadasDe("promotionCodes.update")).toHaveLength(1);
  });

  it("uma falha que NÃO passa sozinha (credencial) não é repetida", async () => {
    h.sabotagem.set("promotionCodes.list", credencialRecusada);

    await semEsperarOBackoff(() => listCoupons({}));

    expect(chamadasDe("promotionCodes.list")).toHaveLength(1);
  });

  it("a leitura se recupera sozinha quando a segunda tentativa passa", async () => {
    let n = 0;
    h.sabotagem.set("promotionCodes.list", () => {
      if (++n === 1) return rateLimitDoStripe();
      h.sabotagem.delete("promotionCodes.list");
      return rateLimitDoStripe();
    });
    // A 1ª e a 2ª falham; a 3ª já roda sem sabotagem.
    const r = await semEsperarOBackoff(() => listCoupons({}));
    expect(r.ok).toBe(true);
    expect(chamadasDe("promotionCodes.list")).toHaveLength(3);
  });
});

describe("o rate limit NOSSO — outro caminho, outra mensagem", () => {
  it("escrita: o 11º create em 5 min é barrado ANTES da rede", async () => {
    h.adminUserId = "sab_teto_escrita";

    // ADMIN_COUPON_WRITE_LIMIT = 10 em 5 min. As dez primeiras passam.
    for (let i = 0; i < 10; i++) {
      const r = await createCoupon(payload({ code: `PROMO${i}`, maxRedemptions: 1 }));
      expect(r.ok).toBe(true);
    }
    const chamadasAntes = h.chamadas.length;

    const barrada = await createCoupon(payload({ code: "PROMO99" }));

    expect(barrada).toMatchObject({ ok: false, code: "rate_limit" });
    expect(barrada.ok === false && barrada.error).toMatch(/muitas ações seguidas/i);
    // ⚠️ o teto do painel poupa a REDE: nenhuma chamada nova saiu.
    expect(h.chamadas).toHaveLength(chamadasAntes);
  });

  it("o teto é por ADMIN, não global: outro sócio não é afetado", async () => {
    h.adminUserId = "sab_teto_socio_a";
    for (let i = 0; i < 10; i++) {
      await createCoupon(payload({ code: `SOCIOA${i}` }));
    }
    expect(await createCoupon(payload({ code: "SOCIOAX" }))).toMatchObject({
      ok: false,
      code: "rate_limit",
    });

    h.adminUserId = "sab_teto_socio_b";
    expect(await createCoupon(payload({ code: "SOCIOB1" }))).toMatchObject({ ok: true });
  });

  /**
   * ⚠️ ACHADO (informativo) — criar e desativar têm BALDES SEPARADOS.
   *
   * O docblock de `ADMIN_COUPON_WRITE_LIMIT` (`lib/rate-limit.ts`) diz que o teto
   * de 10/5min "vale para criar E para desativar". Isso é verdade sobre o VALOR
   * da constante, e não sobre o balde: a chave é `cupom:${acao}:${adminUserId}`
   * (`lib/actions/coupons.ts:81`), então `criar` e `desativar` contam separado.
   *
   * Consequência prática: o teto real de ESCRITA por admin é 20 operações em 5
   * minutos, não 10. É defensável — quem acabou de criar dez cupons e percebeu
   * um erro precisa conseguir desativar — mas quem ler só o docblock vai supor o
   * contrário. O teste trava o comportamento REAL para que uma unificação futura
   * dos baldes seja decisão, e não regressão silenciosa.
   */
  it("ACHADO: criar e desativar contam em baldes SEPARADOS (20 escritas/5min, não 10)", async () => {
    h.adminUserId = "sab_teto_compartilhado";
    for (let i = 0; i < 10; i++) {
      await createCoupon(payload({ code: `COMPART${i}` }));
    }
    // O balde de `criar` está no teto…
    expect(await createCoupon(payload({ code: "COMPARTX" }))).toMatchObject({
      ok: false,
      code: "rate_limit",
    });
    // …e o de `desativar` ainda está zerado.
    expect(await deactivateCoupon({ promotionCode: "COMPART0" })).toMatchObject({ ok: true });
  });

  it("o balde de LEITURA é independente do de escrita", async () => {
    h.adminUserId = "sab_teto_leitura";
    for (let i = 0; i < 10; i++) await createCoupon(payload({ code: `LEIT${i}` }));
    expect(await createCoupon(payload({ code: "LEITX" }))).toMatchObject({
      ok: false,
      code: "rate_limit",
    });
    // Listar continua funcionando: a tela não fica cega por causa do teto de escrita.
    expect(await listCoupons({})).toMatchObject({ ok: true });
  });

  it("a mensagem do teto NOSSO é diferente da do teto do STRIPE", async () => {
    h.adminUserId = "sab_teto_mensagem";
    for (let i = 0; i < 10; i++) await createCoupon(payload({ code: `MSG${i}` }));
    const nosso = await createCoupon(payload({ code: "MSGX" }));

    h.adminUserId = "sab_teto_mensagem_b";
    h.sabotagem.set("promotionCodes.list", rateLimitDoStripe);
    const deles = await semEsperarOBackoff(() => listCoupons({}));

    // Mesmo `code`, textos distintos: "espere" (nosso) × "o Stripe pediu" (deles).
    expect(nosso.ok === false && nosso.code).toBe("rate_limit");
    expect(deles.ok === false && deles.code).toBe("rate_limit");
    expect(nosso.ok === false && nosso.error).not.toBe(deles.ok === false && deles.error);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * SABOTAGEM 3 — CREDENCIAL EXPIRADA / INVÁLIDA
 * ══════════════════════════════════════════════════════════════════════════ */

describe("credencial do Stripe recusada (authentication_error)", () => {
  it("⚠️ vira ALERTA explícito no log, não um erro genérico a mais", async () => {
    h.sabotagem.set("promotionCodes.list", credencialRecusada);

    await semEsperarOBackoff(() => listCoupons({}));

    const log = logCompleto();
    expect(log).toContain("ALERTA DE CREDENCIAL");
    expect(log).toContain("STRIPE_ADMIN_RESTRICTED_KEY");
    // Diz que NÃO é indisponibilidade — as duas coisas pedem providências opostas.
    expect(log).toMatch(/não é indisponibilidade/i);
  });

  it("a mensagem da tela manda conferir a CREDENCIAL, não 'tentar de novo'", async () => {
    h.sabotagem.set("promotionCodes.list", credencialRecusada);

    const r = await semEsperarOBackoff(() => listCoupons({}));

    if (r.ok) throw new Error("deveria ter falhado");
    expect(r.error).toMatch(/credencial/i);
    expect(r.error).toMatch(/chaves/i);
    expect(r.error).not.toMatch(/tente de novo/i);
  });

  it("NÃO vaza a chave (nem mascarada) para a tela", async () => {
    h.sabotagem.set("promotionCodes.list", credencialRecusada);
    const r = await semEsperarOBackoff(() => listCoupons({}));
    if (r.ok) throw new Error("deveria ter falhado");
    expect(r.error).not.toMatch(/rk_test_|sk_test_|Invalid API Key/);
  });

  it("na criação: nada foi criado e a resposta diz isso", async () => {
    h.sabotagem.set("coupons.create", credencialRecusada);

    const r = await semEsperarOBackoff(() => createCoupon(payload()));

    expect(r).toMatchObject({ ok: false, code: "bad_gateway" });
    expect(r.ok === false && r.error).toMatch(/nada foi alterado/i);
    expect(h.cupons).toEqual([]);
    expect(logCompleto()).toContain("ALERTA DE CREDENCIAL");
  });

  it("na desativação e na reconciliação o alerta também aparece", async () => {
    h.sabotagem.set("promotionCodes.list", credencialRecusada);

    await semEsperarOBackoff(() => deactivateCoupon({ promotionCode: "LANCAMENTO20" }));
    expect(logCompleto()).toContain("ALERTA DE CREDENCIAL");

    logErro.mockClear();
    await semEsperarOBackoff(() => listOrphanCoupons());
    expect(logCompleto()).toContain("ALERTA DE CREDENCIAL");
  });

  it("a action NÃO explode: devolve resultado, a tela não quebra", async () => {
    h.sabotagem.set("promotionCodes.list", credencialRecusada);
    await expect(semEsperarOBackoff(() => listCoupons({}))).resolves.toMatchObject({
      ok: false,
    });
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * SABOTAGEM 4 — O ÓRFÃO DA D51 (o pior caso, ponta a ponta)
 * ══════════════════════════════════════════════════════════════════════════ */

describe("o Stripe cria e a auditoria falha → ÓRFÃO", () => {
  /** Cria de verdade e sabota SÓ a gravação da trilha. */
  async function criarComTrilhaQuebrada(over: Record<string, unknown> = {}) {
    h.falhaAuditoria = new Error("connection terminated unexpectedly");
    const r = await createCoupon(payload(over));
    h.falhaAuditoria = null;
    return r;
  }

  it("devolve 500 — não finge sucesso", async () => {
    const r = await criarComTrilhaQuebrada();
    expect(r).toMatchObject({ ok: false, code: "internal" });
  });

  it("(b) a resposta diz que o cupom PODE ter sido criado e que NÃO se deve repetir", async () => {
    const r = await criarComTrilhaQuebrada();
    if (r.ok) throw new Error("deveria ter falhado");
    expect(r.error).toContain("PODE ter sido criado");
    expect(r.error).toMatch(/NÃO repita/);
    expect(r.error).toContain("LANCAMENTO20");
  });

  it("(a) o log leva TUDO que a reconciliação manual precisa", async () => {
    const carimbo = new Date().toISOString();
    await criarComTrilhaQuebrada({ criadoEm: carimbo, maxRedemptions: 100 });

    const log = logCompleto();
    expect(log).toContain("INCONSISTÊNCIA CRÍTICA");
    expect(log).toContain("DESCONTO ATIVO sem trilha");
    // Os identificadores sem os quais ninguém acha o cupom no dashboard:
    expect(log).toContain(h.cupons[0]!.id);
    expect(log).toContain("LANCAMENTO20");
    expect(log).toContain(h.adminUserId);
    expect(log).toContain(carimbo);
    expect(log).toMatch(/idempotencyKey/);
  });

  it("o cupom REALMENTE existe na conta, com o metadata de origem", async () => {
    await criarComTrilhaQuebrada();
    expect(h.cupons).toHaveLength(1);
    expect(h.cupons[0]?.metadata.origem).toBe("admin");
    expect(h.codigos).toHaveLength(1);
    // E não há uma única linha de criação na trilha.
    expect(h.auditoria.filter((a) => a.action === "coupon.created")).toEqual([]);
  });

  it("⚠️ (c) `listOrphanCoupons` ENCONTRA esse órfão — o acceptance criterion literal", async () => {
    await criarComTrilhaQuebrada();
    const idDoOrfao = h.cupons[0]!.id;

    const r = await listOrphanCoupons();

    if (!r.ok) throw new Error("a reconciliação deveria ter respondido");
    expect(r.data.orfaos).toHaveLength(1);
    expect(r.data.orfaos[0]).toMatchObject({
      couponId: idDoOrfao,
      promotionCode: "LANCAMENTO20",
    });
    expect(r.data.varreduraCompleta).toBe(true);
  });

  it("e o órfão NÃO se confunde com os cupons saudáveis criados ao lado", async () => {
    // Dois com trilha, um sem. Só o sem trilha pode aparecer.
    await createCoupon(payload({ code: "SAUDAVEL1" }));
    await criarComTrilhaQuebrada({ code: "ORFAO" });
    await createCoupon(payload({ code: "SAUDAVEL2" }));

    const r = await listOrphanCoupons();

    if (!r.ok) throw new Error("a reconciliação deveria ter respondido");
    expect(r.data.orfaos.map((o) => o.promotionCode)).toEqual(["ORFAO"]);
  });

  it("o órfão sai também no log do servidor — a tela pode ficar dias sem ser aberta", async () => {
    await criarComTrilhaQuebrada();
    logErro.mockClear();

    await listOrphanCoupons();

    expect(logCompleto()).toMatch(/RECONCILIAÇÃO: 1 cupom/);
  });

  it("depois de a trilha voltar, o MESMO cupom deixa de ser órfão", async () => {
    await criarComTrilhaQuebrada();
    const idDoOrfao = h.cupons[0]!.id;

    // A reconciliação manual registra a linha que faltava.
    h.auditoria.push({
      adminUserId: h.adminUserId,
      action: "coupon.created",
      metadata: { couponId: idDoOrfao },
    });

    const r = await listOrphanCoupons();
    if (!r.ok) throw new Error("a reconciliação deveria ter respondido");
    expect(r.data.orfaos).toEqual([]);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * SABOTAGEM 5 — DUAS ESCRITAS: O COUPON NASCE E O PROMOTION CODE FALHA
 * ══════════════════════════════════════════════════════════════════════════ */

describe("createStripeCoupon são DUAS escritas: a segunda falha", () => {
  /** Cria o Coupon de verdade e sabota só a criação do código. */
  async function comCodigoQuebrado(erro = timeoutDoSdk) {
    h.sabotagem.set("promotionCodes.create", erro);
    return semEsperarOBackoff(() => createCoupon(payload()));
  }

  it("o Coupon FICA na conta — não há rollback do outro lado da rede", async () => {
    await comCodigoQuebrado();
    expect(h.cupons).toHaveLength(1);
    expect(h.codigos).toEqual([]);
  });

  it("devolve 502 e a mensagem manda CONFERIR A LISTA antes de repetir", async () => {
    const r = await comCodigoQuebrado();
    expect(r).toMatchObject({ ok: false, code: "bad_gateway" });
    expect(r.ok === false && r.error).toMatch(/confira a lista/i);
  });

  it("⚠️ o log registra o couponId parcial e diz que ele NÃO é resgatável", async () => {
    await comCodigoQuebrado();
    const log = logCompleto();
    expect(log).toContain("INCONSISTÊNCIA (createCoupon)");
    expect(log).toContain(h.cupons[0]!.id);
    expect(log).toMatch(/NÃO é resgatável/);
  });

  it("o desfecho é o MENOS ruim: sem código, ninguém resgata nada", async () => {
    await comCodigoQuebrado();
    // Nenhum promotion code existe → nada digitável no checkout.
    expect(h.codigos).toEqual([]);
  });

  /**
   * ⚠️ ERA UM ACHADO 🟠 do gate, e agora é a asserção da correção — invertido.
   *
   * O Coupon parcial tem `metadata.origem = "admin"` e NÃO tem linha
   * `coupon.created`: pela definição da SPEC ele É um órfão. A reconciliação
   * varria só PROMOTION CODES, e este cupom não tem nenhum — então ele era
   * invisível, e a única memória dele era um `console.error`.
   *
   * Agora `listStripeCouponsByOrigin` tem um segundo lado (`coupons.list`
   * filtrado por origem, cruzado contra os cupons que TÊM código), e o parcial
   * aparece com `tipo: "sem_codigo"`. Isso vale para TODA falha do segundo passo,
   * não só a rara — detectar órfão é mitigação obrigatória de D51, e cobrir
   * metade dos casos é dizer "está tudo em ordem" com meia conta examinada.
   */
  it("⚠️ o cupom parcial APARECE na reconciliação, como `sem_codigo`", async () => {
    await comCodigoQuebrado();

    const cupomParcial = h.cupons[0]!;
    expect(cupomParcial.metadata.origem).toBe("admin");
    expect(h.auditoria.filter((a) => a.action === "coupon.created")).toEqual([]);

    const r = await listOrphanCoupons();
    if (!r.ok) throw new Error("a reconciliação deveria ter respondido");

    expect(r.data.orfaos).toHaveLength(1);
    expect(r.data.orfaos[0]).toMatchObject({
      couponId: cupomParcial.id,
      // Não há código: este cupom nunca teve porta de entrada no checkout.
      promotionCode: null,
      tipo: "sem_codigo",
    });
  });

  it("o parcial NÃO se confunde com um órfão resgatável — os tipos são distintos", async () => {
    // Um de cada: o parcial (sem código) e um criado inteiro cuja trilha falhou.
    await comCodigoQuebrado();
    h.sabotagem.delete("promotionCodes.create");

    h.falhaAuditoria = new Error("connection terminated unexpectedly");
    await createCoupon(payload({ code: "RESGATAVEL" }));
    h.falhaAuditoria = null;

    const r = await listOrphanCoupons();
    if (!r.ok) throw new Error("a reconciliação deveria ter respondido");

    const porTipo = Object.fromEntries(
      r.data.orfaos.map((o) => [o.tipo, o.promotionCode]),
    );
    expect(porTipo).toEqual({ sem_codigo: null, sem_trilha: "RESGATAVEL" });
  });

  it("um cupom parcial que ganhou trilha manual deixa de ser órfão", async () => {
    await comCodigoQuebrado();
    const idDoParcial = h.cupons[0]!.id;

    h.auditoria.push({
      adminUserId: h.adminUserId,
      action: "coupon.created",
      metadata: { couponId: idDoParcial },
    });

    const r = await listOrphanCoupons();
    if (!r.ok) throw new Error("a reconciliação deveria ter respondido");
    expect(r.data.orfaos).toEqual([]);
  });

  /**
   * ⚠️ ERA UM ACHADO 🟠 — nenhuma linha de `AdminAuditLog` era gravada nesta
   * falha, e agora é. Invertido.
   *
   * O acceptance criterion diz "toda ação no AdminAuditLog com payload completo".
   * Uma criação parcial MUDOU a conta de cobrança (um Coupon existe hoje que não
   * existia antes) e não deixava linha nenhuma: `stdout` não é trilha
   * consultável, não se filtra por ação e some com a retenção do provedor.
   */
  it("⚠️ uma criação PARCIAL grava `coupon.creation_partial` com payload completo", async () => {
    const carimbo = new Date().toISOString();
    h.sabotagem.set("promotionCodes.create", timeoutDoSdk);
    await semEsperarOBackoff(() =>
      createCoupon(payload({ criadoEm: carimbo, maxRedemptions: 100 })),
    );

    const linha = h.auditoria.find((a) => a.action === "coupon.creation_partial");
    expect(linha).toBeDefined();
    expect(linha?.adminUserId).toBe(h.adminUserId);
    expect(linha?.metadata).toMatchObject({
      couponId: h.cupons[0]!.id,
      code: "LANCAMENTO20",
      percentOff: 20,
      amountOffCents: null,
      duration: "once",
      durationInMonths: null,
      maxRedemptions: 100,
      redeemBy: null,
      primeiraCompraApenas: true,
      criadoEm: carimbo,
      modo: "test",
    });
    expect((linha?.metadata as Record<string, unknown>).idempotencyKey).toMatch(
      /^admin-coupon-[0-9a-f]{32}$/,
    );
  });

  /**
   * ⚠️ A LITERAL PRECISA SER DIFERENTE DE `coupon.created`.
   *
   * Se a criação parcial reusasse aquela ação, o `couponId` entraria em
   * `readCouponCreationIds()` e o cupom deixaria de aparecer no cruzamento — a
   * linha ESCONDERIA o problema em vez de registrá-lo. Este teste é a trava
   * disso: exige registro E ausência do cruzamento ao mesmo tempo.
   */
  it("⚠️ a linha da parcial NÃO é `coupon.created` — senão o órfão sumiria do cruzamento", async () => {
    await comCodigoQuebrado();

    expect(h.auditoria.map((a) => a.action)).toEqual(["coupon.creation_partial"]);

    const r = await listOrphanCoupons();
    if (!r.ok) throw new Error("a reconciliação deveria ter respondido");
    // Registrado E ainda visível como órfão: as duas coisas, que é o ponto.
    expect(r.data.orfaos).toHaveLength(1);
  });

  it("a trilha da parcial não impede o 502 — o erro do Stripe continua sendo o erro", async () => {
    const r = await comCodigoQuebrado();
    expect(r).toMatchObject({ ok: false, code: "bad_gateway" });
  });

  it("se a gravação da parcial TAMBÉM falhar, o 502 sobrevive e o log avisa", async () => {
    // A auditoria da parcial roda no caminho de erro: uma falha dela não pode
    // trocar o 502 do Stripe por um 500 que apaga a causa real.
    h.falhaAuditoria = new Error("connection terminated unexpectedly");
    h.sabotagem.set("promotionCodes.create", timeoutDoSdk);
    const r = await semEsperarOBackoff(() => createCoupon(payload()));
    h.falhaAuditoria = null;

    expect(r).toMatchObject({ ok: false, code: "bad_gateway" });
    expect(logCompleto()).toContain("`coupon.creation_partial` NÃO foi gravada");
  });

  it("se a falha do código for duplicidade, o 409 continua sendo 409", async () => {
    const duplicado = () => {
      const e = new Error("The promotion code `LANCAMENTO20` already exists.");
      Object.assign(e, { rawType: "invalid_request_error", code: "resource_already_exists" });
      return e;
    };
    const r = await comCodigoQuebrado(duplicado);
    expect(r).toMatchObject({ ok: false, code: "conflict" });
    // E o Coupon parcial continua registrado no log.
    expect(logCompleto()).toContain("INCONSISTÊNCIA (createCoupon)");
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * SABOTAGEM 6 — A DESATIVAÇÃO SEM TRILHA (o irmão menor do órfão)
 * ══════════════════════════════════════════════════════════════════════════ */

describe("desativou no Stripe e a auditoria falhou", () => {
  async function desativarComTrilhaQuebrada() {
    await createCoupon(payload());
    h.falhaAuditoria = new Error("connection terminated unexpectedly");
    const r = await deactivateCoupon({ promotionCode: "LANCAMENTO20" });
    h.falhaAuditoria = null;
    return r;
  }

  it("devolve 500 e diz que a desativação ACONTECEU (repetir aqui é seguro)", async () => {
    const r = await desativarComTrilhaQuebrada();
    expect(r).toMatchObject({ ok: false, code: "internal" });
    if (r.ok) throw new Error("impossível");
    expect(r.error).toMatch(/foi desativado no Stripe/);
    // ⚠️ ao contrário da criação, aqui NÃO se pede para não repetir.
    expect(r.error).not.toMatch(/NÃO repita/);
  });

  it("o estado real é o desativado — a porta está fechada", async () => {
    await desativarComTrilhaQuebrada();
    expect(h.codigos[0]?.active).toBe(false);
  });

  it("o log registra a mudança de cobrança sem trilha", async () => {
    await desativarComTrilhaQuebrada();
    const log = logCompleto();
    expect(log).toContain("INCONSISTÊNCIA (deactivateCoupon)");
    expect(log).toContain("LANCAMENTO20");
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * SABOTAGEM 7 — DADO SUJO VINDO DO STRIPE
 * ══════════════════════════════════════════════════════════════════════════ */

describe("resposta malformada do Stripe", () => {
  it("cupom não expandido → erro tratado, e NÃO uma linha com 'desconto: —'", async () => {
    // Simula alguém removendo o `expand` (ou uma resposta que veio sem ele).
    h.codigos.push({
      id: "promo_1",
      code: "QUEBRADO",
      active: true,
      times_redeemed: 0,
      max_redemptions: null,
      expires_at: null,
      restrictions: {},
      metadata: {},
      couponId: "cpn_inexistente", // o dublê não acha → `coupon` vem undefined
    });

    const r = await listCoupons({});

    expect(r.ok).toBe(false);
    expect(r.ok === false && r.error).not.toMatch(/expand/i);
  });

  it("uma varredura com cupom quebrado no meio não devolve lista PARCIAL silenciosa", async () => {
    h.cupons.push({
      id: "cpn_ok",
      metadata: { origem: "admin" },
      percent_off: 10,
      amount_off: null,
      currency: null,
      duration: "once",
      duration_in_months: null,
      redeem_by: null,
    });
    h.codigos.push(
      {
        id: "promo_ok",
        code: "BOM",
        active: true,
        times_redeemed: 0,
        max_redemptions: null,
        expires_at: null,
        restrictions: {},
        metadata: { origem: "admin" },
        couponId: "cpn_ok",
      },
      {
        id: "promo_ruim",
        code: "RUIM",
        active: true,
        times_redeemed: 0,
        max_redemptions: null,
        expires_at: null,
        restrictions: {},
        metadata: { origem: "admin" },
        couponId: "cpn_sumido",
      },
    );

    const r = await listOrphanCoupons();

    // Falha inteira em vez de "achei 1 órfão" com metade da conta examinada.
    expect(r.ok).toBe(false);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * SABOTAGEM 8 — A TROCA DO MAP EM MEMÓRIA POR UPSTASH REDIS (31/08/2026)
 * ══════════════════════════════════════════════════════════════════════════
 *
 * Este bloco testa `rateLimit()` DIRETO (não via `createCoupon`), porque a
 * propriedade sob prova é do PRÓPRIO limitador, não de uma action específica.
 * `rate-limit.ts` continua sendo código REAL — nada dele é dublado — só o
 * cliente Upstash injetado por `__setRedisClientForTest` (hook exportado só
 * para teste) é falso, do mesmo jeito que `stripe` é dublado no resto do
 * arquivo: a rede nunca é tocada, mas a lógica de decisão é a de produção.
 *
 * ⚠️ O DUBLÊ NÃO INTERPRETA O SCRIPT LUA. Ele reproduz em JS a MESMA
 * semântica do `SLIDING_WINDOW_SCRIPT` (filtra pela janela, confere o teto,
 * grava o hit) contra um `Map` compartilhado — é esse `Map` que faz o papel
 * do Redis: dois clientes fake DIFERENTES, apontando para o MESMO `Map`,
 * simulam duas instâncias serverless falando com o MESMO Upstash.
 */
describe("SABOTAGEM 8 — Upstash Redis: a dívida do Map por instância", () => {
  afterEach(() => {
    // Nunca deixar um cliente fake vazar para os testes de cima (que dependem
    // do fallback local — sem isto, um teste rodado DEPOIS deste bloco
    // herdaria o último cliente injetado aqui).
    __setRedisClientForTest(null);
  });

  /**
   * Reproduz a semântica do `SLIDING_WINDOW_SCRIPT` de `lib/rate-limit.ts`
   * (ZREMRANGEBYSCORE + ZCARD + ZADD condicional) em JS puro, contra um `Map`
   * passado por fora — é o `Map` que é o "Redis compartilhado" do teste.
   */
  function criarUpstashFake(store: Map<string, { score: number; member: string }[]>): Redis {
    return {
      eval: async (_script: string, keys: string[], args: (string | number)[]) => {
        const key = keys[0]!;
        const [now, windowMs, max, member] = args as [number, number, number, string];
        const janela = (store.get(key) ?? []).filter((e) => now - e.score < windowMs);
        if (janela.length >= max) {
          store.set(key, janela);
          return 0;
        }
        janela.push({ score: now, member });
        store.set(key, janela);
        return 1;
      },
    } as unknown as Redis;
  }

  /** Um cliente cujo `eval` sempre rejeita — simula o Upstash fora do ar. */
  function criarUpstashIndisponivel(): Redis {
    return {
      eval: async () => {
        throw new Error("connect ETIMEDOUT upstash-rest-endpoint");
      },
    } as unknown as Redis;
  }

  it("⚠️ A PROPRIEDADE QUE ESTA TROCA EXISTE PARA GARANTIR: duas instâncias, MESMO balde", async () => {
    // O `Map` é o único estado compartilhado — representa o Redis único que
    // TODAS as lambdas na Vercel enxergariam, ao contrário do `Map` antigo
    // (um por processo).
    const backingStoreCompartilhado = new Map<string, { score: number; member: string }[]>();
    const instanciaLambdaA = criarUpstashFake(backingStoreCompartilhado);
    const instanciaLambdaB = criarUpstashFake(backingStoreCompartilhado);

    const chave = "cupom:criar:sab_upstash_duas_instancias";

    // As dez primeiras passam pela "instância A" (ADMIN_COUPON_WRITE_LIMIT = 10/5min).
    __setRedisClientForTest(instanciaLambdaA);
    for (let i = 0; i < 10; i++) {
      expect(await rateLimit(chave, ADMIN_COUPON_WRITE_LIMIT)).toBe(true);
    }

    // A 11ª bate na "instância B" — um processo serverless DIFERENTE. Com o
    // Map antigo (um por processo) ela passaria, porque a instância B nunca
    // teria visto as dez primeiras. Com o backing store compartilhado, ela
    // enxerga o MESMO balde e recusa — a dívida fechada.
    __setRedisClientForTest(instanciaLambdaB);
    expect(await rateLimit(chave, ADMIN_COUPON_WRITE_LIMIT)).toBe(false);

    // E uma chave DIFERENTE, na mesma instância B, não é afetada — o
    // isolamento por chave sobrevive à troca de backing store.
    expect(
      await rateLimit("cupom:criar:sab_upstash_outra_chave", ADMIN_COUPON_WRITE_LIMIT),
    ).toBe(true);
  });

  it("ESCRITA: Upstash fora do ar → RECUSA (fail-closed) — é dinheiro real", async () => {
    __setRedisClientForTest(criarUpstashIndisponivel());

    const permitido = await rateLimit(
      "cupom:criar:sab_upstash_fail_closed",
      ADMIN_COUPON_WRITE_LIMIT,
    );

    // Permitir ilimitado durante uma instabilidade do Upstash reabriria
    // exatamente o buraco que a troca por Redis existe para fechar.
    expect(permitido).toBe(false);
  });

  it("LEITURA: Upstash fora do ar → PERMITE com aviso (fail-open) — degradação aceita", async () => {
    const avisoDeErro = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      __setRedisClientForTest(criarUpstashIndisponivel());

      const permitido = await rateLimit(
        "cupom:listar:sab_upstash_fail_open",
        ADMIN_COUPON_LIST_LIMIT,
      );

      // Travar a listagem inteira do painel porque o contador de teto caiu é
      // pior que deixar passar por alguns minutos, com aviso no log.
      expect(permitido).toBe(true);
      expect(avisoDeErro).toHaveBeenCalled();
    } finally {
      avisoDeErro.mockRestore();
    }
  });

  it("sem Upstash configurado (dev/test), cai no limitador local — nenhuma rede tocada", async () => {
    __setRedisClientForTest(null);

    const chave = "cupom:criar:sab_upstash_fallback_local";
    for (let i = 0; i < 10; i++) {
      expect(await rateLimit(chave, ADMIN_COUPON_WRITE_LIMIT)).toBe(true);
    }
    expect(await rateLimit(chave, ADMIN_COUPON_WRITE_LIMIT)).toBe(false);
  });
});
