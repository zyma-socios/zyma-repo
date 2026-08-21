import { describe, expect, it, vi } from "vitest";
import { ASSISTANT_ADAPTER_VALUES, resolveAssistantChoice } from "./adapter-choice";
import { assistantEnvFlags } from "./build";

/**
 * `resolveAssistantChoice` — cinco linhas puras onde mora a regressão do B7.
 *
 * A diferença para o `resolveLLMChoice` do scribe é que aqui a resposta é uma
 * ORDEM (D128). Os dois critérios 🔴 do sprint travam o que a ordem NÃO pode
 * fazer: produzir DeepSeek (D129) e ser consultada com o teto cruzado (D113).
 */

describe("resolveAssistantChoice — a precedência do B7", () => {
  it("ASSISTANT_ADAPTER=anthropic sem credencial utilizável, em produção → fail-closed @spec:AC-1.2.1", () => {
    expect(
      resolveAssistantChoice({ assistantAdapter: "anthropic", anthropicUsable: false, isProd: true }),
    ).toEqual({ throwInProd: true });
  });

  it("o mesmo caso em dev cai no stub, nunca num adapter sem crédito @spec:AC-1.2.1", () => {
    expect(
      resolveAssistantChoice({
        assistantAdapter: "anthropic",
        anthropicUsable: false,
        isProd: false,
      }),
    ).toEqual({ order: ["stub"] });
  });

  it("flag de provedor ausente é NÃO utilizável — o default é fail-closed @spec:AC-1.2.1", () => {
    // Sem esta trava, esquecer de passar uma flag daria um provedor fantasma.
    expect(resolveAssistantChoice({ assistantAdapter: undefined, isProd: true })).toEqual({
      throwInProd: true,
    });
  });
});

describe("ASSISTANT_DISABLED — o kill-switch (D113)", () => {
  it("=1 zera os DOIS usable; produção fail-closed e dev no stub @spec:AC-1.2.2", () => {
    const flags = assistantEnvFlags({
      ASSISTANT_DISABLED: "1",
      // As duas credenciais presentes, de propósito: o kill-switch vence.
      ANTHROPIC_API_KEY: "sk-ant-teste",
      GEMINI_API_KEYS: "chave-teste",
    } as NodeJS.ProcessEnv);

    expect(flags.anthropicUsable).toBe(false);
    expect(flags.geminiUsable).toBe(false);
    expect(flags.disabled).toBe(true);

    expect(resolveAssistantChoice({ ...flags, isProd: true })).toEqual({ throwInProd: true });
    expect(resolveAssistantChoice({ ...flags, isProd: false })).toEqual({ order: ["stub"] });
  });

  it("sem o kill-switch, as MESMAS credenciais produzem os dois provedores @spec:AC-1.2.2", () => {
    // Trava do detector: sem isto o teste acima passaria com um leitor de env
    // que devolve `false` para tudo.
    const flags = assistantEnvFlags({
      ANTHROPIC_API_KEY: "sk-ant-teste",
      GEMINI_API_KEYS: "chave-teste",
      /* ⚠️ Desde 20/08/2026 a chave NÃO basta para o Gemini ser utilizável: o
         modelo também é obrigatório, porque o default morreu (404 medido) e a
         guarda mora aqui para que faltar env vire recusa de PRODUTO em vez de
         500 no construtor. Ver B389 e o comentário em `assistantEnvFlags`. */
      ASSISTANT_GEMINI_MODEL: "gemini-3.5-flash",
    } as NodeJS.ProcessEnv);
    expect(flags.anthropicUsable).toBe(true);
    expect(flags.geminiUsable).toBe(true);
  });
});

