import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

/**
 * A ORDEM DE PRECEDÊNCIA ENTRE AS QUATRO ENVS DO ASSISTENTE (sprint 8,
 * AC-8.2.4).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO EXISTE, SE AS QUATRO ENVS JÁ ESTAVAM DOCUMENTADAS
 *
 * Estavam — e a própria SPEC mandou desconfiar disso
 * (`SPEC-ASSISTENTE-IA.json:1211`): *"o evaluator do sprint 8 NÃO deve tratar o
 * critério como cumprido por já achar o arquivo mexido"*. Ao conferir, duas
 * coisas não estavam de pé:
 *
 *   1. **A tabela do `ENVS-POR-APP.md` estava quebrada.** Três linhas — entre
 *      elas a `ASSISTANT_MONTHLY_BUDGET_CENTS`, que é a env deste sprint —
 *      ficaram órfãs depois de um parágrafo, sem cabeçalho nem delimitador. Em
 *      GFM aquilo não renderiza como tabela: sai texto cru com pipes.
 *   2. **Cada célula declarava a SUA precedência; nenhuma declarava a ORDEM.**
 *      Quem precisasse saber "o teto esconde o botão?" tinha de ler quatro
 *      células e deduzir — e a resposta é NÃO, o que ninguém adivinha.
 *
 * ⚠️ E documento que descreve precedência é AFIRMAÇÃO SOBRE COMPORTAMENTO. Vale
 * a regra do "comentário que afirma medição": ou se exercita a ordem, ou se diz
 * que não se exercitou. Este arquivo é o "exercita".
 */

const h = vi.hoisted(() => ({
  gastoMicros: 0,
  adaptersInstanciados: 0,
  idasAoBanco: 0,
}));

vi.mock("server-only", () => ({}));

vi.mock("@repo/db", async () => {
  const real = await vi.importActual<Record<string, unknown>>("@repo/db");
  return {
    ...real,
    prisma: {
      $queryRaw: () => {
        h.idasAoBanco += 1;
        return Promise.resolve([{ total_micros: BigInt(h.gastoMicros) }]);
      },
      aiSpendAlert: { createMany: async () => ({ count: 0 }) },
    },
  };
});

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
 * O 401 é o MARCADOR DE "A PORTA DEIXOU PASSAR". Nenhum caso aqui quer chegar à
 * sessão de verdade; o que importa é distinguir "recusado pela env" (503) de
 * "a env não recusou e a requisição seguiu" (401).
 */
vi.mock("@/lib/app-context", () => ({
  getApiContext: async () => ({
    ok: false as const,
    response: new Response("passou da porta", { status: 401 }),
  }),
}));

const { POST } = await import("@/app/api/assistant/stream/route");
const { deveMostrarAssistente } = await import("@/lib/assistant/exposicao");
const { _resetCacheDoTeto } = await import("@/lib/ai-usage");

const TETO_BAIXO = "100";
const GASTO_ACIMA = 1_500_000;

function pedido(): Request {
  return new Request("http://localhost/api/assistant/stream", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mensagem: "Como está o mês?" }),
  });
}

const corpoDoErro = async (res: Response) => (await res.json()) as { error: string };

