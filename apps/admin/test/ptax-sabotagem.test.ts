import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 🔴 SABOTAGEM — O BANCO CENTRAL FORA DO AR NÃO IMPEDE CADASTRAR PREÇO
 * (sprint 7, `AC-7.1.4` e `AC-7.1.5`).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O CRITÉRIO É LITERAL: *"falha na busca NUNCA impede cadastrar preço"*
 *
 * Quem abre o formulário está tentando registrar quanto a Zyma paga por milhão
 * de tokens. A cotação é uma CONVENIÊNCIA que preenche um campo. Um `throw` do
 * adapter derrubaria o diálogo com o formulário preenchido dentro — que é
 * exatamente o B302, já pago uma vez nesta mesma família de telas.
 *
 * Por isso `buscarCotacaoPtax` devolve um resultado discriminado em vez de
 * lançar: o chamador é OBRIGADO a olhar o `ok`, em vez de poder esquecer um
 * `try`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A FORMA DA RESPOSTA VEIO DA API DE VERDADE, NÃO DA MINHA CRENÇA
 *
 * Chamada real ao Banco Central em 23/08/2026, janela de 15 a 22/08:
 *
 *     {"value":[{"cotacaoCompra":5.16190,"cotacaoVenda":5.16250,
 *                "dataHoraCotacao":"2026-08-21 13:07:28.20125"}, …]}
 *
 * Dois achados que só a chamada real dá, e que uma fixture escrita de memória
 * teria concordado com o defeito (regra do "Não repetir", lastro B388/B351/B402):
 *
 *   1. `dataHoraCotacao` **não é ISO-8601** — espaço no lugar do `T`, sem fuso, e
 *      a fração de segundo com CINCO e SEIS dígitos. `new Date(...)` sobre isso é
 *      comportamento por engine;
 *   2. **23/08/2026 é domingo**, e a cotação mais recente é de sexta (21/08). O
 *      "dia sem publicação" não é borda rara: acontece em dois dias de cada sete.
 *
 * ⚠️ O `fetch` é dublado. O que se prova aqui é o COMPORTAMENTO do adapter
 * diante de cada falha — não a disponibilidade do Banco Central, que não é nossa
 * e não se testa em CI.
 */

vi.mock("server-only", () => ({}));

const avisos: { msg: string; campos?: unknown }[] = [];
vi.mock("@/lib/observability", () => ({
  log: {
    ia: {
      warn: (msg: string, campos?: unknown) => avisos.push({ msg, campos }),
      info: () => {},
      error: () => {},
    },
  },
}));

const { buscarCotacaoPtax, TIMEOUT_DO_PTAX_MS } = await import("@/lib/ptax");

const fetchOriginal = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = fetchOriginal;
  vi.useRealTimers();
});
beforeEach(() => {
  avisos.length = 0;
});

/** A resposta real da Olinda, no recorte que o adapter pede. */
function respostaBoa(linhas: unknown[]) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ value: linhas }),
  } as unknown as Response;
}

const LINHA_REAL = {
  cotacaoVenda: 5.1625,
  dataHoraCotacao: "2026-08-21 13:07:28.20125",
};

describe("o caminho feliz do PTAX", () => {
  it("devolve a cotação de VENDA e o DIA dela @spec:AC-7.1.4", async () => {
    globalThis.fetch = (async () => respostaBoa([LINHA_REAL])) as typeof fetch;

    const r = await buscarCotacaoPtax(new Date("2026-08-23T15:00:00.000Z"));

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.cotacao.valor).toBe(5.1625);
    expect(r.cotacao.origem).toBe("ptax");
  });

  /**
   * 🔴 O DIA É LIDO POR `slice(0, 10)`, E ISSO É DELIBERADO.
   *
   * A fração de segundo da fonte tem 5 ou 6 dígitos e não há fuso na string —
   * `new Date("2026-08-21 13:07:28.20125")` é comportamento por engine. O único
   * pedaço com forma garantida é o dia, e é a única coisa que a tela precisa.
   */
  it("🔴 lê o DIA, não o instante — a string da fonte não é ISO @spec:AC-7.1.4", async () => {
    globalThis.fetch = (async () => respostaBoa([LINHA_REAL])) as typeof fetch;

    const r = await buscarCotacaoPtax(new Date("2026-08-23T15:00:00.000Z"));
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    /*
     * ⚠️ O instante é o INÍCIO DO DIA NO FUSO DO NEGÓCIO (D77), não meia-noite
     * UTC. 21/08/2026 00:00 em São Paulo é 03:00Z — e é essa diferença que o
     * `check-fuso.mjs` da raiz obriga a respeitar: com meia-noite UTC, qualquer
     * formatação no fuso brasileiro mostraria a cotação do dia ANTERIOR (B9).
     */
    expect(r.cotacao.data.toISOString()).toBe("2026-08-21T03:00:00.000Z");
  });

  /**
   * 🔴 O CASO ALTERNATIVO QUE É O CASO NORMAL EM DOIS DIAS DE CADA SETE.
   *
   * A busca acontece num domingo e a resposta é de sexta. A tela é OBRIGADA a
   * dizer de que dia é (`AC-7.1.4`), e o adapter é quem entrega essa informação
   * — se ele devolvesse só o número, a tela não teria como cumprir o critério.
   */
  it("🔴 dia sem publicação traz o último dia útil, e o adapter DIZ qual é @spec:AC-7.1.4", async () => {
    let urlPedida = "";
    globalThis.fetch = (async (url: string) => {
      urlPedida = url;
      return respostaBoa([LINHA_REAL]);
    }) as unknown as typeof fetch;

    // Domingo, 23/08/2026.
    const r = await buscarCotacaoPtax(new Date("2026-08-23T15:00:00.000Z"));

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // A cotação é de sexta, e o dia acompanha o valor.
    expect(r.cotacao.data.toISOString().slice(0, 10)).toBe("2026-08-21");
    // A janela olha para trás — sem isso, um feriado longo devolveria vazio e o
    // operador veria "indisponível" num dia em que o BC está no ar.
    expect(urlPedida).toContain("dataInicial");
    expect(urlPedida).toContain("$top=1");
  });
});

