import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * O QUE SERIA ENVIADO AO SENTRY quando o turno do assistente falha
 * (Sprint 4, feature 4.2 — AC-4.2.7 / invariante 5).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ESTE ARQUIVO INSPECIONA O PAYLOAD, NÃO O CÓDIGO
 *
 * O critério pede exatamente isto: *"teste com o transporte do Sentry mockado
 * inspeciona o que seria enviado"*. A diferença não é preciosismo — a promessa
 * "não vaza" só é verificável olhando o objeto que sairia pela rede. Ler o
 * código prova que ninguém escreveu `mensagem:` de propósito; não prova que o
 * corpo não chegou lá por dentro de um `cause`, de um `stack` ou de um campo
 * estruturado.
 *
 * ⚠️ E FOI POR DENTRO DO `cause` QUE QUASE ESCAPOU no sprint 1: o Sentry
 * SERIALIZA a cadeia de `cause`, então um erro de provedor preservado como
 * causa reabriria a porta por baixo do pano. Os adapters largam o `cause` de
 * propósito, e este arquivo é a segunda rede.
 *
 * ⚠️ O turno que FALHA é o mais perigoso do produto neste quesito: é o momento
 * em que "manda o contexto junto para facilitar a depuração" parece a coisa
 * certa a fazer.
 */

const h = vi.hoisted(() => ({
  capturados: [] as Array<{ erro: unknown; opcoes: unknown }>,
  logs: [] as Array<unknown>,
  falhaDoProvedor: true,
}));

vi.mock("server-only", () => ({}));

/** O TRANSPORTE dublado — é ele que responde "o que sairia daqui?". */
vi.mock("@sentry/nextjs", () => ({
  captureException: (erro: unknown, opcoes: unknown) => {
    h.capturados.push({ erro, opcoes });
    return "evt-1";
  },
}));

vi.mock("@/lib/assistant/service", () => ({
  recusaDaPorta: async () => null,
  construirAssistente: () => ({
    ok: true as const,
    choice: "stub" as const,
    order: ["stub" as const],
    adapter: {
      chamadas: 0,
      async converse() {
        this.chamadas += 1;
        if (this.chamadas === 1) {
          return {
            text: "Deixa eu ver a agenda da Maria Aparecida. ",
            toolCalls: [],
            stopReason: "end" as const,
            usage: {
              provider: "stub",
              model: "stub-1",
              inputTokens: 1,
              outputTokens: 1,
              cacheWriteTokens: 0,
              cacheReadTokens: 0,
            },
          };
        }
        throw new Error("nunca");
      },
    },
  }),
  consumoDaMensagem: () => ({ kind: "assistant", tenantId: "t1", refId: "m1" }),
}));

vi.mock("@/lib/app-context", () => ({
  getApiContext: async () => ({
    ok: true as const,
    ctx: { tenantId: "t1", userId: "u1", memberRole: "ADMIN,MEDICO" },
  }),
  apiForbidden: () => new Response("forbidden", { status: 403 }),
}));

vi.mock("@/lib/rate-limit", () => ({ rateLimit: () => true }));
vi.mock("@/lib/ai-quota", () => ({
  consumeAssistantMessage: async () => ({ ok: true, reason: "consumed", used: 1 }),
}));

vi.mock("@repo/db", () => ({
  withTenant: async (_t: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      organization: { findUnique: async () => ({ name: "Clínica Teste" }) },
      assistantThread: {
        findFirst: async () => null,
        create: async () => ({ id: "th1" }),
        update: async () => ({ id: "th1" }),
      },
      assistantMessage: { findMany: async () => [], create: async () => ({ id: "r1" }) },
    }),
}));

vi.mock("@/lib/assistant/registry", () => ({ buildRegistry: () => [] }));
vi.mock("@/lib/assistant/surfaces", () => ({ resolverContexto: async () => ({ ok: false }) }));

/**
 * O laço é dublado para PRODUZIR a falha — o que está sob teste aqui é o que a
 * rota manda ao Sentry, não como o laço falha (isso é `loop.test.ts`).
 */
vi.mock("@/lib/assistant/loop", () => ({
  executarLaco: async (entrada: { onEvento: (e: unknown) => void }) => {
    if (!h.falhaDoProvedor) {
      return { texto: "tudo certo", passos: 0, incompleta: false, tetoAtingido: false, erro: null, horariosSuspeitos: [], propostasCriadas: [] };
    }
    entrada.onEvento({ tipo: "texto", texto: "Deixa eu ver a agenda da Maria Aparecida. " });
    entrada.onEvento({ tipo: "erro", reason: "unavailable" });
    return {
      texto: "Deixa eu ver a agenda da Maria Aparecida. ",
      passos: 1,
      incompleta: true,
      tetoAtingido: false,
      horariosSuspeitos: [], propostasCriadas: [],
      erro: "unavailable",
    };
  },
}));

/*
 * ⚠️ A DSN precisa existir ANTES do import: `captureIssue` sai cedo sem ela, e
 * o arquivo inteiro passaria a vácuo — provando "não vazou" porque nada foi
 * enviado. É a mesma armadilha do `STRIPE_SECRET_KEY` na bancada da franquia.
 */
