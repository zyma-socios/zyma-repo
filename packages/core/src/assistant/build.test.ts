import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { READ_TOOLS, type AssistantMessage } from "@repo/contracts";
import { StubAssistantAdapter } from "../adapters/stub-assistant";
import { resolveAssistantChoice, type AssistantChoice } from "./adapter-choice";
import { validateToolCall } from "./tool-call";
import {
  assistantEnvFlags,
  buildAssistant,
  type AssistantBuildDeps,
  type AssistantBuildInput,
} from "./build";

/**
 * `buildAssistant` — env → adapter, com a precedência da D113 na frente.
 *
 * O critério 🔴 deste bloco (AC-1.2.8) não olha o RETORNO: ele prova, com spy,
 * que teto cruzado não consulta a ordem e não instancia adapter nenhum. Uma
 * asserção sobre o retorno passaria igual se o código construísse o adapter
 * antes de desistir — que é exatamente a forma do B7.
 */

/** Deps espiãs que envolvem os colaboradores REAIS, sem trocar comportamento. */
function spyDeps(): AssistantBuildDeps & {
  factories: Record<AssistantChoice, ReturnType<typeof vi.fn>>;
  resolve: ReturnType<typeof vi.fn>;
} {
  return {
    resolve: vi.fn(resolveAssistantChoice),
    factories: {
      gemini: vi.fn(() => new StubAssistantAdapter()),
      anthropic: vi.fn(() => new StubAssistantAdapter()),
      stub: vi.fn(() => new StubAssistantAdapter()),
    },
  } as never;
}

const COM_TUDO_LIGADO: AssistantBuildInput = {
  assistantAdapter: "anthropic",
  anthropicUsable: true,
  geminiUsable: true,
  isProd: true,
  disabled: false,
  budgetExceeded: false,
};

describe("🔴 precedência do teto global (D113)", () => {
  it("teto cruzado NÃO consulta a ordem e NÃO instancia adapter — spy prova @spec:AC-1.2.8", () => {
    const deps = spyDeps();
    const resultado = buildAssistant({ ...COM_TUDO_LIGADO, budgetExceeded: true }, deps);

    expect(resultado).toEqual({ ok: false, reason: "budget_exceeded" });
    expect(deps.resolve).not.toHaveBeenCalled();
    for (const [nome, fabrica] of Object.entries(deps.factories)) {
      expect(fabrica, `a fábrica de ${nome} foi chamada com o teto cruzado`).not.toHaveBeenCalled();
    }
  });

  it("com o MESMO input e o teto livre, ordem e fábrica SÃO chamadas @spec:AC-1.2.8", () => {
    /*
     * Trava do detector: sem este par, o teste acima passaria igual se
     * `buildAssistant` nunca chamasse resolve nem fábrica em situação nenhuma.
     */
    const deps = spyDeps();
    const resultado = buildAssistant(COM_TUDO_LIGADO, deps);

    expect(resultado.ok).toBe(true);
    expect(deps.resolve).toHaveBeenCalledTimes(1);
    expect(deps.factories.anthropic).toHaveBeenCalledTimes(1);
    // Só a CABEÇA da fila vira instância (D128): a queda em runtime é outra
    // feature, e instanciar a fila inteira criaria clientes que ninguém usa.
    expect(deps.factories.gemini).not.toHaveBeenCalled();
    expect(deps.factories.stub).not.toHaveBeenCalled();
  });

  it("o kill-switch vence antes do teto e também não instancia nada @spec:AC-1.2.8", () => {
    const deps = spyDeps();
    const resultado = buildAssistant({ ...COM_TUDO_LIGADO, disabled: true }, deps);

    expect(resultado).toEqual({ ok: false, reason: "disabled" });
    expect(deps.resolve).not.toHaveBeenCalled();
    for (const fabrica of Object.values(deps.factories)) expect(fabrica).not.toHaveBeenCalled();
  });

  it("sem provedor utilizável em produção, recusa nomeada em vez de exceção @spec:AC-1.2.1", () => {
    const deps = spyDeps();
    const resultado = buildAssistant(
      { ...COM_TUDO_LIGADO, anthropicUsable: false, geminiUsable: false },
      deps,
    );
    expect(resultado).toEqual({ ok: false, reason: "no_provider_in_prod" });
    for (const fabrica of Object.values(deps.factories)) expect(fabrica).not.toHaveBeenCalled();
  });
});

