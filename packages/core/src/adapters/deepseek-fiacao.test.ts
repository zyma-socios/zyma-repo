import { afterEach, describe, expect, it, vi } from "vitest";
import type { NovoConsumoDeIa } from "@repo/contracts";
import { DeepSeekIntentAdapter } from "./deepseek-intent";
import { lerPerdas, zerarPerdas, type UsageSinkPort } from "../ports/usage-sink";

/**
 * A FIAÇÃO do `deepseek-intent` ao sink de consumo (escopo do sprint 3).
 *
 * ☠️ O QUE ESTA TRAVA EXISTE PARA IMPEDIR, e a história é curta: até 21/08/2026
 * a chamada de intenção acontecia e **não era medida**. O total de custo de IA
 * do produto era PISO, não custo, e ninguém saberia — hoje piso = total só
 * porque a `DEEPSEEK_API_KEY` está desligada. No dia em que ela ligasse, nada
 * quebraria, nenhum alerta dispararia, e o número que a D110 promete como base
 * factual passaria a ser menor que a fatura.
 *
 * ⚠️ E ela nasceu de um KILL FALSO: a primeira mutação que eu escrevi para
 * cobrir isto apontava para um arquivo de teste inexistente, o vitest saiu 1, e
 * o harness contou como mutante morto. O harness ganhou uma linha de base; esta
 * trava é o que ele deveria ter encontrado.
 */

const resposta = (usage: unknown) => ({
  ok: true,
  status: 200,
  json: async () => ({
    choices: [
      {
        message: {
          tool_calls: [
            {
              function: {
                name: "registrar_intencao",
                /* A forma vem do `IntentExtractionResultSchema` de
                   `@repo/contracts`, conferida no arquivo — não escrita de
                   memória. Fixture inventada é como uma suíte inteira passa
                   reto sobre a premissa errada. */
                arguments: JSON.stringify({
                  intent: "CONFIRMAR",
                  date: null,
                  time: null,
                  period: null,
                  ambiguous: false,
                }),
              },
            },
          ],
        },
      },
    ],
    usage,
  }),
});

const pedido = {
  message: "confirmo",
  today: "2026-08-21",
  now: "09:00",
  appointmentDate: "2026-08-22",
  appointmentTime: "10:00",
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  zerarPerdas();
});

function sinkEspiao(): { linhas: NovoConsumoDeIa[]; sink: UsageSinkPort } {
  const linhas: NovoConsumoDeIa[] = [];
  return {
    linhas,
    sink: {
      record: async (consumo) => {
        linhas.push(consumo);
      },
    },
  };
}

describe("fiação do deepseek-intent ao consumo", () => {
  it("☠️ a chamada de intenção vira linha de consumo com kind whatsapp_intent", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "sk-teste");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        resposta({
          prompt_tokens: 1000,
          prompt_cache_hit_tokens: 400,
          completion_tokens: 120,
          total_tokens: 1120,
        }),
      ),
    );

    const { linhas, sink } = sinkEspiao();
    const adapter = new DeepSeekIntentAdapter({
      usage: {
        kind: "whatsapp_intent",
        tenantId: "t1",
        refId: "thread-1",
        sink,
        precos: async () => [],
      },
    });

    await adapter.extract(pedido);

    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({
      kind: "whatsapp_intent",
      provider: "deepseek",
      tenantId: "t1",
      refId: "thread-1",
      /* A polaridade, de novo e de ponta a ponta: o cache NÃO entra no input,
         senão o pedaço cacheado é cobrado duas vezes e em dois preços. */
      inputTokens: 600,
      cacheReadTokens: 400,
      outputTokens: 120,
    });
  });

  it("adapter SEM contexto continua sem medir, e isso não é perda", async () => {
    /*
     * ⚠️ A distinção que não pode se perder: "ninguém pediu para medir" é
     * caminho legítimo e antigo (AC-2.3.3). Contá-lo encheria o contador de
     * ruído que não é defeito, e contador que grita sempre ninguém lê.
     */
    vi.stubEnv("DEEPSEEK_API_KEY", "sk-teste");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(resposta({ prompt_tokens: 10 })));

    const adapter = new DeepSeekIntentAdapter();
    await adapter.extract(pedido);

    expect(lerPerdas()).toEqual({ chamada_nao_medida: 0, linha_nao_gravada: 0 });
  });

  it("☠️ resposta 200 SEM bloco de uso conta como chamada não medida", async () => {
    /* O modo de falha realista de uma atualização de API: o provedor para de
       mandar o bloco, o custo medido cai a quase zero e nada quebra. */
    vi.stubEnv("DEEPSEEK_API_KEY", "sk-teste");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(resposta(undefined)));

    const { linhas, sink } = sinkEspiao();
    const adapter = new DeepSeekIntentAdapter({
      usage: { kind: "whatsapp_intent", tenantId: "t1", refId: "t", sink, precos: async () => [] },
    });

    await adapter.extract(pedido);

    expect(linhas).toHaveLength(0);
    expect(lerPerdas().chamada_nao_medida).toBe(1);
  });

  it("mede mesmo quando a resposta não serve", async () => {
    /*
     * ☠️ A chamada JÁ ACONTECEU e JÁ CUSTOU. Sair por `tool_call` ausente sem
     * medir perderia a linha de uma chamada paga — que é exatamente o buraco
     * que a D110 existe para fechar.
     */
    vi.stubEnv("DEEPSEEK_API_KEY", "sk-teste");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: {} }], usage: { prompt_tokens: 80, completion_tokens: 5 } }),
      }),
    );

    const { linhas, sink } = sinkEspiao();
    const adapter = new DeepSeekIntentAdapter({
      usage: { kind: "whatsapp_intent", tenantId: "t1", refId: "t", sink, precos: async () => [] },
    });

    await expect(adapter.extract(pedido)).rejects.toThrow();
    expect(linhas, "a chamada custou e não foi medida").toHaveLength(1);
    expect(linhas[0]).toMatchObject({ inputTokens: 80, outputTokens: 5 });
  });
});