describe("a ORDEM de preferência (D128)", () => {
  it("env ausente + chave do Gemini → gemini, o default de hoje @spec:AC-1.2.3", () => {
    expect(
      resolveAssistantChoice({
        assistantAdapter: undefined,
        geminiUsable: true,
        anthropicUsable: false,
        isProd: true,
      }),
    ).toEqual({ order: ["gemini"] });
  });

  it("os dois utilizáveis e env ausente → ['gemini','anthropic'] @spec:AC-1.2.4", () => {
    expect(
      resolveAssistantChoice({
        assistantAdapter: undefined,
        geminiUsable: true,
        anthropicUsable: true,
        isProd: true,
      }),
    ).toEqual({ order: ["gemini", "anthropic"] });
  });

  it("a env define a CABEÇA da fila, não a fila inteira @spec:AC-1.2.5", () => {
    expect(
      resolveAssistantChoice({
        assistantAdapter: "anthropic",
        geminiUsable: true,
        anthropicUsable: true,
        isProd: true,
      }),
    ).toEqual({ order: ["anthropic", "gemini"] });
  });

  it("provedor não utilizável NUNCA entra na ordem, nem nomeado pela env @spec:AC-1.2.5", () => {
    expect(
      resolveAssistantChoice({
        assistantAdapter: "anthropic",
        geminiUsable: true,
        anthropicUsable: false,
        isProd: true,
      }),
    ).toEqual({ order: ["gemini"] });
  });

  it("nenhum provedor: produção fail-closed, dev com stub @spec:AC-1.2.4", () => {
    expect(
      resolveAssistantChoice({ assistantAdapter: undefined, isProd: true }),
    ).toEqual({ throwInProd: true });
    expect(
      resolveAssistantChoice({ assistantAdapter: undefined, isProd: false }),
    ).toEqual({ order: ["stub"] });
  });

  it("ASSISTANT_ADAPTER=stub tem provedor próprio, sem credencial nenhuma @spec:AC-1.2.4", () => {
    expect(
      resolveAssistantChoice({ assistantAdapter: "stub", isProd: true }),
    ).toEqual({ order: ["stub"] });
  });
});

describe("env desconhecida não escolhe provedor por acidente", () => {
  it("valor desconhecido é tratado como ausente E registra aviso @spec:AC-1.2.6", () => {
    const onWarn = vi.fn();
    const resultado = resolveAssistantChoice({
      assistantAdapter: "gemeni", // typo clássico
      geminiUsable: true,
      anthropicUsable: true,
      isProd: true,
      onWarn,
    });

    // Tratado como ausente: cai na ordem padrão, não numa escolha inventada.
    expect(resultado).toEqual({ order: ["gemini", "anthropic"] });
    expect(onWarn).toHaveBeenCalledTimes(1);
    const aviso = onWarn.mock.calls[0]![0] as string;
    expect(aviso).toContain("gemeni");
    // O aviso diz o que É aceito — quem lê o log conserta sem abrir o código.
    for (const valor of ASSISTANT_ADAPTER_VALUES) expect(aviso).toContain(valor);
  });

  it("valor conhecido e valor ausente NÃO avisam @spec:AC-1.2.6", () => {
    const onWarn = vi.fn();
    for (const assistantAdapter of [...ASSISTANT_ADAPTER_VALUES, undefined, ""]) {
      resolveAssistantChoice({ assistantAdapter, geminiUsable: true, isProd: false, onWarn });
    }
    expect(onWarn).not.toHaveBeenCalled();
  });
});

describe("🔴 o DeepSeek fica FORA do assistente (D129)", () => {
  /*
   * A trava é de TESTE porque `adapters/deepseek-intent.ts` existe no repo e
   * está a um import de distância. O motivo não é custo: o assistente trafega
   * nome de paciente, agenda e vínculo paciente↔médico, que já é dado de saúde
   * pelo art. 5º, II da LGPD.
   */
  const VALORES_DE_ENV = [
    undefined,
    "",
    "  ",
    "deepseek",
    "DeepSeek",
    "DEEPSEEK",
    " deepseek ",
    "deepseek-v4-flash",
    "deepseek-chat",
    "intent",
    "openai",
    "gemini",
    "anthropic",
    "stub",
    "claude",
    "gemeni",
  ];

  it("nenhum valor de ASSISTANT_ADAPTER produz deepseek na ordem @spec:AC-1.2.7", () => {
    let ordensVistas = 0;
    for (const assistantAdapter of VALORES_DE_ENV) {
      for (const geminiUsable of [true, false]) {
        for (const anthropicUsable of [true, false]) {
          for (const isProd of [true, false]) {
            const r = resolveAssistantChoice({
              assistantAdapter,
              geminiUsable,
              anthropicUsable,
              isProd,
            });
            if ("throwInProd" in r) continue;
            ordensVistas += 1;
            for (const escolha of r.order) {
              expect(
                /deepseek/i.test(escolha),
                `ASSISTANT_ADAPTER="${assistantAdapter}" produziu ${escolha}`,
              ).toBe(false);
              // A trava forte: o conjunto é FECHADO. Provedor novo nenhum entra
              // sem passar por aqui, e não só o DeepSeek.
              expect(ASSISTANT_ADAPTER_VALUES).toContain(escolha);
            }
          }
        }
      }
    }
    // A varredura precisa ter olhado ordens de verdade, não zero.
    expect(ordensVistas).toBeGreaterThan(VALORES_DE_ENV.length);
  });

  it("o conjunto de provedores possíveis tem exatamente gemini, anthropic e stub @spec:AC-1.2.7", () => {
    expect(new Set(ASSISTANT_ADAPTER_VALUES)).toEqual(new Set(["gemini", "anthropic", "stub"]));
  });
});