process.env.NEXT_PUBLIC_SENTRY_DSN ||= "https://exemplo@sentry.invalido/1";

const { POST } = await import("@/app/api/assistant/stream/route");

const PERGUNTA =
  "a Maria Aparecida da Silva tem consulta amanhã? o CPF dela é 000.000.000-00 e o telefone 11999998888";

function pedido() {
  return new Request("http://localhost/api/assistant/stream", {
    method: "POST",
    body: JSON.stringify({ mensagem: PERGUNTA, threadId: null, superficie: null }),
  }) as never;
}

async function drenar(res: Response) {
  await res.text();
  // `captureIssue` é chamado sem `await` (não pode atrasar o stream) e faz um
  // `import()` dinâmico do SDK. Um tick não basta; dois bastam.
  await new Promise((r) => setTimeout(r, 0));
  await new Promise((r) => setTimeout(r, 0));
}

beforeEach(() => {
  h.capturados.length = 0;
  h.logs.length = 0;
  h.falhaDoProvedor = true;
});

describe("o payload do Sentry no turno que falhou (AC-4.2.7)", () => {
  it("@spec:AC-4.2.7 houve captura — o arquivo não passa a vácuo", async () => {
    /*
     * ☠️ A GUARDA ANTI-VÁCUO, e ela é o caso mais importante daqui. Todas as
     * asserções abaixo são do tipo `not.toContain` — e `not.toContain` é
     * satisfeito por um payload que nunca existiu. Sem este caso, uma DSN
     * ausente, um mock errado ou um `captureIssue` que deixou de ser chamado
     * fariam o arquivo inteiro ficar verde afirmando o oposto do que testa.
     */
    await drenar(await POST(pedido()));
    expect(h.capturados.length).toBe(1);
  });

  it("@spec:AC-4.2.7 nada do que o USUÁRIO digitou vai no payload", async () => {
    await drenar(await POST(pedido()));

    const enviado = JSON.stringify(h.capturados, (_k, v) =>
      v instanceof Error ? { name: v.name, message: v.message, stack: v.stack, cause: v.cause } : v,
    );
    expect(enviado).not.toContain("Maria");
    expect(enviado).not.toContain("Aparecida");
    expect(enviado).not.toContain("000.000.000-00");
    expect(enviado).not.toContain("11999998888");
  });

  it("@spec:AC-4.2.7 nem o texto que a ASSISTENTE já tinha respondido", async () => {
    // A resposta parcial é persistida (AC-4.2.6) e mostrada na tela — mas ela é
    // texto gerado sobre dado da clínica, e o Sentry é um terceiro.
    await drenar(await POST(pedido()));
    const enviado = JSON.stringify(h.capturados, (_k, v) =>
      v instanceof Error ? { name: v.name, message: v.message, stack: v.stack, cause: v.cause } : v,
    );
    expect(enviado).not.toContain("Deixa eu ver");
  });

  it("@spec:AC-4.2.7 o `cause` vai VAZIO — é por ele que o Sentry serializa a cadeia", async () => {
    await drenar(await POST(pedido()));
    const erro = h.capturados[0]!.erro as Error;
    expect(erro).toBeInstanceOf(Error);
    expect(erro.cause).toBeUndefined();
  });

  it("@spec:AC-4.2.7 e o que VAI é o que serve para operar: classe, ids e contagens", async () => {
    /*
     * O espelho. Sem este caso, "não vaza" seria satisfeito por não mandar nada
     * — e aí o turno que falhou fica invisível para quem opera, que é o outro
     * jeito de errar.
     */
    await drenar(await POST(pedido()));
    const { erro, opcoes } = h.capturados[0]!;

    /*
     * ⚠️ A asserção mede a PROPRIEDADE, não a frase. Ela era
     * `toBe("assistant.unavailable")` — a mensagem exata do `Error` sintético
     * que a rota constrói — e passou a reprovar quando o achado **V2** do gate
     * `verificar-seguranca:full` (4ª rodada) mandou `captureIssue` REDUZIR o
     * erro antes de entregá-lo ao Sentry: a mensagem do objeto de erro é texto
     * livre e não atravessa mais, porque é ali que o Prisma ecoa a linha
     * gravada, com nome de paciente dentro.
     *
     * O que precisa continuar verdadeiro é o que este caso sempre quis dizer:
     * quem abre o painel consegue nomear a falha. A CLASSE dela sobrevive.
     */
    expect((erro as Error).message, "não dá para saber QUE falha foi").toContain("unavailable");
    const ctx = (opcoes as { contexts: { zyma: Record<string, unknown> } }).contexts.zyma;
    expect(ctx.tenantId).toBe("t1");
    expect(ctx.threadId).toBe("th1");
    expect(ctx.passos).toBe(1);
    expect(ctx.incompleta).toBe(true);
  });

  it("@spec:AC-4.2.7 turno que deu certo NÃO vira evento no Sentry", async () => {
    // Ruído em canal de alerta é o que faz alerta parar de ser lido.
    h.falhaDoProvedor = false;
    await drenar(await POST(pedido()));
    expect(h.capturados.length).toBe(0);
  });
});
