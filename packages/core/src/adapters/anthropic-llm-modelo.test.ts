import { afterEach, describe, expect, it, vi } from "vitest";
import { AnthropicLLMAdapter } from "./anthropic-llm";

/**
 * QUAL MODELO DA ANTHROPIC VAI PARA A REDE — e por que isso é uma trava de CUSTO.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * B391 — O PADRÃO ERA O TIER MAIS CARO, E FOI TROCADO
 *
 * Até 20/08/2026 o padrão era `claude-opus-4-8`, que custa — na consulta REAL
 * medida no sprint 2 (323 tokens de entrada / 115 de saída, PTAX 5,1862) —
 * **11,7× o `gemini-3.5-flash-lite`**: R$ 0,02328 contra R$ 0,00199. E não
 * havia `process.env` nenhum aqui, ao contrário do `gemini-llm.ts`: trocar
 * `LLM_ADAPTER=anthropic` (o caminho que a D128 prevê quando o Gemini cai)
 * significava pagar tier Opus sem NENHUMA configuração capaz de evitar.
 *
 * O dono decidiu (20/08) **trocar** o padrão, não removê-lo. Removê-lo seria
 * simétrico ao `gemini-llm.ts`, que perdeu o dele no mesmo dia — e a simetria
 * seria errada: o Gemini é o adapter PRIMÁRIO, onde falhar alto é certo; este é
 * o FALLBACK da D128, e um fallback que lança por env faltando não existe
 * justamente no dia em que o primário cai. `claude-haiku-4-5` é 3× mais barato
 * que o Sonnet nos dois lados e é o único com preço já em `AiModelPrice`.
 *
 * ☠️ O QUE ESTES CASOS TRAVAM, e a armadilha que eles já sofreram:
 *
 * Travam que a env EXISTE e VENCE o padrão. ⚠️ Para isso, o valor da env no
 * teste tem que ser DIFERENTE do padrão — senão o caso passa mesmo com a env
 * sendo ignorada, e a trava nasce invertida. Isso aconteceu de verdade aqui: a
 * primeira versão usava `claude-haiku-4-5` na env quando o padrão ainda era
 * `claude-opus-4-8`; ao trocar o padrão PARA haiku, o caso virou tautologia até
 * ser corrigido para um modelo terceiro.
 */

/** Captura o corpo enviado à rede — é lá que o `model` de verdade aparece. */
function capturarCorpo(): { corpos: Record<string, unknown>[] } {
  const corpos: Record<string, unknown>[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: unknown, init?: { body?: string }) => {
      if (init?.body) corpos.push(JSON.parse(init.body) as Record<string, unknown>);
      return new Response(
        JSON.stringify({
          id: "msg_1",
          type: "message",
          role: "assistant",
          model: "irrelevante-o-que-volta",
          content: [
            {
              type: "tool_use",
              id: "toolu_1",
              name: "emitir_prontuario_estruturado",
              input: { queixaPrincipal: "dor de cabeça" },
            },
          ],
          stop_reason: "tool_use",
          usage: { input_tokens: 10, output_tokens: 5 },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }),
  );
  return { corpos };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("AnthropicLLMAdapter — escolha de modelo (B391)", () => {
  it("@spec:AC-2.3.1 ANTHROPIC_MODEL escolhe o modelo que vai para a rede", async () => {
    /*
     * ☠️ `undefined`, NÃO `""` — a lição registrada no gate do Gemini. Uma trava
     * escrita com `stubEnv(nome, "")` fica VERDE com o defeito de volta, porque
     * string vazia não é nullish e o `??` para nela. `vi.stubEnv(nome, undefined)`
     * APAGA a variável; é o único jeito de o ramo do padrão ser exercitado.
     */
    const { corpos } = capturarCorpo();
    /* Um modelo que NÃO é o padrão — senão o caso passa com a env ignorada. */
    vi.stubEnv("ANTHROPIC_MODEL", "claude-sonnet-5");

    await new AnthropicLLMAdapter({ apiKey: "sk-ant-teste" }).structure({
      kind: "texto",
      transcript: "t",
    });

    expect(corpos).toHaveLength(1);
    expect(corpos[0]?.model).toBe("claude-sonnet-5");
  });

  it("@spec:AC-2.3.1 sem ANTHROPIC_MODEL cai no padrão — o tier econômico (B391)", async () => {
    const { corpos } = capturarCorpo();
    vi.stubEnv("ANTHROPIC_MODEL", undefined);

    await new AnthropicLLMAdapter({ apiKey: "sk-ant-teste" }).structure({
      kind: "texto",
      transcript: "t",
    });

    /*
     * Este caso NÃO afirma que o padrão é bom — afirma que ele é ESTE, e que
     * mudá-lo é ato deliberado com um teste vermelho no caminho. O padrão era
     * `claude-opus-4-8` (11,7× o Gemini) até o dono trocá-lo em 20/08.
     */
    expect(corpos[0]?.model).toBe("claude-haiku-4-5");
  });

  it("@spec:AC-2.3.1 `options.model` vence a env (o ponto de chamada manda)", async () => {
    const { corpos } = capturarCorpo();
    vi.stubEnv("ANTHROPIC_MODEL", "claude-haiku-4-5");

    await new AnthropicLLMAdapter({
      apiKey: "sk-ant-teste",
      model: "claude-sonnet-5",
    }).structure({ kind: "texto", transcript: "t" });

    expect(corpos[0]?.model).toBe("claude-sonnet-5");
  });
});
