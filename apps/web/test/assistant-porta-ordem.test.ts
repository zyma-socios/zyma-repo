import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A ORDEM DOS GATES DA PORTA DO ASSISTENTE (Sprint 4, feature 4.2 — AC-4.2.1).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO GRAVA UMA SEQUÊNCIA EM VEZ DE CONFERIR CADA GATE
 *
 * Um teste por gate ("desligado dá 503", "sem franquia dá 429") passa em
 * QUALQUER ordem — inclusive na ordem errada. E a ordem é o critério: a
 * precedência do kill-switch nasceu do **B7**, onde o despacho por adapter vinha
 * ANTES da checagem de credencial utilizável, devolvia um cliente sem crédito e
 * derrubava a consulta para FALHOU.
 *
 * Então cada dublê ANOTA que foi consultado, e as asserções leem a lista. Uma
 * troca de ordem reprova mesmo que todos os gates continuem funcionando
 * isoladamente — que é exatamente a classe de defeito que o B7 foi.
 *
 * ⚠️ DIVERGÊNCIA DECLARADA, decidida pelo dono em 21/08/2026: a letra do
 * AC-4.2.1 põe o rate limit ANTES de sessão/assento/suspensão. É inimplementável
 * como está — os baldes são por USUÁRIO e por CLÍNICA (AC-4.2.4), e não há como
 * chavear por usuário antes de saber quem é o usuário. A ordem implementada é
 * kill-switch → teto → sessão/assento/suspensão → rate limit → franquia →
 * modelo, e o motivo inteiro está no docblock da rota.
 */

const h = vi.hoisted(() => ({
  sequencia: [] as string[],
  recusaDaPorta: null as string | null,
  auth: "ok" as "ok" | "401" | "403-suspensa" | "403-assento",
  ritmoUsuario: true,
  ritmoClinica: true,
  franquia: { ok: true, reason: "consumed" } as {
    ok: boolean;
    reason: string;
    used?: number;
    limit?: number;
  },
  adaptersInstanciados: 0,
  logs: [] as Array<{ msg: string; campos: unknown }>,
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/assistant/service", () => ({
  recusaDaPorta: async () => {
    h.sequencia.push(h.recusaDaPorta === "disabled" ? "kill-switch" : "teto-global");
    return h.recusaDaPorta;
  },
  construirAssistente: () => {
    /*
     * ☠️ O CONTADOR É O SPY DO AC-4.2.1. Ele conta INSTÂNCIAS de adapter, e o
     * critério exige que com `ASSISTANT_DISABLED=1` ele fique em zero.
     */
    h.sequencia.push("modelo");
    h.adaptersInstanciados += 1;
    return {
      ok: true as const,
      choice: "stub" as const,
      order: ["stub" as const],
      adapter: {
        async converse() {
          return {
            text: "Amanhã você tem 3 consultas.",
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
        },
      },
    };
  },
  consumoDaMensagem: () => ({ kind: "assistant", tenantId: "t1", refId: "m1" }),
}));

vi.mock("@/lib/app-context", () => ({
  getApiContext: async () => {
    h.sequencia.push("sessao/assento/suspensao");
    if (h.auth === "401") {
      return { ok: false as const, response: Response.json({ error: "unauthorized" }, { status: 401 }) };
    }
    if (h.auth === "403-suspensa") {
      return { ok: false as const, response: Response.json({ error: "tenant_suspended" }, { status: 403 }) };
    }
    if (h.auth === "403-assento") {
      return { ok: false as const, response: Response.json({ error: "forbidden" }, { status: 403 }) };
    }
    return {
      ok: true as const,
      ctx: { tenantId: "t1", userId: "u1", memberRole: "ADMIN,MEDICO" },
    };
  },
  apiForbidden: () => new Response("forbidden", { status: 403 }),
}));

vi.mock("@/lib/rate-limit", () => ({
  rateLimit: (chave: string) => {
    h.sequencia.push("rate-limit");
    if (chave.startsWith("assistant:u:")) return h.ritmoUsuario;
    return h.ritmoClinica;
  },
}));

vi.mock("@/lib/ai-quota", () => ({
  consumeAssistantMessage: async () => {
    h.sequencia.push("franquia");
    return h.franquia;
  },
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
      assistantMessage: {
        findMany: async () => [],
        create: async () => ({ id: "resposta-1" }),
      },
    }),
}));

vi.mock("@/lib/assistant/registry", () => ({ buildRegistry: () => [] }));
vi.mock("@/lib/assistant/surfaces", () => ({ resolverContexto: async () => ({ ok: false }) }));

vi.mock("@/lib/observability", () => ({
  log: {
    assistant: {
      info: (msg: string, campos: unknown) => h.logs.push({ msg, campos }),
      warn: (msg: string, campos: unknown) => h.logs.push({ msg, campos }),
      error: (msg: string, campos: unknown) => h.logs.push({ msg, campos }),
    },
  },
}));