describe("ASSISTANT_ADAPTER=stub — o assistente roda em qualquer máquina", () => {
  const envOriginal = { ...process.env };
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    // Rede desligada de verdade: qualquer chamada vira falha de teste, não uma
    // requisição de verdade que passaria despercebida na saída do runner.
    fetchSpy = vi.fn(() => {
      throw new Error("nenhum teste deste sprint pode tocar a rede");
    });
    vi.stubGlobal("fetch", fetchSpy);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...envOriginal };
  });

  it("buildAssistant() sem argumento nenhum devolve o stub @spec:AC-1.3.1", () => {
    process.env.ASSISTANT_ADAPTER = "stub";
    delete process.env.ASSISTANT_DISABLED;
    const construido = buildAssistant();

    expect(construido.ok).toBe(true);
    if (!construido.ok) return;
    expect(construido.choice).toBe("stub");
    expect(construido.adapter).toBeInstanceOf(StubAssistantAdapter);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("uma conversa de 3 turnos com 1 chamada de ferramenta, sem rede @spec:AC-1.3.1", async () => {
    process.env.ASSISTANT_ADAPTER = "stub";
    delete process.env.ASSISTANT_DISABLED;

    /*
     * Três turnos do USUÁRIO e quatro chamadas ao port: o turno da ferramenta
     * gasta duas (o pedido e a resposta depois do resultado). É como o laço do
     * sprint 4 vai funcionar, e é por isso que o roteiro tem quatro passos.
     */
    const roteirado = new StubAssistantAdapter({
      script: [
        { tool: "resumo_da_agenda", args: { de: "2026-08-18", ate: "2026-08-18", profissionalId: null } },
        { text: "Amanhã são 4 consultas, a primeira às 8h." },
        { text: "Depois de amanhã são 6, e há um intervalo livre às 14h." },
        { text: "Fico por aqui." },
      ],
    });

    const deps = spyDeps();
    deps.factories.stub = vi.fn(() => roteirado) as never;
    const construido = buildAssistant(
      { ...assistantEnvFlags(), budgetExceeded: false },
      deps,
    );
    expect(construido.ok && construido.choice).toBe("stub");
    if (!construido.ok) throw new Error("o stub deveria ter sido escolhido");

    const assistant = construido.adapter;
    const tools = [...READ_TOOLS];
    const system = "prefixo congelado de teste";
    const messages: AssistantMessage[] = [
      { role: "user", content: "quantas consultas eu tenho amanhã?" },
    ];

    // Turno 1 — o modelo pede a ferramenta.
    const t1 = await assistant.converse({ system, messages, tools });
    expect(t1.stopReason).toBe("tool_use");
    expect(t1.toolCalls).toHaveLength(1);

    // O laço revalida o argumento com o Zod do catálogo antes de executar.
    const chamada = validateToolCall(
      { id: t1.toolCalls[0]!.id, name: t1.toolCalls[0]!.name, args: t1.toolCalls[0]!.args },
      tools,
    );
    expect(chamada.error).toBeNull();
    expect(chamada.name).toBe("resumo_da_agenda");

    messages.push({ role: "assistant", content: t1.text, toolCalls: t1.toolCalls });
    messages.push({
      role: "tool",
      toolCallId: chamada.id,
      name: chamada.name,
      result: { ok: true, data: { total: 4, primeira: "08:00", href: "/agenda" } },
    });

    // Turno 1 (continuação) — com o resultado na mão, o modelo responde.
    const t1b = await assistant.converse({ system, messages, tools });
    expect(t1b.stopReason).toBe("end");
    expect(t1b.text).toContain("4 consultas");
    messages.push({ role: "assistant", content: t1b.text });

    // Turno 2.
    messages.push({ role: "user", content: "e depois de amanhã?" });
    const t2 = await assistant.converse({ system, messages, tools });
    expect(t2.text).toContain("6");
    messages.push({ role: "assistant", content: t2.text });

    // Turno 3.
    messages.push({ role: "user", content: "obrigado" });
    const t3 = await assistant.converse({ system, messages, tools });
    expect(t3.stopReason).toBe("end");
    expect(t3.text).toBe("Fico por aqui.");

    expect(roteirado.consumedSteps).toBe(4);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("assistantEnvFlags", () => {
  it("chave em branco não conta como provedor utilizável @spec:AC-1.2.1", () => {
    const flags = assistantEnvFlags({
      ANTHROPIC_API_KEY: "   ",
      GEMINI_API_KEYS: "",
    } as NodeJS.ProcessEnv);
    expect(flags.anthropicUsable).toBe(false);
    expect(flags.geminiUsable).toBe(false);
  });

  it("isProd sai de NODE_ENV=production, e só dele @spec:AC-1.2.1", () => {
    expect(assistantEnvFlags({ NODE_ENV: "production" } as NodeJS.ProcessEnv).isProd).toBe(true);
    expect(assistantEnvFlags({ NODE_ENV: "test" } as NodeJS.ProcessEnv).isProd).toBe(false);
  });
});
