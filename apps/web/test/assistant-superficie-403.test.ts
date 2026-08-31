import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A METADE QUE PROTEGE DO `AC-6.1.3`: A ROTA CHAMADA DIRETO DEVOLVE 403.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO EXISTE ALÉM DO TESTE DO BOTÃO
 *
 * O critério pede DUAS coisas, e a segunda não é redundância da primeira:
 * "o botão não renderiza para quem não pode ver a superfície" é o que o
 * `ask-about-button.test.tsx` mede, e provar só isso seria provar que o
 * CLIENTE ESCONDE. Cliente não é trava. Quem chama `curl` na rota não passa
 * por componente nenhum.
 *
 * ⚠️ E É A ROTA DE VERDADE. Um dublê de `resolverContexto` devolvendo 403
 * provaria que eu chamo o que mandei chamar, não que a rota recusa: o gate mora
 * no arquivo da rota, ANTES da franquia, e é ele que está sob teste. Os dublês
 * aqui são só as bordas (sessão, banco, provedor, ritmo).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ AS TRÊS RESPOSTAS QUE PRECISAM SER DIFERENTES
 *
 *   superfície conhecida + sem permissão → 403 `surface_forbidden`
 *   superfície conhecida + com permissão → 200, com o contexto resolvido
 *   superfície DESCONHECIDA .............. → 200, contexto engolido para `null`
 *
 * A terceira é a que se erra: responder 403 a um id inventado CONTA que ele
 * existe para alguém, e é a mesma classe de vazamento do "sem permissão" no
 * lugar de "não encontrei". Um teste que só afirmasse "403 para quem não pode"
 * passaria com essa porta aberta.
 */

