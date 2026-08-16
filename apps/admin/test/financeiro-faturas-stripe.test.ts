import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A LEITURA DAS FATURAS PAGAS, COM O SDK DUBLADO (Sprint 9, feature 9.2).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ESTE ARQUIVO PROVA QUE NENHUM OUTRO PROVAVA
 *
 * O acceptance criterion da 9.2 diz, textualmente, que *"chave sem permissão de
 * ler fatura falha NOMEANDO a permissão que falta"*. Isso tinha três pedaços
 * escritos e nenhum teste que os atravessasse inteiros:
 *
 *   1. o SDK devolve um 403 de chave restrita;
 *   2. `classificarErroStripe` reconhece isso como problema de PERMISSÃO;
 *   3. `comoErroDeLeituraDeFatura` acrescenta o nome `invoices.read`.
 *
 * O teste que existia dublava o módulo inteiro e fabricava à mão um erro já
 * classificado, com o texto dentro — afirmava que uma string escrita pelo
 * próprio teste chegava intacta. Aqui o erro entra com a MESMA FORMA que o SDK
 * real produz, e a classificação é exercida de verdade.
 *
 * ⚠️ A FORMA DO ERRO É O ASSUNTO. Um 403 de chave restrita chega como
 * `{type:"StripePermissionError", rawType:"invalid_request_error",
 * statusCode:403}` — os TRÊS campos. O dublê da suspensão omitia o `rawType`, e
 * foi por essa omissão que o defeito atravessou dois sprints: sem ele, o
 * `switch` não tinha o que decidir e a checagem certa era alcançada. Dublê
 * incompleto é pior que dublê ausente, porque ele tranquiliza.
 */

