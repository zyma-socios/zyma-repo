import { describe, expect, it, vi } from "vitest";
import { READ_TOOLS, type AssistantMessage } from "@repo/contracts";
import { AssistantError } from "../errors";
import { AnthropicAssistantAdapter } from "./anthropic-assistant";

/**
 * COMO O ADAPTER PAGO FALHA — gate `testar-sistema:falhas` do sprint 8.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ESTE ARQUIVO CONTÉM UM CASO DE CARACTERIZAÇÃO, E ELE ESTÁ MARCADO.
 *
 * O caso do "Schema is too complex" **descreve o que o código faz hoje**, e o
 * que ele faz hoje é o que a `P6` já apontava como problema. Ele NÃO é uma
 * aprovação do comportamento: está aqui para que a próxima pessoa veja o
 * defeito com um número ao lado em vez de redescobri-lo com a fatura.
 *
 * ⚠️ Quem consertar a `P6` vai deixar este caso vermelho — e **é para deixar**.
 * O comentário dele diz o que escrever no lugar.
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

  it("400 de contexto estourado tem classe PRÓPRIA (a metade da P6 que já foi feita)", async () => {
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
   * ☠️ CARACTERIZAÇÃO — A SEGUNDA OCORRÊNCIA DA `P6`, E ESTA ACONTECEU DE VERDADE.
   *
   * A `P6` pergunta, desde 20/08/2026, se o port precisa distinguir "o provedor
   * caiu" de "este payload é impossível". Ela nasceu do contexto estourado, que
   * é hipotético em produção — e por isso ficou aberta com impacto "alto, mas
   * ninguém consome esse código ainda".
   *
   * ⚠️ **A B421 tirou a pergunta do hipotético.** *"Schema is too complex."* é um
   * 400 **permanente**: o payload não vai caber em tentativa nenhuma, com
   * provedor nenhum, nunca. E ele sai daqui como `unavailable`, que significa
   * "tente de novo".
   *
   * ⛔ **O que isso custa HOJE**: a pessoa vê "não consegui falar com o
   * assistente", tenta de novo, e falha idêntico — para sempre, sem nada no
   * produto dizendo que insistir não adianta.
   *
   * ⛔ **O que vai custar QUANDO a queda automática da D128 existir**: a política
   * lerá `unavailable` e tentará o SEGUNDO provedor **com o mesmo payload
   * impossível**. Duas falhas pagas onde deveria haver um erro honesto e
   * imediato — que é, literalmente, o cenário que a `P6` escreveu.
   *
   * ✅ **QUANDO A P6 FOR RESOLVIDA, ESTE CASO FICA VERMELHO, E É PARA FICAR.**
   * Troque o `unavailable` esperado pela classe nova (algo como
   * `payload_impossivel`) e apague este bloco — o defeito que ele descreve
   * deixou de existir.
   */
  it("🔴 CARACTERIZAÇÃO (P6): 400 PERMANENTE de schema sai como `unavailable` — 'tente de novo'", async () => {
    const erro = await erroDe(
      comResposta(
        {
          type: "error",
          error: { type: "invalid_request_error", message: "Schema is too complex." },
        },
        400,
      ),
    );

    expect(erro.reason).toBe("unavailable");
    // ⚠️ E o texto não distingue: é o mesmo de um 500.
    expect(erro.message).toBe("Anthropic HTTP 400.");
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