const h = vi.hoisted(() => ({
  memberRole: "ADMIN" as string,
  franquiaConsumida: 0,
  superficiesResolvidas: [] as string[],
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/assistant/service", () => ({
  recusaDaPorta: async () => null,
  construirAssistente: () => ({
    ok: true as const,
    choice: "stub" as const,
    order: ["stub" as const],
    adapter: {
      async converse() {
        return {
          text: "Entraram R$ 12.400 em agosto.",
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
  }),
  consumoDaMensagem: () => ({ kind: "assistant", tenantId: "t1", refId: "m1" }),
}));

vi.mock("@/lib/app-context", () => ({
  getApiContext: async () => ({
    ok: true as const,
    ctx: { tenantId: "t1", userId: "u1", memberRole: h.memberRole },
  }),
  apiForbidden: () => new Response("forbidden", { status: 403 }),
}));

vi.mock("@/lib/rate-limit", () => ({ rateLimit: () => true }));

vi.mock("@/lib/ai-quota", () => ({
  consumeAssistantMessage: async () => {
    h.franquiaConsumida += 1;
    return { ok: true, reason: "consumed" };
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
  lerProposta: async () => null,
}));

vi.mock("@/lib/assistant/registry", () => ({ buildRegistry: () => [] }));

/*
 * ⚠️ O RESOLVEDOR É DUBLADO, MAS O GATE NÃO. O que este arquivo mede é a
 * decisão da ROTA (403 antes da franquia), e ela acontece antes de qualquer
 * resolução. O dublê existe para não arrastar banco para dentro do teste, e ele
 * ANOTA o que recebeu: é assim que se afirma que a rota nem chegou a resolver
 * quando recusou.
 */
vi.mock("@/lib/assistant/surfaces", () => ({
  resolverContexto: async (_ctx: unknown, pedido: { id: string }) => {
    h.superficiesResolvidas.push(pedido.id);
    return { ok: true as const, texto: "Resumo financeiro de 2026-08: receita R$ 12.400,00." };
  },
}));

vi.mock("@/lib/observability", () => ({
  captureIssue: () => {},
  log: { assistant: { info: () => {}, warn: () => {}, error: () => {} } },
}));

const { POST } = await import("@/app/api/assistant/stream/route");

function pedido(superficie: unknown) {
  return new Request("http://localhost/api/assistant/stream", {
    method: "POST",
    body: JSON.stringify({
      mensagem: "O que explica o resultado de agosto?",
      threadId: null,
      superficie,
    }),
  }) as never;
}

beforeEach(() => {
  h.memberRole = "ADMIN";
  h.franquiaConsumida = 0;
  h.superficiesResolvidas.length = 0;
});

describe("a rota chamada direto devolve 403 (AC-6.1.3, a metade que protege)", () => {
  it("@spec:AC-6.1.3 ☠️ SECRETARIA pedindo `financeiro.resumo` recebe 403", async () => {
    h.memberRole = "SECRETARIA";
    const res = await POST(pedido({ id: "financeiro.resumo", params: { periodo: "2026-08" } }));

    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toEqual({ error: "surface_forbidden" });
  });

  it("@spec:AC-6.1.3 ☠️ o MEDICO puro também: `read_own` não é `read_all`", async () => {
    h.memberRole = "MEDICO";
    const res = await POST(pedido({ id: "financeiro.resumo", params: { periodo: "2026-08" } }));

    expect(res.status).toBe(403);
  });

  it("@spec:AC-6.1.3 ☠️ e a recusa NÃO cobra a franquia da clínica", async () => {
    /*
     * ☠️ A ORDEM É UM CRITÉRIO DE DINHEIRO, não estilo. A franquia é idempotente
     * por `messageId` e não é estornável: recusar DEPOIS de debitar cobraria do
     * usuário um turno que nunca aconteceu. Mover o gate para baixo do passo 5
     * não deixaria nenhum dos casos acima vermelho — só este.
     */
    h.memberRole = "SECRETARIA";
    await POST(pedido({ id: "financeiro.resumo", params: { periodo: "2026-08" } }));

    expect(h.franquiaConsumida).toBe(0);
    expect(h.superficiesResolvidas).toEqual([]);
  });

  it("@spec:AC-6.1.3 quem PODE ver segue em frente — a guarda anti-vácuo", async () => {
    h.memberRole = "ADMIN";
    const res = await POST(pedido({ id: "financeiro.resumo", params: { periodo: "2026-08" } }));

    expect(res.status).toBe(200);
    expect(h.superficiesResolvidas).toEqual(["financeiro.resumo"]);
  });

  it("@spec:AC-6.1.3 ☠️ a SECRETARIA PODE ver `dashboard.kpis` — o 403 é por superfície, não por papel", async () => {
    /*
     * Sem este caso, um gate que recusasse a recepção em TODA superfície
     * passaria nos três primeiros. O par de `dashboard.kpis` é o piso que os
     * três papéis têm (D147), e o recorte do caixa acontece lá dentro.
     */
    h.memberRole = "SECRETARIA";
    const res = await POST(pedido({ id: "dashboard.kpis", params: {} }));

    expect(res.status).toBe(200);
    expect(h.superficiesResolvidas).toEqual(["dashboard.kpis"]);
  });
});

describe("☠️ id desconhecido NÃO vira 403 — senão o 403 conta que ele existe", () => {
  it("@spec:AC-6.1.3 superfície inventada segue como 200, com o contexto engolido", async () => {
    h.memberRole = "SECRETARIA";
    const res = await POST(pedido({ id: "financeiro.inventado", params: {} }));

    /*
     * ⚠️ A ASSERÇÃO É `not 403`, e é ela que mede a ORDEM. Se o gate usasse
     * `!podeVerSuperficie(...)` sozinho — sem o `superficieExiste` antes —, este
     * caso viraria 403 e um atacante descobriria o registro inteiro pela
     * diferença entre as respostas. O 400 do id desconhecido continua
     * acontecendo mais adiante, e continua sendo ENGOLIDO: contexto é enfeite
     * útil, não pode derrubar a conversa.
     */
    expect(res.status).not.toBe(403);
    expect(res.status).toBe(200);
  });

  it("@spec:AC-6.1.3 e as chaves herdadas de `Object.prototype` também não vazam 403", async () => {
    h.memberRole = "SECRETARIA";
    for (const id of ["__proto__", "constructor", "toString", "hasOwnProperty"]) {
      const res = await POST(pedido({ id, params: {} }));
      expect(res.status, `id: ${id}`).not.toBe(403);
    }
  });
});

describe("sem superfície, nada muda (não-regressão do sprint 4)", () => {
  it("conversa sem contexto de tela continua respondendo 200", async () => {
    h.memberRole = "SECRETARIA";
    const res = await POST(pedido(null));

    expect(res.status).toBe(200);
    expect(h.superficiesResolvidas).toEqual([]);
  });
});