const h = vi.hoisted(() => ({
  /** O que `invoices.list` faz — devolver, ou explodir. */
  responder: null as null | (() => unknown),
  chamadas: [] as unknown[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({
  getAdminEnv: () => ({ STRIPE_ADMIN_RESTRICTED_KEY: "rk_test_falsa" }),
  getAvgCostCentsPerConsult: () => 5,
}));
vi.mock("@/lib/observability", () => ({
  capturarFalha: async () => {},
  log: new Proxy({}, { get: () => new Proxy({}, { get: () => () => {} }) }),
}));

vi.mock("stripe", () => {
  class FakeStripe {
    invoices = {
      list: async (args: unknown) => {
        h.chamadas.push(args);
        return h.responder!();
      },
    };
    static errors = {};
  }
  return { default: FakeStripe };
});

/** Monta um erro com a MESMA forma que o SDK publica — nada de atalho. */
function erroDoSdk(campos: {
  type?: string;
  rawType?: string;
  code?: string;
  statusCode?: number;
  message?: string;
}): Error {
  const e = new Error(campos.message ?? "You do not have permission to perform this request.");
  Object.assign(e, campos);
  return e;
}

const { listarFaturasPagas } = await import("@/lib/stripe-admin");

const DESDE = new Date("2026-08-01T00:00:00.000Z");

/** A varredura tem de FALHAR aqui — se ela resolver, o teste é que está errado. */
async function pegarErro(): Promise<Error> {
  try {
    await listarFaturasPagas(DESDE);
  } catch (e) {
    return e as Error;
  }
  throw new Error("a varredura resolveu quando deveria ter falhado");
}

const faturaCrua = (over: Record<string, unknown> = {}) => ({
  id: "in_1",
  amount_paid: 12_900,
  currency: "brl",
  status_transitions: { paid_at: 1_754_000_000 },
  lines: { data: [{ period: { start: 1_753_000_000, end: 1_755_000_000 } }] },
  customer: "cus_1",
  ...over,
});

beforeEach(() => {
  h.responder = null;
  h.chamadas = [];
});

/* ═══════════════════════════════════════════════════════════════════════════
 * A PERMISSÃO QUE FALTA — o critério literal da 9.2
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("chave restrita sem permissão de ler fatura", () => {
  /**
   * ⚠️ ESTE É O TESTE QUE O SPRINT INTEIRO PROMETIA E NÃO TINHA.
   *
   * Nomear a permissão não conserta a configuração — é configuração, não
   * código. Mas transforma meia hora de investigação (rede? id? cota?) numa
   * frase, e é a única parte que o código consegue fazer. Sem isto, quem
   * estiver de plantão na primeira importação real lê "falha ao ler faturas" e
   * vai procurar em todo lugar menos num campo do dashboard do Stripe.
   */
  it("o 403 do SDK REAL vira erro que NOMEIA `invoices.read`", async () => {
    h.responder = () => {
      throw erroDoSdk({
        type: "StripePermissionError",
        rawType: "invalid_request_error",
        statusCode: 403,
      });
    };

    await expect(listarFaturasPagas(DESDE)).rejects.toThrow(/invoices\.read/);
  });

  it("e diz onde mexer, não só o nome do escopo", async () => {
    h.responder = () => {
      throw erroDoSdk({
        type: "StripePermissionError",
        rawType: "invalid_request_error",
        statusCode: 403,
      });
    };

    const erro = await pegarErro();

    expect(erro.message).toMatch(/Developers.*API keys/i);
    // E afirma o que NÃO aconteceu: a leitura vem antes de qualquer escrita.
    expect(erro.message).toMatch(/Nenhum lançamento foi criado/i);
  });

  /**
   * 401 é chave ERRADA; 403 é chave certa com escopo de menos. Os dois são
   * problema de credencial, e os dois precisam do mesmo tratamento — o segundo
   * chega com `rawType` de requisição inválida e por isso é o que escapa.
   */
  it("o 401 recebe o mesmo tratamento", async () => {
    h.responder = () => {
      throw erroDoSdk({ type: "StripeAuthenticationError", statusCode: 401 });
    };

    await expect(listarFaturasPagas(DESDE)).rejects.toThrow(/invoices\.read/);
  });

  /**
   * A contraprova: erro que NÃO é de permissão não pode ganhar o texto da
   * permissão. Um aviso que aparece sempre deixa de ser aviso, e mandaria
   * alguém mexer na chave por causa de uma queda de rede.
   */
  it("erro que não é de permissão NÃO ganha o texto de permissão", async () => {
    h.responder = () => {
      throw erroDoSdk({ type: "StripeAPIError", rawType: "api_error", statusCode: 500 });
    };

    const erro = await pegarErro();

    expect(erro.message).not.toMatch(/invoices\.read/);
  });

  /**
   * ☠️ B210 — A MATRIZ QUE MOSTRA POR QUE 401/403 PRECISA DECIDIR PRIMEIRO.
   *
   * A checagem de status morava DENTRO do `case "invalid_request_error"`,
   * abaixo dos dois `return` por `code` e ao lado dos ramos `api_error` /
   * `idempotency_error` / `rate_limit`. Cada combinação abaixo tem um eixo que
   * decidia antes — e todas voltavam a sair genéricas, sem nomear a permissão.
   *
   * ⚠️ E DUAS DELAS CUSTAVAM MAIS QUE A FRASE: nos ramos `api_error` e
   * `rate_limit` a leitura ainda queimava o backoff (três tentativas com
   * jitter) antes de falhar por uma credencial que não melhora com espera.
   *
   * A API v1 não produz estas combinações hoje (`generateV1Error` despacha só
   * por `statusCode`) — o que se trava aqui é a ORDEM, que é a armadilha do
   * B172, do B42 e do B124: checagem correta morando abaixo de um `return`.
   */
  it("⚠️ 403 continua sendo permissão sob QUALQUER outro eixo", async () => {
    const combinacoes = [
      { nome: "com code=resource_missing", extra: { code: "resource_missing" } },
      { nome: "com code=resource_already_exists", extra: { code: "resource_already_exists" } },
      { nome: "com rawType=api_error", extra: { rawType: "api_error" } },
      { nome: "com rawType=idempotency_error", extra: { rawType: "idempotency_error" } },
      { nome: "com rawType=rate_limit", extra: { rawType: "rate_limit" } },
    ];

    for (const { nome, extra } of combinacoes) {
      h.responder = () => {
        throw erroDoSdk({ type: "StripePermissionError", statusCode: 403, ...extra });
      };

      const erro = await pegarErro();
      expect(erro.message, nome).toMatch(/invoices\.read/);
    }
  });

  it("⚠️ e 401 também", async () => {
    for (const extra of [{ code: "resource_missing" }, { rawType: "api_error" }]) {
      h.responder = () => {
        throw erroDoSdk({ type: "StripeAuthenticationError", statusCode: 401, ...extra });
      };

      const erro = await pegarErro();
      expect(erro.message, JSON.stringify(extra)).toMatch(/invoices\.read/);
    }
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * O QUE ENTRA E O QUE NÃO ENTRA
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("a varredura", () => {
  it("pede ao Stripe só o que está PAGO — o filtro é dele, não nosso", async () => {
    h.responder = () => ({ data: [faturaCrua()], has_more: false });

    await listarFaturasPagas(DESDE);

    expect(h.chamadas[0]).toMatchObject({ status: "paid" });
  });

  /**
   * ⚠️ SEM DATA DE PAGAMENTO, SEM LANÇAMENTO. Fatura marcada como paga sem o
   * carimbo de `paid_at` existe (paga fora do Stripe, importada), e inventar a
   * data poria dinheiro no MÊS ERRADO do caixa. Total menor é erro que aparece;
   * mês errado é erro que não aparece.
   */
  it("fatura sem carimbo de pagamento fica de fora", async () => {
    h.responder = () => ({
      data: [faturaCrua({ status_transitions: {} }), faturaCrua({ id: "in_2" })],
      has_more: false,
    });

    const r = await listarFaturasPagas(DESDE);

    expect(r.faturas.map((f) => f.id)).toEqual(["in_2"]);
  });

  it("as duas datas vêm de lugares DIFERENTES — caixa do pagamento, competência do período", async () => {
    h.responder = () => ({ data: [faturaCrua()], has_more: false });

    const r = await listarFaturasPagas(DESDE);

    expect(r.faturas[0]!.paidAt.toISOString()).toBe(new Date(1_754_000_000 * 1000).toISOString());
    expect(r.faturas[0]!.periodStart.toISOString()).toBe(
      new Date(1_753_000_000 * 1000).toISOString(),
    );
  });

  it("varredura que termina sozinha é COMPLETA", async () => {
    h.responder = () => ({ data: [faturaCrua()], has_more: false });

    expect((await listarFaturasPagas(DESDE)).varreduraCompleta).toBe(true);
  });

  /**
   * ⚠️ O TETO PRECISA APARECER. Quando ele corta, existe fatura antiga que não
   * veio — e relatório financeiro incompleto que se apresenta como completo é
   * pior que relatório nenhum, porque quem decide repasse com ele não tem como
   * desconfiar.
   */
  it("teto de páginas atingido devolve varredura INCOMPLETA, e não um erro", async () => {
    let n = 0;
    h.responder = () => ({ data: [faturaCrua({ id: `in_${++n}` })], has_more: true });

    const r = await listarFaturasPagas(DESDE);

    expect(r.varreduraCompleta).toBe(false);
    // O que deu para ler vem junto: incompleto não é o mesmo que vazio.
    expect(r.faturas.length).toBeGreaterThan(0);
  });
});
