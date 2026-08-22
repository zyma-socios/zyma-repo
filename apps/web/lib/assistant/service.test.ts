import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * O COMPOSITION ROOT do assistente (Sprint 4, feature 4.2 — AC-4.2.1).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ESTE ARQUIVO ESPIONA A FÁBRICA DO ADAPTER, NÃO A FUNÇÃO QUE A CHAMA
 *
 * `assistant-porta-ordem.test.ts` prova que a ROTA não chega ao passo do modelo
 * quando um gate anterior recusa. É verdadeiro e é insuficiente para o
 * AC-4.2.1, que afirma algo mais forte: *"com `ASSISTANT_DISABLED=1` o adapter
 * NÃO é instanciado (spy prova)"*.
 *
 * A diferença importa porque o kill-switch é conferido em DOIS lugares — na
 * porta (`recusaDaPorta`) e dentro do `buildAssistant`, como defesa em
 * profundidade. Um teste que só olhasse a rota deixaria a segunda camada sem
 * prova, e ela é justamente a que protege quem chamar o composition root
 * direto — que é como o B7 aconteceu: alguém despachou um adapter antes de
 * checar se ele era utilizável.
 *
 * Aqui as fábricas são espiãs. Zero chamadas é o critério.
 */

const h = vi.hoisted(() => ({
  fabricadas: [] as string[],
  tetoCruzado: false,
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/ai-usage", () => ({
  contextoDeConsumo: (p: unknown) => p,
  tetoGlobalCruzado: async () => h.tetoCruzado,
}));

const { construirAssistente, recusaDaPorta, consumoDaMensagem } = await import("./service");

/** Fábricas ESPIÃS: qualquer instanciação deixa rastro. */
function depsEspiaos() {
  const fabrica = (nome: string) => () => {
    h.fabricadas.push(nome);
    return { converse: async () => ({}) } as never;
  };
  return {
    resolve: () => ({ order: ["stub" as const] }) as never,
    factories: {
      gemini: fabrica("gemini"),
      anthropic: fabrica("anthropic"),
      stub: fabrica("stub"),
    },
  };
}

beforeEach(() => {
  h.fabricadas.length = 0;
  h.tetoCruzado = false;
  vi.unstubAllEnvs();
});

describe("kill-switch e teto global — o adapter não nasce (AC-4.2.1)", () => {
  it("@spec:AC-4.2.1 ASSISTANT_DISABLED=1: NENHUMA fábrica é chamada", async () => {
    /*
     * ☠️ `vi.stubEnv(nome, "")` NÃO apaga a variável — está no "Não repetir" do
     * AGENTS.md como trava invertida. Aqui o valor é "1", que é o caso positivo,
     * e o caso negativo abaixo usa `undefined`.
     */
    vi.stubEnv("ASSISTANT_DISABLED", "1");

    const build = construirAssistente({ budgetExceeded: false }, depsEspiaos());

    expect(build.ok).toBe(false);
    expect(build.ok === false && build.reason).toBe("disabled");
    expect(h.fabricadas).toEqual([]);
  });

  it("@spec:AC-4.2.1 teto global cruzado: NENHUMA fábrica é chamada", async () => {
    vi.stubEnv("ASSISTANT_DISABLED", undefined);

    const build = construirAssistente({ budgetExceeded: true }, depsEspiaos());

    expect(build.ok).toBe(false);
    expect(build.ok === false && build.reason).toBe("budget_exceeded");
    expect(h.fabricadas).toEqual([]);
  });

  it("@spec:AC-4.2.1 e o kill-switch VENCE o teto — precedência do B7", async () => {
    // Os dois ligados: a razão devolvida tem de ser o kill-switch. Se o teto
    // vencesse, o texto da tela diria "o assistente volta no dia 1º" para uma
    // clínica cujo assistente foi desligado à mão — duas mensagens de produto
    // diferentes, e a errada.
    vi.stubEnv("ASSISTANT_DISABLED", "1");
    const build = construirAssistente({ budgetExceeded: true }, depsEspiaos());
    expect(build.ok === false && build.reason).toBe("disabled");
    expect(h.fabricadas).toEqual([]);
  });

  it("☠️ com tudo liberado a fábrica É chamada — a guarda anti-vácuo", async () => {
    /*
     * Sem este caso, os três acima seriam satisfeitos por um
     * `construirAssistente` que nunca instancia nada. `toEqual([])` é a
     * asserção mais fácil de satisfazer por acidente que existe.
     */
    vi.stubEnv("ASSISTANT_DISABLED", undefined);
    const build = construirAssistente({ budgetExceeded: false }, depsEspiaos());
    expect(build.ok).toBe(true);
    expect(h.fabricadas).toEqual(["stub"]);
  });
});

describe("recusaDaPorta — os dois primeiros gates, sem instanciar", () => {
  it("@spec:AC-4.2.1 desligado responde `disabled` sem olhar o banco", async () => {
    vi.stubEnv("ASSISTANT_DISABLED", "1");
    /*
     * `tetoGlobalCruzado` está dublado para `true`: se a porta consultasse o
     * teto ANTES do kill-switch, a resposta seria `budget_exceeded`. A ordem é
     * o que este caso lê.
     */
    h.tetoCruzado = true;
    expect(await recusaDaPorta("2026-08")).toBe("disabled");
  });

  it("@spec:AC-4.2.1 ligado e com teto cruzado responde `budget_exceeded`", async () => {
    vi.stubEnv("ASSISTANT_DISABLED", undefined);
    h.tetoCruzado = true;
    expect(await recusaDaPorta("2026-08")).toBe("budget_exceeded");
  });

  it("@spec:AC-4.2.1 tudo em ordem: a porta não recusa", async () => {
    vi.stubEnv("ASSISTANT_DISABLED", undefined);
    h.tetoCruzado = false;
    expect(await recusaDaPorta("2026-08")).toBeNull();
  });
});

describe("o contexto de consumo é por MENSAGEM", () => {
  it("@spec:AC-4.2.3 o `refId` é o messageId, e muda a cada mensagem", () => {
    /*
     * ☠️ A trava contra a memoização do "Não repetir" do AGENTS.md: um contexto
     * reusado carimba TODAS as linhas seguintes com o `refId` da primeira
     * mensagem do processo — e não quebra nada, nenhum teste fica vermelho, só
     * a atribuição por conversa fica errada.
     *
     * Duas chamadas, dois objetos, dois `refId`. Se alguém memoizar, este caso
     * reprova.
     */
    const a = consumoDaMensagem("t1", "msg-a") as unknown as Record<string, unknown>;
    const b = consumoDaMensagem("t1", "msg-b") as unknown as Record<string, unknown>;

    expect(a.refId).toBe("msg-a");
    expect(b.refId).toBe("msg-b");
    expect(a).not.toBe(b);
    expect(a.kind).toBe("assistant");
  });
});
