import { describe, expect, it, vi } from "vitest";
import { READ_TOOLS, type AssistantMessage } from "@repo/contracts";
import { AssistantError } from "../errors";
import { AnthropicAssistantAdapter } from "./anthropic-assistant";

/**
 * COMO O ADAPTER PAGO FALHA — gate `testar-sistema:falhas` do sprint 8.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A PERGUNTA DESTE ARQUIVO É A CLASSE DO ERRO, e ela decide dinheiro.
 *
 * `unavailable` significa "tente de novo" — e é o que a queda automática da
 * D128 vai ler para decidir se leva o MESMO payload ao próximo provedor. Uma
 * classificação errada aqui não quebra nada hoje e custa duas chamadas pagas
 * por falha amanhã.
 *
 * ⚠️ **A régua que separa as duas famílias**: *"mandar o MESMO payload a OUTRO
 * provedor tem chance de funcionar?"*
 *
 *   · `429`, `5xx`, timeout, conexão .. sim  → `unavailable`
 *   · `401` (chave ruim NESTE provedor) .... sim  → `unavailable`
 *   · `400` (o pedido está errado) ......... não → `pedido_invalido` (D158)
 *   · `400` de contexto estourado .......... não, mas TEM conserto conhecido
 *                                            (encurtar) → `context_too_long`
 *
 * ☠️ **A INVERSÃO DO `400` É A D158, e ela veio da B421.** Antes de 24/08/2026 o
 * ramo genérico do 400 caía em `unavailable`, e o `ehContextoEstourado` casava
 * só as frases de comprimento de contexto — `"Schema is too complex."` passava
 * batido e o produto convidava a pessoa a insistir para sempre. Perseguir frase
 * por frase não escala: ninguém enumera de antemão o que um provedor inventa. O
 * STATUS, sim.
 */

const TOOLS = [...READ_TOOLS];
const MENSAGENS: AssistantMessage[] = [{ role: "user", content: "como está minha agenda?" }];

/** Um adapter cujo `fetch` devolve a resposta dada. */
function comResposta(body: unknown, status: number) {
  const fetchSpy = vi.fn(
    async () =>
      new Response(typeof body === "string" ? body : JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      }),
  );
  return new AnthropicAssistantAdapter({
    apiKey: "sk-ant-teste",
    fetch: fetchSpy as unknown as typeof fetch,
  });
}

const erroDe = async (adapter: AnthropicAssistantAdapter): Promise<AssistantError> => {
  try {
    await adapter.converse({ system: "prefixo", messages: MENSAGENS, tools: TOOLS });
  } catch (e) {
    return e as AssistantError;
  }
  throw new Error("não lançou — o caso não mediu nada");
};

