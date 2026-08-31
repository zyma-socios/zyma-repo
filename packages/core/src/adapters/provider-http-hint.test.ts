import { afterEach, describe, expect, it, vi } from "vitest";
import { dicaDeStatusDeProvedor } from "./provider-http-hint";
import { GeminiLLMAdapter } from "./gemini-llm";

/**
 * ✅ O ERRO DO PROVEDOR DIZ O PRÓXIMO PASSO — sem trazer nada do provedor.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ESTE ARQUIVO PROVA, E EM QUE ORDEM
 *
 * Duas coisas que puxam para lados opostos, e é a tensão entre elas que precisa
 * de teste:
 *
 *  1. **Utilidade** — quem vê o erro sabe o que conferir a seguir, sem acesso ao
 *     painel do provedor. O dono levou `Gemini HTTP 404.` e travou num erro
 *     trivial de configuração.
 *  2. **Contenção (B373)** — e mesmo assim NADA do corpo do provedor entra na
 *     mensagem. O texto é nosso, constante, e só o NÚMERO do status atravessa.
 *
 * ☠️ O teste que fecha o arquivo é o da CONTENÇÃO, e ele é o mais importante:
 * é a trava contra "melhorar o diagnóstico" interpolando `await res.text()` numa
 * das frases — que reabriria a B373 por dentro, passando pela lint, porque a
 * lint só olha a linha do `throw`.
 */

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/**
 * O erro que uma chamada do adapter lançou — TIPADO como `Error`.
 *
 * ⚠️ `.catch((e) => e as Error)` não serve: o tipo do `await` vira a UNIÃO do
 * erro com o prontuário estruturado que a promessa resolveria, e `.message` não
 * existe nessa união. O `tsc` reprova — e o **vitest não typecheca**, então a
 * suíte passaria VERDE com o erro de tipo dentro. É literalmente o buraco da
 * B377, que chegou até um gate por este caminho.
 *
 * Falhar quando NÃO houve erro também é de propósito: um teste que espera
 * exceção e recebe sucesso tem que morrer, não seguir assertando sobre `{}`.
 */
async function erroDe(promessa: Promise<unknown>): Promise<Error> {
  try {
    await promessa;
  } catch (e) {
    if (e instanceof Error) return e;
    throw new Error(`o adapter lançou algo que não é Error: ${String(e)}`);
  }
  throw new Error("a chamada NÃO lançou — o teste esperava um erro do provedor");
}

describe("dicaDeStatusDeProvedor — as quatro classes exigidas", () => {
  it("401 e 403 apontam para CREDENCIAL", () => {
    for (const status of [401, 403]) {
      const dica = dicaDeStatusDeProvedor("gemini", status);
      expect(dica).toMatch(/chave/i);
      expect(dica).toMatch(/Prováveis causas:/);
      expect(dica).toMatch(/Como investigar:/);
    }
  });

  it("404 aponta para MODELO, e nomeia a variável de ambiente que o define", () => {
    const dica = dicaDeStatusDeProvedor("gemini", 404);
    expect(dica).toMatch(/APOSENTADO|aposentado/);
    // Sem nomear `GEMINI_MODEL` a dica manda procurar sem dizer onde.
    expect(dica).toContain("GEMINI_MODEL");
  });

  it("429 aponta para COTA/crédito", () => {
    const dica = dicaDeStatusDeProvedor("gemini", 429);
    expect(dica).toMatch(/cota|rate limit/i);
    expect(dica).toMatch(/crédito/i);
  });

  it("5xx aponta para o PROVEDOR — e cobre a faixa, não valores soltos", () => {
    /* Faixa e não enumeração: 500, 502, 503, 504 e qualquer 5xx exótico têm o
       mesmo próximo passo. Enumerar deixaria buracos silenciosos. */
    for (const status of [500, 502, 503, 504, 507]) {
      const dica = dicaDeStatusDeProvedor("gemini", status);
      expect(dica).toMatch(/provedor/i);
      expect(dica).toMatch(/status/i);
    }
  });

  it("provedor sem tabela própria cai no genérico, que já cobre as quatro classes", () => {
    for (const status of [401, 403, 404, 429, 500]) {
      expect(dicaDeStatusDeProvedor("deepseek", status)).not.toBe("");
    }
  });

  it("status sem dica devolve VAZIO em vez de inventar causa", () => {
    /* Inventar causa para um status que não sabemos ler manda quem depura para
       o lugar errado — pior do que não dizer nada. O status continua na
       mensagem de qualquer jeito. */
    expect(dicaDeStatusDeProvedor("gemini", 418)).toBe("");
    expect(dicaDeStatusDeProvedor("gemini", 302)).toBe("");
  });
});

