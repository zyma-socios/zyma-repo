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
 * O caso do "Schema is too complex" **descreve o que o código faz hoje**. Ele
 * NÃO é uma aprovação do comportamento: está aqui para que a próxima pessoa veja
 * o defeito com um número ao lado em vez de redescobri-lo com a fatura.
 *
 * ⛔ **E ELE NÃO É A `P6`.** A `P6` está RESOLVIDA (dono, 20/08/2026) e
 * IMPLEMENTADA no sprint 4 — o caso do contexto estourado, logo acima, é a prova
 * dela funcionando. O que este arquivo mostra é que o conserto dela casa uma
 * FRASE e não uma CLASSE: um segundo 400 permanente, de forma diferente, cai no
 * ramo genérico.
 *
 * ⚠️ Quem decidir isso vai deixar este caso vermelho — e **é para deixar**. O
 * comentário dele diz o que escrever no lugar.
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
   * ☠️ CARACTERIZAÇÃO — O CONSERTO DA `P6` COBRE UMA FRASE, NÃO UMA CLASSE.
   *
   * ⚠️ **A `P6` está RESOLVIDA e IMPLEMENTADA**, não aberta: o dono decidiu em
   * 20/08/2026 e o sprint 4 entregou `context_too_long` na taxonomia, com o
   * `ehContextoEstourado` e fiação nos dois adapters. O caso acima prova isso.
   *
   * ☠️ **Mas o classificador casa FRASE, não CONCEITO.** Os quatro padrões dele
   * falam de comprimento de contexto (`prompt is too long`, `input token count …
   * exceeds`, `context length|window`). Medido em 24/08/2026:
   * `ehContextoEstourado("Schema is too complex.")` devolve **`false`**.
   *
   * ⚠️ **Então a B421 não reabre a P6 — ela mostra que a resposta dela foi
   * ESTREITA.** O 400 de schema é tão **permanente** quanto o de contexto (o
   * payload não vai caber em tentativa nenhuma, com provedor nenhum, nunca), mas
   * cai no ramo genérico e sai daqui como `unavailable`, que significa "tente de
   * novo".
   *
   * ⚠️ **A pergunta nova, que é do dono e não estava na P6**: a taxonomia deve
   * ganhar mais um código por frase (`payload_impossivel`), ou o ramo genérico do
   * 400 deve inverter o default — permanente até prova em contrário, já que 400
   * quer dizer "seu pedido está errado" e não "eu caí"?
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
   * ✅ **QUANDO ISSO FOR DECIDIDO, ESTE CASO FICA VERMELHO, E É PARA FICAR.**
   * Troque o `unavailable` esperado pela classe nova e apague este bloco — o
   * defeito que ele descreve deixou de existir.
   */
  it("🔴 CARACTERIZAÇÃO: 400 PERMANENTE de schema sai como `unavailable` — 'tente de novo'", async () => {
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