describe("falhas do provedor pago", () => {
  it("429 é `rate_limited` — transitório de verdade", async () => {
    const erro = await erroDe(
      comResposta({ type: "error", error: { type: "rate_limit_error", message: "slow down" } }, 429),
    );
    expect(erro.reason).toBe("rate_limited");
  });

  it("400 de contexto estourado tem classe PRÓPRIA — a P6, resolvida no sprint 4", async () => {
    const erro = await erroDe(
      comResposta(
        {
          type: "error",
          error: {
            type: "invalid_request_error",
            message: "The input token count (1048577) exceeds the maximum",
          },
        },
        400,
      ),
    );
    expect(erro.reason).toBe("context_too_long");
  });

  /**
   * 🔴 A TRAVA DA D158 — O 400 PERMANENTE NÃO PODE VOLTAR A DIZER "TENTE DE NOVO".
   *
   * ⚠️ **Este caso já foi de CARACTERIZAÇÃO**: até 24/08/2026 ele afirmava
   * `unavailable`, descrevendo o defeito da B421 em vez de impedi-lo. A D158
   * inverteu o default do `400` e ele virou trava — que é exatamente o que o
   * comentário antigo mandava fazer quando a decisão saísse.
   *
   * ☠️ **O que ele impede de voltar**: `"Schema is too complex."` é um 400 que
   * nenhuma tentativa conserta. Com ele em `unavailable`, a pessoa insiste para
   * sempre **e** a queda automática da D128 leva o payload impossível ao segundo
   * provedor — duas falhas pagas onde cabe um erro honesto e imediato.
   *
   * ⚠️ Repare que a asserção NÃO depende da frase. É esse o ponto da inversão:
   * qualquer 400 novo que a Anthropic invente cai aqui sem ninguém precisar
   * descobrir a redação dele primeiro.
   */
  it("🔴 400 permanente vira `pedido_invalido`, não `unavailable` (D158)", async () => {
    const erro = await erroDe(
      comResposta(
        {
          type: "error",
          error: { type: "invalid_request_error", message: "Schema is too complex." },
        },
        400,
      ),
    );

    expect(erro.reason).toBe("pedido_invalido");
    // ⛔ O status fica (o operador precisa); o corpo, não (invariante 5).
    expect(erro.message).toBe("Anthropic HTTP 400.");
  });

  /**
   * ☠️ A GUARDA CONTRA A INVERSÃO DEMAIS: `401` CONTINUA `unavailable`.
   *
   * É a metade que se perde quando alguém lê "400 é permanente" e generaliza
   * para "erro de cliente é permanente". Chave ruim NESTE provedor é o caso em
   * que cair para o segundo **É** a coisa certa, porque lá a chave é outra.
   * Classificar 401 como `pedido_invalido` desligaria a queda automática
   * justamente na falha que ela existe para cobrir.
   */
  it("⛔ 401 NÃO virou permanente — cair para o outro provedor é o certo ali (D158)", async () => {
    const erro = await erroDe(
      comResposta(
        { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } },
        401,
      ),
    );
    expect(erro.reason).toBe("unavailable");
  });

  /**
   * ⚠️ E `context_too_long` continua vindo ANTES do ramo do 400 — os dois são
   * permanentes, mas só ele tem conserto automático conhecido (encurtar o
   * histórico, D107). Fundi-los perderia essa informação, e o caso lá em cima é
   * quem guarda a ordem.
   */
  it("⚠️ o 400 de contexto NÃO foi absorvido pelo `pedido_invalido` (a ordem importa)", async () => {
    const erro = await erroDe(
      comResposta(
        {
          type: "error",
          error: { type: "invalid_request_error", message: "prompt is too long: 250000 tokens" },
        },
        400,
      ),
    );
    expect(erro.reason).toBe("context_too_long");
  });

  /**
   * ⛔ INVARIANTE 5, e ela vale inclusive para o erro que acabou de ser medido:
   * o corpo do provedor não entra na mensagem NEM no `cause`. O assistente
   * trafega nome de paciente, e a mensagem de um 400 pode citar o request.
   */
  it("⛔ o corpo do provedor não vaza na mensagem nem no `cause`", async () => {
    const segredo = "Maria Aparecida da Silva, CPF 123.456.789-00";
    const erro = await erroDe(
      comResposta(
        { type: "error", error: { type: "invalid_request_error", message: segredo } },
        400,
      ),
    );

    expect(erro.message).not.toContain("Maria");
    expect(erro.message).not.toContain("123.456");
    expect(JSON.stringify(erro.cause ?? null)).not.toContain("Maria");
    // A cadeia inteira, que é o que o Sentry serializa.
    expect(JSON.stringify({ m: erro.message, c: erro.cause })).not.toContain("Maria");
  });

  it("401 também é `unavailable` — chave inválida não vira mensagem de produto", async () => {
    const erro = await erroDe(
      comResposta(
        { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } },
        401,
      ),
    );
    expect(erro.reason).toBe("unavailable");
    expect(erro.message).not.toContain("api-key");
  });
});