const { POST } = await import("@/app/api/assistant/stream/route");

/** A pergunta que atravessa tudo — e que NÃO pode aparecer em log nenhum. */
const PERGUNTA = "a Maria Aparecida tem consulta amanhã? CPF 000.000.000-00";

function pedido(corpo: unknown = { mensagem: PERGUNTA, threadId: null, superficie: null }) {
  return new Request("http://localhost/api/assistant/stream", {
    method: "POST",
    body: JSON.stringify(corpo),
  }) as never;
}

/** Lê o SSE inteiro e devolve os eventos já parseados. */
async function lerEventos(res: Response): Promise<Array<Record<string, unknown>>> {
  const texto = await res.text();
  return texto
    .split("\n\n")
    .filter((b) => b.startsWith("data: "))
    .map((b) => JSON.parse(b.slice(6)) as Record<string, unknown>);
}

beforeEach(() => {
  h.sequencia.length = 0;
  h.logs.length = 0;
  h.recusaDaPorta = null;
  h.auth = "ok";
  h.ritmoUsuario = true;
  h.ritmoClinica = true;
  h.franquia = { ok: true, reason: "consumed" };
  h.adaptersInstanciados = 0;
});

/* ═══════════════════════════════════════════════════════════════════════════
 * AC-4.2.1 — a ordem
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("a ordem dos gates na porta (AC-4.2.1)", () => {
  it("@spec:AC-4.2.1 o caminho feliz consulta os gates NESTA ordem", async () => {
    const res = await POST(pedido());
    expect(res.status).toBe(200);
    await lerEventos(res);

    /*
     * `rate-limit` aparece duas vezes: um balde por usuário e um por clínica.
     * O que a asserção lê é a ordem RELATIVA dos marcos.
     */
    const marcos = h.sequencia.filter((s, i) => h.sequencia.indexOf(s) === i);
    expect(marcos).toEqual([
      "teto-global",
      "sessao/assento/suspensao",
      "rate-limit",
      "franquia",
      "modelo",
    ]);
  });

  it("@spec:AC-4.2.1 ASSISTANT_DISABLED=1: o adapter NÃO é instanciado (spy)", async () => {
    /*
     * ☠️ ESTE É O CRITÉRIO, e é a lição do B7 em uma linha: nada se constrói
     * antes de a requisição estar autorizada. O contador em ZERO é a prova.
     */
    h.recusaDaPorta = "disabled";
    const res = await POST(pedido());

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "disabled" });
    expect(h.adaptersInstanciados).toBe(0);
    /* E nem chegou a olhar a sessão — o kill-switch vem antes de tudo. */
    expect(h.sequencia).toEqual(["kill-switch"]);
  });

  it("@spec:AC-4.2.1 teto global cruzado: 503 e nenhum adapter", async () => {
    h.recusaDaPorta = "budget_exceeded";
    const res = await POST(pedido());

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "budget_exceeded" });
    expect(h.adaptersInstanciados).toBe(0);
    expect(h.sequencia).toEqual(["teto-global"]);
  });

  it("@spec:AC-4.2.1 franquia esgotada não instancia adapter nenhum", async () => {
    // O modelo é o ÚLTIMO gate: recusar na franquia tem de parar antes dele.
    h.franquia = { ok: false, reason: "exhausted", used: 500, limit: 500 };
    const res = await POST(pedido());

    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "quota_exhausted" });
    expect(h.adaptersInstanciados).toBe(0);
    expect(h.sequencia).not.toContain("modelo");
  });

  it("@spec:AC-4.2.1 rate limit estourado não chega nem à franquia", async () => {
    h.ritmoUsuario = false;
    const res = await POST(pedido());

    expect(res.status).toBe(429);
    expect(h.sequencia).not.toContain("franquia");
    expect(h.adaptersInstanciados).toBe(0);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * AC-4.2.4 — os dois 429
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("rate limit (AC-4.2.4)", () => {
  it("@spec:AC-4.2.4 a 11ª do USUÁRIO é 429 com código `user`", async () => {
    h.ritmoUsuario = false;
    const res = await POST(pedido());
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "rate_limited_user" });
  });

  it("@spec:AC-4.2.4 a 41ª da CLÍNICA é 429 com código `tenant`", async () => {
    h.ritmoClinica = false;
    const res = await POST(pedido());
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "rate_limited_tenant" });
  });

  it("@spec:AC-4.2.4 ☠️ os DOIS códigos são distintos — um 429 mudo faz repetir a ação barrada", async () => {
    /*
     * A distinção não é enfeite: quem estourou o próprio teto precisa ouvir
     * "você", e quem esbarrou no teto da clínica precisa ouvir "a clínica" — a
     * primeira pessoa espera um minuto, a segunda vai falar com o colega. Um
     * código só faria as duas repetirem a ação que acabou de ser recusada.
     */
    h.ritmoUsuario = false;
    const doUsuario = await (await POST(pedido())).json();
    h.sequencia.length = 0;
    h.ritmoUsuario = true;
    h.ritmoClinica = false;
    const daClinica = await (await POST(pedido())).json();

    expect(doUsuario.error).not.toBe(daClinica.error);
    expect(doUsuario.error).toContain("user");
    expect(daClinica.error).toContain("tenant");
  });

  it("@spec:AC-4.2.4 o teto do USUÁRIO é conferido antes do da clínica", async () => {
    // Se os dois estourarem, a pessoa ouve sobre o teto DELA — o que ela pode
    // resolver esperando — em vez de ser mandada procurar o colega errado.
    h.ritmoUsuario = false;
    h.ritmoClinica = false;
    expect((await (await POST(pedido())).json()).error).toBe("rate_limited_user");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * AC-4.2.5 — suspensão e assento
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("suspensão e assento (AC-4.2.5, invariante 8)", () => {
  it("@spec:AC-4.2.5 clínica suspensa → 403, sem exceção", async () => {
    /*
     * ⚠️ NÃO existe aqui a exceção da D65 (exportar acervo e abrir chamado
     * seguem abertos numa clínica suspensa). Aquela exceção existe para o ACERVO
     * do paciente; conversa com IA não é acervo — está escrito na invariante 8.
     */
    h.auth = "403-suspensa";
    const res = await POST(pedido());
    expect(res.status).toBe(403);
    expect(h.adaptersInstanciados).toBe(0);
  });

  it("@spec:AC-4.2.5 assento inativo → 403", async () => {
    h.auth = "403-assento";
    const res = await POST(pedido());
    expect(res.status).toBe(403);
    expect(h.adaptersInstanciados).toBe(0);
  });

  it("@spec:AC-4.2.5 sem sessão → 401", async () => {
    h.auth = "401";
    const res = await POST(pedido());
    expect(res.status).toBe(401);
    expect(h.sequencia).not.toContain("franquia");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * AC-4.2.7 — nenhum corpo de mensagem em log
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("o corpo da conversa não vaza (AC-4.2.7, invariante 5)", () => {
  it("@spec:AC-4.2.7 nada do que o usuário digitou aparece no log", async () => {
    /*
     * ☠️ A pergunta do fixture carrega nome de paciente e CPF de propósito — é o
     * que uma pessoa real digita. O log deste caminho leva ids, códigos e
     * contagens; o corpo, nunca.
     *
     * ⚠️ A asserção varre o log SERIALIZADO INTEIRO (mensagem + campos), e não
     * só o texto: foi por dentro de um campo estruturado que a família da B373
     * vazou PHI.
     */
    const res = await POST(pedido());
    await lerEventos(res);

    const tudo = JSON.stringify(h.logs);
    expect(h.logs.length).toBeGreaterThan(0); // anti-vácuo: houve log
    expect(tudo).not.toContain("Maria");
    expect(tudo).not.toContain("CPF");
    expect(tudo).not.toContain("000.000.000-00");
    expect(tudo).not.toContain("consultas"); // nem o texto da RESPOSTA
  });

  it("@spec:AC-4.2.7 e o log carrega o que serve para operar: ids e contagens", async () => {
    // O espelho do caso acima. Sem ele, "não vaza" seria satisfeito por não
    // logar nada — e aí o turno fica invisível para quem opera.
    const res = await POST(pedido());
    await lerEventos(res);

    const campos = h.logs[0]!.campos as Record<string, unknown>;
    expect(campos.tenantId).toBe("t1");
    expect(campos.threadId).toBe("th1");
    expect(campos.passos).toBe(0);
    expect(campos.incompleta).toBe(false);
    /* `reason` e não `erro`: o scrubbing raspa nomes fora da allowlist. */
    expect(campos).toHaveProperty("reason");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * O stream em si
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("o formato do stream", () => {
  it("abre com `inicio`, entrega `texto` e fecha com `fim`", async () => {
    const res = await POST(pedido());
    expect(res.headers.get("Content-Type")).toBe("text/event-stream");

    const eventos = await lerEventos(res);
    expect(eventos[0]!.t).toBe("inicio");
    expect(eventos.some((e) => e.t === "texto")).toBe(true);
    expect(eventos.at(-1)!.t).toBe("fim");
    expect(eventos.at(-1)!.incompleta).toBe(false);
  });

  it("corpo inválido é 400 e não gasta franquia", async () => {
    const res = await POST(pedido({ mensagem: "" }));
    expect(res.status).toBe(400);
    expect(h.sequencia).not.toContain("franquia");
  });

  it("mensagem gigante é recusada ANTES de virar custo", async () => {
    // Sem teto, um cliente empurra megabytes para dentro do prefixo do provedor
    // — que cobra por token e cujo 400 de contexto a gente paga para descobrir.
    const res = await POST(pedido({ mensagem: "x".repeat(5_000), threadId: null, superficie: null }));
    expect(res.status).toBe(400);
    expect(h.adaptersInstanciados).toBe(0);
  });
});
