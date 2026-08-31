import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

/**
 * O TETO DA ENV DERRUBA A ROTA, E A SOMA SÓ VAI AO BANCO UMA VEZ POR MINUTO
 * (sprint 8, AC-8.2.1 e AC-8.2.2).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO EXISTE, SE JÁ HÁ TESTE DE TETO NO REPOSITÓRIO
 *
 * Há dois, e nenhum dos dois responde o que o `AC-8.2.1` pergunta:
 *
 *   · `service.test.ts` passa `budgetExceeded: true` **como parâmetro** — prova
 *     que o construtor obedece a um booleano que o próprio teste escreveu.
 *   · `assistant-porta-ordem.test.ts` **dubla `recusaDaPorta` inteira** — prova
 *     a ORDEM dos gates da rota, com o teto já resolvido por fora.
 *
 * Os dois são bons e continuam valendo. Mas o critério aqui nomeia a corrente
 * inteira: **`ASSISTANT_MONTHLY_BUDGET_CENTS` abaixo do já gasto → a rota
 * devolve 503**. Entre a env e o 503 há a leitura da view, a conversão de
 * centavos para micros e a comparação — e é justamente aí que mora o erro de
 * quatro ordens de grandeza que não parece erro. Nenhum dos dois arquivos toca
 * nesse trecho.
 *
 * É a pergunta de controle do `AGENTS.md`: *"ele exercita a INSTÂNCIA que o
 * critério nomeia, ou uma que eu construí?"*. Aqui o único dublê é o **banco**;
 * `ai-usage.ts` e `service.ts` são os de produção.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O `AC-8.2.2` NÃO PEDE CRONÔMETRO — É PERGUNTA DE CONTAGEM.
 *
 * "A soma é cacheada por 60s" vira, por reflexo, uma asserção sobre duração. A
 * regra nova do "Não repetir" (lastro no `AC-7.1.7`, duas tentativas falhas) diz
 * o contrário: **conte as idas**. O spy do `$queryRaw` é o instrumento, e a
 * fronteira dos 60s é exercitada passando `agora` explicitamente — o parâmetro
 * existe na assinatura de produção justamente para isso. Sem limiar, sem skew,
 * sem `sleep`.
 */

const h = vi.hoisted(() => ({
  /** Quantas vezes a view `ai_monthly_spend` foi consultada. */
  idasAoBanco: 0,
  /** O que a view devolve, em micros. */
  gastoMicros: 0,
  /** Quantos adapters foram instanciados — o spy do AC-8.2.1. */
  adaptersInstanciados: 0,
  /** A última consulta crua, para provar que é a VIEW e não a tabela. */
  ultimoSql: "",
  /** O banco recusa a leitura do gasto — cenário de falha. */
  leituraExplode: false,
  /** A gravação do alerta da D130 falha — cenário de falha. */
  alertaExplode: false,
}));

vi.mock("server-only", () => ({}));

vi.mock("@repo/db", async () => {
  const real = await vi.importActual<Record<string, unknown>>("@repo/db");
  return {
    ...real,
    prisma: {
      $queryRaw: (partes: TemplateStringsArray) => {
        h.idasAoBanco += 1;
        h.ultimoSql = partes.join("?");
        if (h.leituraExplode) return Promise.reject(new Error("Neon indisponível"));
        return Promise.resolve([{ total_micros: BigInt(h.gastoMicros) }]);
      },
      /*
       * ⚠️ O ALERTA DA D130 MORA DENTRO DE `tetoGlobalCruzado`, e precisa de
       * dublê mesmo não sendo o objeto daqui. Sem ele o `createMany` estoura,
       * a falha é CAPTURADA pelo fail-safe do `AC-7.4.5` e os casos passam do
       * mesmo jeito — verdes por cima de um caminho quebrado, que é o sintoma
       * exato que este repositório já registrou quatro vezes.
       *
       * `count: 0` = limiar já reivindicado, então nenhum e-mail é tentado. É o
       * estado mais quieto possível, e mantém a pergunta deste arquivo (o teto
       * e o cache) sem carona de outro assunto.
       */
      aiSpendAlert: {
        createMany: async () => {
          if (h.alertaExplode) throw new Error("aiSpendAlert indisponível");
          return { count: 0 };
        },
      },
    },
  };
});