describe("🔴 sabotagem: o Banco Central fora do ar", () => {
  it("🔴 timeout NÃO lança — devolve motivo, e o cadastro segue @spec:AC-7.1.5", async () => {
    globalThis.fetch = (async () => {
      const erro = new Error("The operation was aborted due to timeout");
      erro.name = "TimeoutError";
      throw erro;
    }) as typeof fetch;

    const r = await buscarCotacaoPtax();

    expect(r.ok).toBe(false);
    if (r.ok) return;
    // "demorou demais" e "não consegui chegar lá" pedem frases diferentes.
    expect(r.motivo).toBe("timeout");
    expect(avisos).toHaveLength(1);
  });

  it("🔴 rede fora NÃO lança @spec:AC-7.1.5", async () => {
    globalThis.fetch = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;

    const r = await buscarCotacaoPtax();
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toBe("indisponivel");
  });

  it("🔴 HTTP 500 NÃO lança @spec:AC-7.1.5", async () => {
    globalThis.fetch = (async () =>
      ({ ok: false, status: 500, json: async () => ({}) }) as unknown as Response) as typeof fetch;

    const r = await buscarCotacaoPtax();
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toBe("indisponivel");
  });

  /**
   * ☠️ O CORPO DO ERRO DO PROVEDOR NÃO ATRAVESSA — nem para o log (B373).
   *
   * Aqui o payload enviado é uma data e não há dado clínico a vazar, mas a regra
   * do `AGENTS.md` é sobre a CLASSE: a trava `check-provider-error-body.mjs`
   * roda no lint da raiz e não sabe distinguir "este é inofensivo". O que
   * atravessa é o NÚMERO do status.
   */
  it("🔴 só o STATUS vai para o log, nunca o corpo @spec:AC-7.1.5", async () => {
    globalThis.fetch = (async () =>
      ({
        ok: false,
        status: 403,
        json: async () => ({ erro: "SEGREDO-NO-CORPO" }),
        text: async () => "SEGREDO-NO-CORPO",
      }) as unknown as Response) as typeof fetch;

    await buscarCotacaoPtax();

    const serializado = JSON.stringify(avisos);
    expect(serializado).toContain("403");
    expect(serializado).not.toContain("SEGREDO-NO-CORPO");
  });

  it("200 com corpo que não parseia vira indisponível, não exceção @spec:AC-7.1.5", async () => {
    globalThis.fetch = (async () =>
      ({
        ok: true,
        status: 200,
        json: async () => {
          throw new SyntaxError("Unexpected token < in JSON");
        },
      }) as unknown as Response) as typeof fetch;

    const r = await buscarCotacaoPtax();
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toBe("indisponivel");
  });

  it("janela vazia (feriado longo) é 'sem_publicacao', distinto de indisponível @spec:AC-7.1.5", async () => {
    globalThis.fetch = (async () => respostaBoa([])) as typeof fetch;

    const r = await buscarCotacaoPtax();
    expect(r.ok).toBe(false);
    // Diagnóstico errado é pior que diagnóstico nenhum: o BC está no ar.
    if (!r.ok) expect(r.motivo).toBe("sem_publicacao");
  });

  /**
   * 🔴 COTAÇÃO ZERO OU `NaN` É RECUSADA, e este é o caso silencioso.
   *
   * `typeof valor === "number"` deixa passar os dois. Uma cotação zero
   * converteria todo preço em dólar para R$ 0,00 e o painel diria que a IA é de
   * graça — mentira com cara de número, pela porta do fornecedor.
   */
  it("🔴 valor zero, negativo ou NaN é recusado @spec:AC-7.1.4", async () => {
    for (const valor of [0, -1, Number.NaN, null, undefined, "5.16"]) {
      globalThis.fetch = (async () =>
        respostaBoa([{ ...LINHA_REAL, cotacaoVenda: valor }])) as typeof fetch;

      const r = await buscarCotacaoPtax();
      expect(r.ok).toBe(false);
    }
  });

  it("linha sem data é recusada — a tela é obrigada a dizer de que dia é @spec:AC-7.1.4", async () => {
    globalThis.fetch = (async () =>
      respostaBoa([{ cotacaoVenda: 5.1625 }])) as typeof fetch;

    const r = await buscarCotacaoPtax();
    expect(r.ok).toBe(false);
  });

  /** O teto é o do critério, e ele é constante exportada para não divergir. */
  it("o timeout declarado é o do critério: 3 segundos @spec:AC-7.1.5", () => {
    expect(TIMEOUT_DO_PTAX_MS).toBe(3_000);
  });

  /**
   * 🔴 NENHUMA RETENTATIVA AUTOMÁTICA — a outra metade do critério.
   *
   * Duas tentativas de três segundos são seis segundos de diálogo parado para
   * preencher um campo que a pessoa digita em cinco. O caminho manual é o plano
   * B, e ele precisa aparecer RÁPIDO.
   */
  it("🔴 uma falha = UMA chamada, sem retentativa @spec:AC-7.1.5", async () => {
    let chamadas = 0;
    globalThis.fetch = (async () => {
      chamadas += 1;
      throw new TypeError("fetch failed");
    }) as typeof fetch;

    await buscarCotacaoPtax();
    expect(chamadas).toBe(1);
  });
});
