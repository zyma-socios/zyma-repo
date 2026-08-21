import { afterEach, describe, expect, it, vi } from "vitest";
import { AnthropicLLMAdapter } from "./anthropic-llm";

/**
 * QUAL MODELO DA ANTHROPIC VAI PARA A REDE — e por que isso é uma trava de CUSTO.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ B391: O PADRÃO DESTE ADAPTER É O TIER MAIS CARO
 *
 * `claude-opus-4-8` custa, na consulta REAL medida no sprint 2 (323 tokens de
 * entrada / 115 de saída, PTAX 5,1862), **11,7× o `gemini-3.5-flash-lite`**:
 * R$ 0,02328 contra R$ 0,00199 medidos. O `claude-haiku-4-5` sai a 2,3×.
 *
 * Antes desta env, escolher modelo mais barato exigia MUDANÇA DE CÓDIGO — não
 * havia `process.env` nenhum aqui, ao contrário do `gemini-llm.ts`. Trocar
 * `LLM_ADAPTER=anthropic` (o caminho que a D128 prevê quando o Gemini cai)
 * significava pagar tier Opus sem nenhuma configuração capaz de evitar isso.
 *
 * ⚠️ POR QUE O PADRÃO CONTINUA EXISTINDO, ao contrário do `gemini-llm.ts`, que
 * perdeu o dele no mesmo dia: o Gemini é o adapter PRIMÁRIO, e ali falhar alto é
 * certo. Este é o FALLBACK da D128 — um fallback que lança por env faltando é um
 * fallback que não existe justamente no dia em que o primário cai. A assimetria
 * é deliberada e a decisão de removê-lo é do dono (B391).
 *
 * O que estes casos travam: que a env EXISTE e VENCE o padrão. Se alguém
 * reverter a linha para `options.model ?? "claude-opus-4-8"`, o custo por
 * chamada multiplica por ~5 em silêncio — sem erro, sem log, sem sintoma até a
 * fatura. É o modo de falha que a D110 existe para eliminar.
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
    vi.stubEnv("ANTHROPIC_MODEL", "claude-haiku-4-5");

    await new AnthropicLLMAdapter({ apiKey: "sk-ant-teste" }).structure({
      kind: "texto",
      transcript: "t",
    });

    expect(corpos).toHaveLength(1);
    expect(corpos[0]?.model).toBe("claude-haiku-4-5");
  });

  it("@spec:AC-2.3.1 sem ANTHROPIC_MODEL cai no padrão — que é o tier MAIS CARO", async () => {
    const { corpos } = capturarCorpo();
    vi.stubEnv("ANTHROPIC_MODEL", undefined);

    await new AnthropicLLMAdapter({ apiKey: "sk-ant-teste" }).structure({
      kind: "texto",
      transcript: "t",
    });

    /*
     * Este caso NÃO afirma que o padrão é bom — afirma que ele é ESTE, e que
     * mudá-lo é ato deliberado com um teste vermelho no caminho. O custo dele
     * está no docblock do arquivo e na B391.
     */
    expect(corpos[0]?.model).toBe("claude-opus-4-8");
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