describe("dicaDeStatusDeProvedor — a armadilha do ListModels", () => {
  it("o 404 do Gemini avisa que aparecer no ListModels NÃO prova que a chamada funciona", () => {
    /*
     * ☠️ MEDIDO EM 2026-08-20: `gemini-2.5-flash` APARECE no `ListModels` e
     * mesmo assim devolve 404 no `generateContent`.
     *
     * Sem este aviso, quem investiga roda a listagem, vê o modelo lá, conclui
     * "não é o modelo" e vai procurar no lugar errado — que é exatamente o
     * caminho longo que esta dica existe para encurtar. O comando sem a ressalva
     * é uma pista falsa com aparência de prova.
     */
    const dica = dicaDeStatusDeProvedor("gemini", 404);
    expect(dica).toContain("generativelanguage.googleapis.com/v1beta/models");
    expect(dica).toMatch(/NÃO prova/);
    expect(dica).toContain("gemini-2.5-flash");
  });
});

describe("☠️ CONTENÇÃO (B373) — a dica não é porta de entrada para o corpo do provedor", () => {
  it("o corpo da resposta do Google NÃO aparece na mensagem, mesmo com PHI dentro", async () => {
    /*
     * O corpo real que a API do Google devolve num 400 de schema ECOA o payload
     * enviado — e o payload deste adapter é ditado clínico. Aqui ele vai
     * carregado de propósito: nome de paciente e CPF.
     *
     * A mensagem tem que trazer o STATUS e a DICA, e nada do corpo.
     */
    const corpoComPhi = JSON.stringify({
      error: {
        code: 400,
        message:
          'Invalid JSON payload received. Unknown name "x" at contents[0].parts[0].text: ' +
          '"Paciente Maria Aparecida da Silva, CPF 123.456.789-09, refere cefaleia."',
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(corpoComPhi, { status: 400 })),
    );

    const erro = await erroDe(
      new GeminiLLMAdapter({
        apiKeys: ["chave-de-teste"],
        model: "gemini-3.5-flash",
      }).structure({ kind: "texto", transcript: "t" }),
    );

    const texto = `${erro.message} ${JSON.stringify(erro.cause ?? null)}`;
    expect(erro.message).toContain("Gemini HTTP 400.");
    // Nem na mensagem, nem no `cause` — o Sentry serializa a cadeia de `cause`.
    expect(texto).not.toContain("Maria Aparecida");
    expect(texto).not.toContain("123.456.789-09");
    expect(texto).not.toContain("cefaleia");
    expect(texto).not.toContain("Invalid JSON payload");
  });

  it("o 404 que o dono levou agora chega com o próximo passo junto", async () => {
    /* O caso exato reportado: `Gemini HTTP 404.` e mais nada. Agora a mesma
       falha diz o que conferir. */
    vi.stubGlobal("fetch", vi.fn(async () => new Response("modelo aposentado", { status: 404 })));

    const erro = await erroDe(
      new GeminiLLMAdapter({
        apiKeys: ["chave-de-teste"],
        model: "gemini-2.0-flash",
      }).structure({ kind: "texto", transcript: "t" }),
    );

    expect(erro.message).toContain("Gemini HTTP 404.");
    expect(erro.message).toContain("GEMINI_MODEL");
    expect(erro.message).toMatch(/Como investigar:/);
    // E o corpo do provedor continua fora, mesmo sendo inofensivo neste caso.
    expect(erro.message).not.toContain("modelo aposentado");
  });

  it("a dica é CONSTANTE: o mesmo status produz o mesmo texto, venha o corpo que vier", async () => {
    /*
     * ☠️ A TRAVA CONTRA A REGRESSÃO POR DENTRO.
     *
     * Se alguém um dia interpolar algo do provedor numa das frases da dica, o
     * texto passa a VARIAR com o corpo — e é isso que este teste mede, sem
     * precisar adivinhar qual campo foi vazado. Dois corpos completamente
     * diferentes, mesmo status, mesma mensagem exata.
     */
    const mensagens: string[] = [];
    for (const corpo of ["", "erro curto", JSON.stringify({ error: { message: "x".repeat(500) } })]) {
      vi.stubGlobal("fetch", vi.fn(async () => new Response(corpo, { status: 429 })));
      const erro = await erroDe(
        new GeminiLLMAdapter({
          apiKeys: ["chave-de-teste"],
          model: "gemini-3.5-flash",
        }).structure({ kind: "texto", transcript: "t" }),
      );
      mensagens.push(erro.message);
      vi.unstubAllGlobals();
    }

    expect(new Set(mensagens).size).toBe(1);
    expect(mensagens[0]).toContain("Gemini HTTP 429.");
  });
});