/*
 * ⚠️ `recusaDaPorta` fica REAL — é ela o objeto do teste. Só a fábrica é
 * espionada, porque o critério exige que ela NÃO seja chamada.
 */
vi.mock("@/lib/assistant/service", async () => {
  const real = await vi.importActual<Record<string, unknown>>("@/lib/assistant/service");
  return {
    ...real,
    construirAssistente: (...args: unknown[]) => {
      h.adaptersInstanciados += 1;
      return (real.construirAssistente as (...a: unknown[]) => unknown)(...args);
    },
  };
});

/*
 * A sessão nunca é alcançada num 503 de teto — o gate 2 vem antes do gate 3.
 * O dublê existe para que, se algum dia a ordem inverter, o caso reprove por
 * um motivo legível em vez de estourar numa dependência de rede.
 */
vi.mock("@/lib/app-context", () => ({
  getApiContext: async () => ({
    ok: false as const,
    response: new Response("sessão não deveria ter sido consultada", { status: 401 }),
  }),
}));

const { tetoGlobalCruzado, _resetCacheDoTeto, CACHE_DO_TETO_MS } = await import(
  "@/lib/ai-usage"
);
const { POST } = await import("@/app/api/assistant/stream/route");
const { TEXTO_DA_RECUSA } = await import("@/components/assistant/estados");

/** R$ 1,00 de teto = 100 centavos = 1.000.000 micros. */
const TETO_BAIXO = "100";
const TETO_ALTO = "100000";
const PERIODO = "2026-08";

function pedido(): Request {
  return new Request("http://localhost/api/assistant/stream", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mensagem: "Como está o mês?" }),
  });
}

beforeEach(() => {
  h.idasAoBanco = 0;
  h.adaptersInstanciados = 0;
  h.gastoMicros = 0;
  h.ultimoSql = "";
  h.leituraExplode = false;
  h.alertaExplode = false;
  _resetCacheDoTeto();
  vi.stubEnv("ASSISTANT_DISABLED", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  _resetCacheDoTeto();
});

describe("teto abaixo do gasto: a rota recusa sem instanciar nada", () => {
  it("🔴 503 com o código de teto, e ZERO adapters instanciados @spec:AC-8.2.1", async () => {
    vi.stubEnv("ASSISTANT_MONTHLY_BUDGET_CENTS", TETO_BAIXO);
    h.gastoMicros = 1_500_000; // R$ 1,50 gastos contra R$ 1,00 de teto.

    const res = await POST(pedido() as never);

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "budget_exceeded" });
    expect(h.adaptersInstanciados).toBe(0);
  });

  /**
   * ☠️ A GUARDA ANTI-VÁCUO. Sem ela, os casos acima seriam satisfeitos por uma
   * rota que recusa SEMPRE — e `toBe(0)` é a asserção mais fácil de satisfazer
   * por acidente que existe. Com teto folgado o teto NÃO recusa, e a requisição
   * chega ao gate seguinte (a sessão, que aqui devolve 401 de propósito).
   */
  it("☠️ com teto folgado a porta NÃO recusa — a prova de que o 503 vem do teto @spec:AC-8.2.1", async () => {
    vi.stubEnv("ASSISTANT_MONTHLY_BUDGET_CENTS", TETO_ALTO);
    h.gastoMicros = 1_500_000;

    const res = await POST(pedido() as never);

    expect(res.status).toBe(401);
  });

  /**
   * 🔴 O ERRO DE QUATRO ORDENS DE GRANDEZA, exercitado de propósito.
   *
   * 1 centavo = 10.000 micros. Um teto de 100 centavos vale 1.000.000 de
   * micros. Comparar os dois crus (100 contra 1.500.000) daria "cruzado"
   * também — e passaria neste caso pelo motivo errado. Por isso o par: um
   * gasto ENTRE os dois números só cai do lado certo se a conversão existir.
   */
  it("🔴 gasto de 999.999 micros NÃO cruza um teto de 100 centavos (= 1.000.000) @spec:AC-8.2.1", async () => {
    vi.stubEnv("ASSISTANT_MONTHLY_BUDGET_CENTS", TETO_BAIXO);
    h.gastoMicros = 999_999;

    expect(await tetoGlobalCruzado(PERIODO)).toBe(false);

    _resetCacheDoTeto();
    h.gastoMicros = 1_000_000;
    expect(await tetoGlobalCruzado(PERIODO)).toBe(true);
  });

  /**
   * ☠️ A LEITURA É DA VIEW, NUNCA DA TABELA (D133).
   *
   * `AiCallUsage` tem RLS por tenant e o runtime é NOBYPASSRLS: somar por ali
   * devolve ZERO sem erro nenhum — e um teto que lê zero está SEMPRE ABERTO.
   * Medido em 21/08/2026: pela tabela o `zyma_app` via 0 linhas; pela view, os
   * mesmos 1994 micros que o owner via.
   */
  it("☠️ a soma sai de `ai_monthly_spend`, não de `AiCallUsage` @spec:AC-8.2.1", async () => {
    vi.stubEnv("ASSISTANT_MONTHLY_BUDGET_CENTS", TETO_BAIXO);
    h.gastoMicros = 1_500_000;

    await tetoGlobalCruzado(PERIODO);

    expect(h.ultimoSql).toContain("ai_monthly_spend");
    expect(h.ultimoSql).not.toContain("AiCallUsage");
  });
});