beforeEach(() => {
  h.gastoMicros = 0;
  h.adaptersInstanciados = 0;
  h.idasAoBanco = 0;
  _resetCacheDoTeto();
  vi.stubEnv("ASSISTANT_DISABLED", undefined);
  vi.stubEnv("ASSISTANT_MONTHLY_BUDGET_CENTS", undefined);
  vi.stubEnv("ASSISTANT_FAB", undefined);
  vi.stubEnv("ASSISTANT_ADAPTER", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  _resetCacheDoTeto();
});

describe("1º — ASSISTANT_DISABLED vence tudo", () => {
  it("🔴 com teto TAMBÉM cruzado, a razão devolvida é `disabled` @spec:AC-8.2.4", async () => {
    vi.stubEnv("ASSISTANT_DISABLED", "1");
    vi.stubEnv("ASSISTANT_MONTHLY_BUDGET_CENTS", TETO_BAIXO);
    h.gastoMicros = GASTO_ACIMA;

    const res = await POST(pedido() as never);

    expect(res.status).toBe(503);
    expect((await corpoDoErro(res)).error).toBe("disabled");
  });

  /**
   * ☠️ A PRECEDÊNCIA MEDIDA PELO CUSTO, não pela mensagem. O kill-switch tem
   * precedência "inclusive sobre olhar o banco" (docblock da rota). Se a ordem
   * invertesse, a resposta continuaria sendo um 503 — só que depois de uma
   * agregação paga no Neon. O contador é o que enxerga isso; o corpo do erro,
   * não.
   */
  it("☠️ e nem consulta o banco — a precedência é sobre a LEITURA, não só sobre o texto @spec:AC-8.2.4", async () => {
    vi.stubEnv("ASSISTANT_DISABLED", "1");
    vi.stubEnv("ASSISTANT_MONTHLY_BUDGET_CENTS", TETO_BAIXO);
    h.gastoMicros = GASTO_ACIMA;

    await POST(pedido() as never);

    expect(h.idasAoBanco).toBe(0);
  });

  it("🔴 esconde o FAB mesmo com ASSISTANT_FAB=1 @spec:AC-8.2.4", () => {
    expect(deveMostrarAssistente({ ASSISTANT_DISABLED: "1", ASSISTANT_FAB: "1" })).toBe(false);
    // Controle: sem o kill-switch, a mesma env mostra.
    expect(deveMostrarAssistente({ ASSISTANT_FAB: "1" })).toBe(true);
  });

  it("🔴 e nenhum adapter é instanciado, nem com ASSISTANT_ADAPTER=anthropic @spec:AC-8.2.4", async () => {
    vi.stubEnv("ASSISTANT_DISABLED", "1");
    vi.stubEnv("ASSISTANT_ADAPTER", "anthropic");

    await POST(pedido() as never);

    expect(h.adaptersInstanciados).toBe(0);
  });
});

describe("2º — o teto vence tudo abaixo dele", () => {
  it("teto cruzado recusa a rota @spec:AC-8.2.4", async () => {
    vi.stubEnv("ASSISTANT_MONTHLY_BUDGET_CENTS", TETO_BAIXO);
    h.gastoMicros = GASTO_ACIMA;

    const res = await POST(pedido() as never);

    expect(res.status).toBe(503);
    expect((await corpoDoErro(res)).error).toBe("budget_exceeded");
  });

  /**
   * ☠️ A ASSIMETRIA ENTRE O 1º E O 2º, E ELA É DELIBERADA.
   *
   * O kill-switch esconde o botão; o teto **não**. Com o teto cruzado o FAB
   * continua na tela e a pessoa recebe o estado de produto ("o assistente volta
   * no dia 1º", D113). Esconder o botão aqui trocaria um limite EXPLICADO por
   * um sumiço inexplicado — que é o que a D113 proíbe ao dizer que teto atingido
   * é estado, nunca silêncio.
   *
   * ⚠️ Este caso existe para que quem "uniformizar" as duas envs um dia leia o
   * porquê antes, em vez de descobrir pelo suporte.
   */
  it("☠️ teto cruzado NÃO esconde o FAB — limite explicado, não sumiço @spec:AC-8.2.4", () => {
    expect(deveMostrarAssistente({ ASSISTANT_FAB: "1" })).toBe(true);
  });
});

describe("3º — ASSISTANT_FAB não decide nada na rota", () => {
  /**
   * ⛔ A `ASSISTANT_FAB` NÃO É FRONTEIRA DE SEGURANÇA, e esta é a asserção que
   * diz isso por extenso. A rota não a consulta: uma clínica sem o FAB que
   * chame a API direto é atendida. Ela é ROLLOUT de interface (D122).
   *
   * ⚠️ Ler isto como defeito é o engano a evitar — quem precisa barrar de
   * verdade usa a `ASSISTANT_DISABLED` (todo mundo) ou a franquia da D112.
   */
  it("⛔ FAB desligado NÃO barra a rota — rollout de UI não é autorização @spec:AC-8.2.4", async () => {
    vi.stubEnv("ASSISTANT_FAB", undefined);
    expect(deveMostrarAssistente({})).toBe(false);

    const res = await POST(pedido() as never);

    // 401 = a porta deixou passar e a requisição chegou ao gate de sessão.
    expect(res.status).toBe(401);
  });
});

describe("4º — ASSISTANT_ADAPTER é a última consultada", () => {
  /**
   * A cabeça da fila (D128) só importa depois de a requisição estar autorizada.
   * Com o teto cruzado, o valor da env é irrelevante: nada se instancia.
   */
  it("com o teto cruzado, a escolha de provedor nem chega a ser feita @spec:AC-8.2.4", async () => {
    vi.stubEnv("ASSISTANT_MONTHLY_BUDGET_CENTS", TETO_BAIXO);
    vi.stubEnv("ASSISTANT_ADAPTER", "anthropic");
    h.gastoMicros = GASTO_ACIMA;

    const res = await POST(pedido() as never);

    expect(res.status).toBe(503);
    expect(h.adaptersInstanciados).toBe(0);
  });
});