/* ═══════════════════════════════════════════════════════════════════════════
 * B389 — O GEMINI SÓ É UTILIZÁVEL COM CHAVE **E** MODELO
 *
 * ☠️ POR QUE ESTA GUARDA EXISTE, e por que ela mora em `assistantEnvFlags` e não
 * no construtor: o default `gemini-2.0-flash` foi REMOVIDO em 20/08/2026 porque
 * estava morto — 404 no `generateContent`, medido por chamada real. Sem a
 * guarda, faltar `ASSISTANT_GEMINI_MODEL` poria o Gemini na CABEÇA da fila e o
 * construtor lançaria; `buildAssistant` promete no docblock que **nada ali
 * lança**, então isso viraria 500 exatamente onde o produto tem um 503 com texto
 * próprio.
 *
 * ⚠️ Não é regra nova: o `ENVS-POR-APP.md` já dizia "provedor não utilizável
 * nunca entra na ordem" (D128) e já registrava a env como "obrigatória na
 * prática". Isto move a obrigação de *na prática* para *no código*.
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("B389 — ASSISTANT_GEMINI_MODEL faz parte de ser utilizável", () => {
  it("chave SEM modelo: o Gemini não é utilizável e NÃO entra na ordem", () => {
    const flags = assistantEnvFlags({
      GEMINI_API_KEYS: "chave-teste",
      ANTHROPIC_API_KEY: "sk-ant-teste",
    } as NodeJS.ProcessEnv);

    expect(flags.geminiUsable).toBe(false);
    /* E a consequência que interessa: a fila cai para o próximo provedor em vez
       de estourar. É isto que mantém a recusa como estado de PRODUTO. */
    const escolha = resolveAssistantChoice({ ...flags, isProd: true });
    expect(escolha).toEqual({ order: ["anthropic"] });
  });

  it("modelo SEM chave também não basta — a guarda é conjunção, não substituição", () => {
    /*
     * O par que impede o conserto de virar troca: se alguém trocar `&&` por
     * `||`, ou passar a exigir só o modelo, este caso reprova.
     */
    const flags = assistantEnvFlags({
      ASSISTANT_GEMINI_MODEL: "gemini-3.5-flash",
    } as NodeJS.ProcessEnv);
    expect(flags.geminiUsable).toBe(false);
  });

  it("com os DOIS, volta a ser utilizável", () => {
    const flags = assistantEnvFlags({
      GEMINI_API_KEYS: "chave-teste",
      ASSISTANT_GEMINI_MODEL: "gemini-3.5-flash",
    } as NodeJS.ProcessEnv);
    expect(flags.geminiUsable).toBe(true);
  });

  it("modelo só com espaços é ausente — `trim` não é enfeite", () => {
    /*
     * ⚠️ Irmão do B380 e da armadilha do `vi.stubEnv(nome, "")` registrada no
     * AGENTS.md: string vazia (ou só espaço) NÃO é nullish, e sem o `trim` ela
     * passaria por env presente.
     */
    const flags = assistantEnvFlags({
      GEMINI_API_KEYS: "chave-teste",
      ASSISTANT_GEMINI_MODEL: "   ",
    } as NodeJS.ProcessEnv);
    expect(flags.geminiUsable).toBe(false);
  });
});