describe("a soma do teto é cacheada por 60s", () => {
  /**
   * 🔴 O CRITÉRIO, LITERAL: 10 requisições seguidas, UMA ida ao banco.
   *
   * ⚠️ São dez POSTs na rota de produção, não dez chamadas à função de cache —
   * o que o critério mede é o custo por REQUISIÇÃO. Sem cache, cada mensagem de
   * cada usuário de cada clínica vira uma agregação no Neon, que cobra hora de
   * compute acordado (o RUNBOOK do WhatsApp já registrou essa conta).
   */
  it("🔴 dez requisições seguidas, UMA consulta @spec:AC-8.2.2", async () => {
    vi.stubEnv("ASSISTANT_MONTHLY_BUDGET_CENTS", TETO_BAIXO);
    h.gastoMicros = 1_500_000;

    for (let i = 0; i < 10; i += 1) {
      const res = await POST(pedido() as never);
      expect(res.status).toBe(503);
    }

    expect(h.idasAoBanco).toBe(1);
  });

  /**
   * ⚠️ A FRONTEIRA, SEM RELÓGIO. `tetoGlobalCruzado` recebe `agora` na
   * assinatura de produção — o parâmetro existe para que a janela seja
   * exercitada por VALOR, não por espera. `sleep` aqui traria um limiar que a
   * máquina não respeita, que é exatamente o modo de falha do `AC-7.1.7`.
   */
  it("🔴 em 59.999ms ainda é cache; em 60.000ms relê — o limite é inclusivo @spec:AC-8.2.2", async () => {
    vi.stubEnv("ASSISTANT_MONTHLY_BUDGET_CENTS", TETO_ALTO);
    h.gastoMicros = 1_000;
    const t0 = 1_700_000_000_000;

    await tetoGlobalCruzado(PERIODO, t0);
    expect(h.idasAoBanco).toBe(1);

    await tetoGlobalCruzado(PERIODO, t0 + CACHE_DO_TETO_MS - 1);
    expect(h.idasAoBanco).toBe(1);

    await tetoGlobalCruzado(PERIODO, t0 + CACHE_DO_TETO_MS);
    expect(h.idasAoBanco).toBe(2);
  });

  /**
   * ☠️ O CACHE É POR PERÍODO. Sem isso, a primeira hora de todo mês responderia
   * com o gasto do mês anterior — e o assistente nasceria desligado em todo dia
   * 1º, para todo mundo.
   */
  it("☠️ a virada do mês não reusa a memória do mês anterior @spec:AC-8.2.2", async () => {
    vi.stubEnv("ASSISTANT_MONTHLY_BUDGET_CENTS", TETO_ALTO);
    h.gastoMicros = 1_000;
    const t0 = 1_700_000_000_000;

    await tetoGlobalCruzado("2026-08", t0);
    expect(h.idasAoBanco).toBe(1);

    await tetoGlobalCruzado("2026-09", t0 + 1);
    expect(h.idasAoBanco).toBe(2);
  });

  /**
   * ⚠️ SEM TETO NÃO SE CONSULTA O BANCO. A guarda vem antes da leitura, e isso
   * é economia real: sem a env, toda mensagem pagaria uma agregação para
   * descobrir que não há com o que comparar.
   */
  it("sem teto configurado o banco nem é consultado @spec:AC-8.2.2", async () => {
    vi.stubEnv("ASSISTANT_MONTHLY_BUDGET_CENTS", undefined);
    h.gastoMicros = 999_999_999;

    expect(await tetoGlobalCruzado(PERIODO)).toBe(false);
    expect(h.idasAoBanco).toBe(0);
  });
});

describe("o 503 do teto é estado de PRODUTO, não erro (D113)", () => {
  /**
   * ⚠️ O critério diz "503 com o TEXTO DE TETO". O código do corpo é
   * `budget_exceeded`; o texto que a pessoa lê mora no mapa da interface. Este
   * caso amarra os dois — um código sem texto correspondente devolveria uma
   * tela muda, que é o que a D113 proíbe por escrito ("nunca um 500 nem um
   * silêncio").
   */
  it("o código devolvido tem texto de produto, e ele NÃO oferece tentar de novo", () => {
    const texto = TEXTO_DA_RECUSA.budget_exceeded;

    expect(texto.titulo).toBeTruthy();
    expect(texto.corpo).toBeTruthy();
    expect(texto.podeTentarDeNovo).toBe(false);
  });
});

/**
 * ☠️ AS DUAS FALHAS QUE PODEM DESLIGAR O FREIO SEM NINGUEM VER — gate
 * `testar-sistema:falhas` do sprint 8.
 *
 * O teto e a UNICA rede do caixa numa fase sem receita (D113). As duas
 * dependencias dele podem cair, e as consequencias sao OPOSTAS de proposito.
 */
describe("falhas em volta do teto", () => {
  /**
   * ⚠️ FAIL-OPEN, DECLARADO. Banco fora do ar devolve `false` (nao cruzado) e
   * loga. Fechar por indisponibilidade transformaria um problema de
   * infraestrutura numa parada de produto, e a franquia por clinica (D112)
   * continua como segunda rede.
   *
   * ⛔ E este caso existe para que a escolha continue sendo uma ESCOLHA: quem um
   * dia achar que "na duvida, feche" precisa ler o porque antes de inverter.
   */
  it("banco fora do ar: o teto NAO e aplicado, e a rota segue (fail-OPEN declarado)", async () => {
    vi.stubEnv("ASSISTANT_MONTHLY_BUDGET_CENTS", TETO_BAIXO);
    h.leituraExplode = true;

    expect(await tetoGlobalCruzado(PERIODO)).toBe(false);

    _resetCacheDoTeto();
    const res = await POST(pedido() as never);
    // 401 = passou da porta e chegou ao gate de sessao.
    expect(res.status).toBe(401);
  });

  /**
   * 🔴 O INVARIANTE QUE NAO PODE CAIR: **nada que exista para AVISAR decide se o
   * freio vale.**
   *
   * O alerta da D130 mora DENTRO de `tetoGlobalCruzado`, e tem `try/catch`
   * proprio — achado do `evaluator` na 1a rodada do sprint 7. A primeira versao
   * deixava o `await` solto dentro do `try` que protege a LEITURA: bastaria o
   * aviso passar a lancar para o `catch` de baixo devolver `false`, o teto
   * deixar de ser aplicado, e o log culpar *"nao consegui ler o gasto do mes"*
   * — sobre uma leitura que funcionou.
   *
   * Aqui o alerta explode de verdade e o teto CONTINUA valendo.
   */
  it("🔴 o alerta da D130 falhando NAO desliga o teto", async () => {
    vi.stubEnv("ASSISTANT_MONTHLY_BUDGET_CENTS", TETO_BAIXO);
    h.gastoMicros = 1_500_000;
    h.alertaExplode = true;

    expect(await tetoGlobalCruzado(PERIODO)).toBe(true);

    _resetCacheDoTeto();
    const res = await POST(pedido() as never);
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("budget_exceeded");
  });

  /**
   * ⚠️ A falha de leitura NAO envenena o cache: a proxima chamada tenta de novo
   * em vez de herdar um `false` gravado. Sem isto, um blip de rede desligaria o
   * teto pela janela inteira de 60s.
   */
  /**
   * 🟡 B422 — o log do fail-open nao dizia NADA.
   *
   * A assinatura e `error(mensagem, erro, campos)`, e a chamada passava o objeto
   * de CAMPOS na posicao do ERRO: o `scrubError` de um objeto comum devolve
   * `{ errorName: "NaoErro", message: "[object Object]" }`, e o slot de campos
   * ficava vazio, entao o periodo tambem sumia.
   *
   * ⛔ A pior combinacao possivel: a UNICA linha que anuncia "o teto global NAO
   * foi aplicado" chegava ao Sentry sem nome de erro, sem mensagem e sem
   * periodo. Quem investigasse a conta estourada nao teria por onde comecar.
   */
  it("🟡 o log do fail-open nomeia o ERRO e o PERIODO (B422)", async () => {
    vi.stubEnv("ASSISTANT_MONTHLY_BUDGET_CENTS", TETO_BAIXO);
    h.leituraExplode = true;

    const capturado: unknown[] = [];
    const original = console.error;
    console.error = (...a: unknown[]) => void capturado.push(a.join(" "));
    try {
      await tetoGlobalCruzado(PERIODO);
    } finally {
      console.error = original;
    }

    const linha = capturado.map(String).find((l) => l.includes("teto global NAO foi aplicado") || l.includes("teto global NÃO foi aplicado") || l.includes("o teto global"));
    expect(linha, "a linha do fail-open nao foi emitida").toBeTruthy();
    // O nome do erro de verdade, e nao "NaoErro"/"[object Object]".
    expect(linha).toContain("Error");
    expect(linha).not.toContain("NaoErro");
    expect(linha).not.toContain("[object Object]");
    /*
     * ⚠️ O VALOR do periodo NAO aparece, e isso e desenho: o `scrub` da
     * observabilidade redige valor de campo (sai `periodo=[removido]`). O que
     * este caso mede e que o campo EXISTE — antes da B422 o slot de campos ia
     * vazio, entao nem a chave saia. E ela que diz ao Sentry que ha um periodo
     * a recuperar.
     */
    expect(linha).toContain("periodo=");
  });

  it("a falha de leitura nao fica em cache — a proxima tentativa vai ao banco", async () => {
    vi.stubEnv("ASSISTANT_MONTHLY_BUDGET_CENTS", TETO_BAIXO);
    h.leituraExplode = true;
    const t0 = 1_700_000_000_000;

    expect(await tetoGlobalCruzado(PERIODO, t0)).toBe(false);
    expect(h.idasAoBanco).toBe(1);

    h.leituraExplode = false;
    h.gastoMicros = 1_500_000;
    expect(await tetoGlobalCruzado(PERIODO, t0 + 1)).toBe(true);
    expect(h.idasAoBanco).toBe(2);
  });
});
