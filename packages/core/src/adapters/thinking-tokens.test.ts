import { afterEach, describe, expect, it, vi } from "vitest";
import type { NovoConsumoDeIa, PrecoDeModelo } from "@repo/contracts";
import type { AiCallContext, UsageSinkPort } from "../ports/usage-sink";
import { AnthropicLLMAdapter } from "./anthropic-llm";
import { medidaDoAssistenteGemini } from "./gemini-assistant";
import { GeminiLLMAdapter } from "./gemini-llm";

/**
 * ✅ TOKENS DE RACIOCÍNIO — a saída cobrada, nos DOIS provedores (B388).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE UM ARQUIVO SÓ, EM VEZ DE UM TESTE EM CADA SUÍTE DE ADAPTER
 *
 * O defeito não é "o Gemini esqueceu um campo". O defeito é que **os dois
 * provedores têm polaridade INVERTIDA** e o código de um parece o código do
 * outro. Separado em dois arquivos, cada metade lida sozinha parece um capricho
 * arbitrário — e a "limpeza" que uniformiza os dois adapters passa nos dois
 * arquivos verdes, porque ninguém os lê lado a lado.
 *
 * Aqui as duas metades ficam na mesma tela:
 *
 *   · **Gemini** — `candidatesTokenCount` NÃO inclui o raciocínio, que vem em
 *     `thoughtsTokenCount` e é COBRADO. `outputTokens` = a SOMA dos dois.
 *   · **Anthropic** — `output_tokens` já é o total inclusivo e autoritativo para
 *     cobrança; `output_tokens_details.thinking_tokens` é decomposição read-only,
 *     sempre ≤ ele. `outputTokens` = `output_tokens` PURO, sem somar nada.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ AS MUTAÇÕES QUE ESTE ARQUIVO REPROVA
 *
 * • voltar `outputTokens` do Gemini para `candidatesTokenCount` sozinho (o
 *   defeito original da B388) → o caso da medição real reprova;
 * • somar `thinking_tokens` ao `output_tokens` da Anthropic ("uniformizar com o
 *   Gemini") → a contagem dupla reprova;
 * • subtrair `thinking_tokens` do `output_tokens` da Anthropic ("separar o
 *   raciocínio da resposta") → reprova pelo mesmo caso;
 * • fazer `thinkingTokens` entrar em `custoEmMicros` → as contas conferidas à
 *   mão neste arquivo reprovam nos dois provedores.
 *
 * ⚠️ A INVARIANTE `thinkingTokens <= outputTokens` é assertada nos dois. Ela não
 * é decoração: é o detector de que a polaridade de um provedor MUDOU. No dia em
 * que a Google passar a incluir o raciocínio no `candidatesTokenCount`, ou a
 * Anthropic passar a excluí-lo do `output_tokens`, é este assert que grita — e
 * sem ele a mudança seria invisível, porque nada lança e o número só desliza.
 */

/* ── Fixtures ──────────────────────────────────────────────────────────── */

const MODELO_GEMINI = "gemini-3.5-flash";
const MODELO_ANTHROPIC = "claude-sonnet-4-5-20250929";

/** Números redondos: a conta de custo é conferível a olho. */
const PRECO_GEMINI: PrecoDeModelo = {
  id: "price-gemini",
  provider: "gemini",
  model: MODELO_GEMINI,
  inputMicrosPerMTok: 1_000_000,
  outputMicrosPerMTok: 10_000_000,
  cacheWriteMicrosPerMTok: 0,
  cacheReadMicrosPerMTok: 0,
  effectiveFrom: new Date("2026-01-01T00:00:00Z"),
};

const PRECO_ANTHROPIC: PrecoDeModelo = {
  ...PRECO_GEMINI,
  id: "price-anthropic",
  provider: "anthropic",
  model: MODELO_ANTHROPIC,
};

function coletor(): UsageSinkPort & { linhas: NovoConsumoDeIa[] } {
  const linhas: NovoConsumoDeIa[] = [];
  return {
    linhas,
    async record(consumo) {
      linhas.push(consumo);
    },
  };
}

function contexto(sink: UsageSinkPort, preco: PrecoDeModelo): AiCallContext {
  return {
    kind: "scribe",
    tenantId: "tenant-1",
    refId: "draft-1",
    sink,
    async precos() {
      return [preco];
    },
  };
}

/** Resposta do `generateContent` do Gemini — o mesmo envelope que o adapter exige. */
function respostaGemini(usageMetadata: Record<string, number>): Response {
  return new Response(
    JSON.stringify({
      candidates: [
        { content: { parts: [{ text: JSON.stringify({ queixaPrincipal: "cefaleia" }) }] } },
      ],
      usageMetadata,
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

/** Resposta de `messages.create` com tool_use — o formato que o adapter exige. */
function respostaAnthropic(usage: Record<string, unknown>): Response {
  return new Response(
    JSON.stringify({
      id: "msg_1",
      type: "message",
      role: "assistant",
      model: MODELO_ANTHROPIC,
      content: [
        {
          type: "tool_use",
          id: "toolu_1",
          name: "emitir_prontuario_estruturado",
          input: { queixaPrincipal: "cefaleia" },
        },
      ],
      stop_reason: "tool_use",
      usage,
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

async function medirGemini(usageMetadata: Record<string, number>): Promise<NovoConsumoDeIa[]> {
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(async () => respostaGemini(usageMetadata)));
  const sink = coletor();
  await new GeminiLLMAdapter({
    apiKeys: ["chave-de-teste"],
    model: MODELO_GEMINI,
    usage: contexto(sink, PRECO_GEMINI),
  }).structure({ kind: "texto", transcript: "t" });
  return sink.linhas;
}

async function medirAnthropic(usage: Record<string, unknown>): Promise<NovoConsumoDeIa[]> {
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(async () => respostaAnthropic(usage)));
  const sink = coletor();
  await new AnthropicLLMAdapter({
    apiKey: "sk-ant-teste",
    model: MODELO_ANTHROPIC,
    usage: contexto(sink, PRECO_ANTHROPIC),
  }).structure({ kind: "texto", transcript: "t" });
  return sink.linhas;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/* ── Gemini: o raciocínio está FORA e precisa ser somado ───────────────── */

describe("B388 — Gemini: `thoughtsTokenCount` é saída COBRADA e vem FORA de `candidatesTokenCount`", () => {
  it("@spec:AC-2.3.1 a MEDIÇÃO REAL de 2026-08-20 vira 112 tokens de saída, não 1", async () => {
    /*
     * ☠️ ESTE É O CASO QUE DEFINE A B388, e os números não são inventados: são a
     * resposta que a API do Google devolveu para a chave deste projeto em
     * 2026-08-20, no `gemini-3.5-flash`.
     *
     *     {"promptTokenCount":6, "candidatesTokenCount":1,
     *      "thoughtsTokenCount":111, "totalTokenCount":118}
     *
     * 6 + 1 + 111 = 118. O `totalTokenCount` só fecha com o raciocínio somado —
     * é essa aritmética que PROVA que ele está fora do `candidatesTokenCount`,
     * em vez de a gente acreditar na documentação.
     *
     * Antes do conserto, a linha nascia com `outputTokens = 1` onde o Google
     * cobrou 112: um erro de 112× para BAIXO, na direção que ninguém investiga.
     */
    const linhas = await medirGemini({
      promptTokenCount: 6,
      candidatesTokenCount: 1,
      thoughtsTokenCount: 111,
      totalTokenCount: 118,
    });

    expect(linhas).toHaveLength(1);
    const linha = linhas[0]!;
    expect(linha.provider).toBe("gemini");
    expect(linha.inputTokens).toBe(6);
    // 1 (resposta) + 111 (raciocínio) — o total que o Google cobra como saída.
    expect(linha.outputTokens).toBe(112);
    expect(linha.thinkingTokens).toBe(111);

    /* A soma das partes fecha com o `totalTokenCount` do provedor: 6 + 112 = 118.
       É a conferência que teria pego o defeito no dia em que ele nasceu. */
    expect(linha.inputTokens + linha.outputTokens).toBe(118);

    /* À mão: 6×1.000.000 + 112×10.000.000 = 6×10⁶ + 1,12×10⁹ = 1.126×10⁶
       ⇒ 1.126 micros. Com o defeito (saída = 1) sairiam 16 micros. */
    expect(linha.costMicros).toBe(1_126);
  });

  it("@spec:AC-2.3.1 `thinkingTokens` NÃO é uma quinta parcela — o custo ignora o campo", async () => {
    /*
     * A decisão do dono (letra B): `thinkingTokens` é subconjunto INFORMATIVO.
     * A prova é comparar duas respostas com o MESMO total de saída cobrada e
     * repartições diferentes entre resposta e raciocínio — o custo tem que sair
     * idêntico. Se alguém somar `thinkingTokens` ao custo, os dois divergem.
     */
    const [comRaciocinio] = await medirGemini({
      promptTokenCount: 100,
      candidatesTokenCount: 40,
      thoughtsTokenCount: 60,
    });
    vi.unstubAllGlobals();
    const [semRaciocinio] = await medirGemini({
      promptTokenCount: 100,
      candidatesTokenCount: 100,
    });

    expect(comRaciocinio!.outputTokens).toBe(100);
    expect(semRaciocinio!.outputTokens).toBe(100);
    expect(comRaciocinio!.thinkingTokens).toBe(60);
    expect(semRaciocinio!.thinkingTokens).toBe(0);
    // 100×1.000.000 + 100×10.000.000 = 1,1×10⁹ ⇒ 1.100 micros, nos dois.
    expect(comRaciocinio!.costMicros).toBe(1_100);
    expect(semRaciocinio!.costMicros).toBe(comRaciocinio!.costMicros);
  });

  it("@spec:AC-2.3.1 modelo que só pensou e não respondeu ainda é chamada MEDIDA", async () => {
    /*
     * MAX_TOKENS gasto inteiro no raciocínio: o Gemini devolve
     * `thoughtsTokenCount` sem `candidatesTokenCount`. Essa chamada foi cobrada
     * igual, e antes do conserto ela cairia no ramo "sem contagem de saída" —
     * gravando 0 de saída para algo que custou 500.
     *
     * ⚠️ O adapter lança por não haver texto estruturado; a MEDIÇÃO acontece
     * antes disso, de propósito, porque o dinheiro já foi gasto.
     */
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              candidates: [],
              usageMetadata: { promptTokenCount: 10, thoughtsTokenCount: 500 },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
      ),
    );
    const sink = coletor();

    await expect(
      new GeminiLLMAdapter({
        apiKeys: ["chave-de-teste"],
        model: MODELO_GEMINI,
        usage: contexto(sink, PRECO_GEMINI),
      }).structure({ kind: "texto", transcript: "t" }),
    ).rejects.toThrow();

    expect(sink.linhas).toHaveLength(1);
    expect(sink.linhas[0]!.outputTokens).toBe(500);
    expect(sink.linhas[0]!.thinkingTokens).toBe(500);
  });

  it("@spec:AC-2.3.1 modelo SEM pensamento não reporta o campo e grava 0", async () => {
    const [linha] = await medirGemini({
      promptTokenCount: 1_000,
      candidatesTokenCount: 200,
      totalTokenCount: 1_200,
    });

    expect(linha!.outputTokens).toBe(200);
    // Ausente é 0 — "não pensou", não "não sabemos".
    expect(linha!.thinkingTokens).toBe(0);
  });
});

/* ── Anthropic: o raciocínio já está DENTRO e nada se soma ─────────────── */

describe("B388 — Anthropic: `output_tokens` JÁ inclui o raciocínio (polaridade oposta)", () => {
  it("@spec:AC-2.3.1 `outputTokens` é o `output_tokens` PURO, sem somar `thinking_tokens`", async () => {
    /*
     * ☠️ ESTE TESTE É O ANTÍDOTO DA "UNIFORMIZAÇÃO".
     *
     * O `.d.ts` do SDK instalado (`@anthropic-ai/sdk@0.104.2`,
     * `resources/messages/messages.d.ts`, `OutputTokensDetails`) diz que
     * `output_tokens` *"remains the inclusive, authoritative total used for
     * billing"* e que `thinking_tokens` é *"Always ≤ output_tokens"*.
     *
     * Logo: 500 é a saída cobrada, e 300 dela foi pensamento. Somar daria 800 —
     * 60% a mais do que a Anthropic cobra. Subtrair daria 200 — a "separação"
     * que parece organizada e perde 60% da conta.
     */
    const linhas = await medirAnthropic({
      input_tokens: 1_000,
      output_tokens: 500,
      cache_creation_input_tokens: null,
      cache_read_input_tokens: null,
      output_tokens_details: { thinking_tokens: 300 },
    });

    expect(linhas).toHaveLength(1);
    const linha = linhas[0]!;
    expect(linha.provider).toBe("anthropic");
    expect(linha.inputTokens).toBe(1_000);
    // NEM 800 (soma) NEM 200 (subtração): 500, como veio.
    expect(linha.outputTokens).toBe(500);
    expect(linha.thinkingTokens).toBe(300);

    /* À mão: 1.000×1.000.000 + 500×10.000.000 = 10⁹ + 5×10⁹ = 6×10⁹ ⇒ 6.000
       micros. Somando o raciocínio sairiam 9.000; subtraindo, 3.000. */
    expect(linha.costMicros).toBe(6_000);
  });

  it("@spec:AC-2.3.1 `output_tokens_details` nulo vira 0 — o SDK o declara nulável", async () => {
    const [linha] = await medirAnthropic({
      input_tokens: 1_000,
      output_tokens: 500,
      cache_creation_input_tokens: null,
      cache_read_input_tokens: null,
      output_tokens_details: null,
    });

    expect(linha!.outputTokens).toBe(500);
    expect(linha!.thinkingTokens).toBe(0);
    // O custo é o mesmo do caso com raciocínio: 6.000 micros. O campo é informação.
    expect(linha!.costMicros).toBe(6_000);
  });
});

/* ── A invariante, que é o detector de mudança de polaridade ───────────── */

describe("B388 — a invariante `thinkingTokens <= outputTokens` vale nos dois provedores", () => {
  it("@spec:AC-2.3.1 Gemini: o raciocínio nunca excede a saída, porque está dentro dela", async () => {
    /*
     * ⚠️ Três repartições diferentes, uma asserção só. O `if (resultado)`
     * defensivo que a primeira versão deste teste tinha foi REMOVIDO de
     * propósito: um ramo que pode não executar parece cobertura e não é — se a
     * medição falhasse, o teste passaria verde sem ter medido nada. É a mesma
     * família de armadilha do "skip não é verde".
     */
    const casos = [
      { promptTokenCount: 6, candidatesTokenCount: 1, thoughtsTokenCount: 111 },
      { promptTokenCount: 100, candidatesTokenCount: 40, thoughtsTokenCount: 60 },
      { promptTokenCount: 50, candidatesTokenCount: 900, thoughtsTokenCount: 0 },
    ];

    for (const usageMetadata of casos) {
      const [linha] = await medirGemini(usageMetadata);
      expect(linha).toBeDefined();
      expect(linha!.thinkingTokens).toBeLessThanOrEqual(linha!.outputTokens);
      // E a saída é exatamente a soma — a invariante sem esta linha seria trivial.
      expect(linha!.outputTokens).toBe(
        usageMetadata.candidatesTokenCount + usageMetadata.thoughtsTokenCount,
      );
      vi.unstubAllGlobals();
    }
  });

  it("@spec:AC-2.3.1 Anthropic: idem — e aqui a garantia é do próprio SDK", async () => {
    const [linha] = await medirAnthropic({
      input_tokens: 1_000,
      output_tokens: 500,
      cache_creation_input_tokens: null,
      cache_read_input_tokens: null,
      output_tokens_details: { thinking_tokens: 300 },
    });

    expect(linha!.thinkingTokens).toBeLessThanOrEqual(linha!.outputTokens);
  });

  it("@spec:AC-2.3.1 raciocínio IGUAL à saída é o limite legítimo, não violação", async () => {
    /* O caso "só pensou": 100% da saída cobrada foi raciocínio. A invariante é
       `<=`, não `<` — trocar por `<` reprovaria uma chamada perfeitamente real. */
    const [linha] = await medirAnthropic({
      input_tokens: 10,
      output_tokens: 400,
      cache_creation_input_tokens: null,
      cache_read_input_tokens: null,
      output_tokens_details: { thinking_tokens: 400 },
    });

    expect(linha!.thinkingTokens).toBe(linha!.outputTokens);
    expect(linha!.thinkingTokens).toBeLessThanOrEqual(linha!.outputTokens);
  });
});

/**
 * ☠️ O PROVEDOR MANDANDO NÚMERO COMO STRING — achado N1 do gate
 * `testar-sistema:falhas` (2ª rodada), provado por execução.
 *
 * Este adapter declara a forma do `usageMetadata` À MÃO (não há SDK do Gemini
 * neste projeto), então o `as { … }` do TypeScript é apagado em runtime e o que
 * chega é o que o Google mandar. O mapeamento protobuf→JSON serializa inteiro
 * largo como STRING, e aí a aritmética muda de significado sem erro nenhum:
 *
 *   ("200" ?? 0) + (111 ?? 0)  ===  "200111"   ← SOMA concatena
 *   ("1000" ?? 0) - (0 ?? 0)   ===  1000       ← SUBTRAÇÃO coage
 *
 * A assimetria é o veneno: `inputTokens` usa subtração e sobrevive;
 * `outputTokens` usa soma e vira `"200111"`, que reprova a validação, cai como
 * saída ZERO e grava `thinkingTokens > outputTokens` — a invariante que este
 * arquivo declara ter testada, quebrada, indo para o banco. E erra **para
 * baixo**: mede-se menos do que se paga.
 */
describe("B388/N1 — número como string não pode virar concatenação", () => {
  /** O `medirGemini` tipa `number`; o provedor não é obrigado a respeitar isso. */
  const comoOProvedorMandar = (m: Record<string, unknown>) =>
    medirGemini(m as Record<string, number>);

  it("@spec:AC-2.3.1 saída em string ainda soma como número (não concatena)", async () => {
    const [linha] = await comoOProvedorMandar({
      promptTokenCount: "1000",
      candidatesTokenCount: "200",
      thoughtsTokenCount: "111",
    });

    /* Se concatenar, isto vira "200111" → validação reprova → saída 0. */
    expect(linha!.outputTokens).toBe(311);
    expect(linha!.inputTokens).toBe(1_000);
    expect(linha!.thinkingTokens).toBe(111);
  });

  it("@spec:AC-2.3.1 a invariante `thinkingTokens <= outputTokens` sobrevive à string", async () => {
    const [linha] = await comoOProvedorMandar({
      promptTokenCount: "6",
      candidatesTokenCount: "1",
      thoughtsTokenCount: "111",
    });

    /* O caso EXATO da medição real de 20/08 (6 + 1 + 111 = 118), com os campos
       serializados como string. Sem a coerção, sai `thinkingTokens: 111` e
       `outputTokens: 0` — a invariante invertida, gravada sem erro. */
    expect(linha!.outputTokens).toBe(112);
    expect(linha!.thinkingTokens).toBeLessThanOrEqual(linha!.outputTokens);
  });
});


/* ═══════════════════════════════════════════════════════════════════════════
 * B389 — O GÊMEO NO ASSISTENTE
 *
 * ☠️ POR QUE ESTES CASOS MORAM NESTE ARQUIVO, e não num novo: os dois provedores
 * precisam ficar LADO A LADO. Separados, cada metade lida sozinha parece
 * capricho, e a "limpeza" que uniformiza os adapters passa verde nos dois — foi
 * exatamente esse o raciocínio que pôs os do scribe aqui na B388, e o assistente
 * é o mesmo problema no arquivo ao lado.
 *
 * ⚠️ E O ASSISTENTE É O PIOR LUGAR PARA ESTE DEFEITO: o laço de ferramenta faz
 * VÁRIAS chamadas por pergunta (D120, uma linha de consumo por chamada). O erro
 * não aconteceria uma vez por consulta — aconteceria uma vez por PASSO do laço.
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("B389 — Gemini do assistente: a saída é candidatos + raciocínio", () => {
  it("soma o raciocínio na saída — 1 candidato + 111 pensados = 112 cobrados", () => {
    /*
     * Os números são a medição REAL de 2026-08-20 com `gemini-3.5-flash`:
     * {promptTokenCount:6, candidatesTokenCount:1, thoughtsTokenCount:111}.
     * Antes deste conserto o assistente gravaria 1 token de saída onde o Google
     * cobrou 112 — e gravaria em SILÊNCIO, porque a linha existe e o custo é
     * plausível, só menor que a fatura.
     */
    const usage = medidaDoAssistenteGemini("gemini-3.5-flash", {
      promptTokenCount: 6,
      candidatesTokenCount: 1,
      thoughtsTokenCount: 111,
    });
    expect(usage.outputTokens).toBe(112);
    expect(usage.thinkingTokens).toBe(111);
    expect(usage.inputTokens).toBe(6);
  });

  it("modelo que não pensa continua igual — o conserto não infla quem não pensou", () => {
    /*
     * O par obrigatório: sem ele, um `outputTokens` que somasse qualquer coisa
     * passaria no caso de cima. E `thinkingTokens` fica AUSENTE, não zero —
     * "não disse" e "disse que não pensou" são estados diferentes.
     */
    const usage = medidaDoAssistenteGemini("gemini-3.5-flash-lite", {
      promptTokenCount: 323,
      candidatesTokenCount: 115,
    });
    expect(usage.outputTokens).toBe(115);
    expect(usage.thinkingTokens).toBeUndefined();
  });

  it("só raciocínio, sem candidato — MAX_TOKENS gasto pensando ainda foi cobrado", () => {
    const usage = medidaDoAssistenteGemini("gemini-3.5-flash", { thoughtsTokenCount: 40 });
    expect(usage.outputTokens).toBe(40);
    expect(usage.thinkingTokens).toBe(40);
  });

  it("contagem como STRING soma, não concatena (B393, pago uma vez no scribe)", () => {
    /*
     * ☠️ O mapeamento protobuf→JSON serializa inteiro largo como STRING, e o
     * `as { … }` some em runtime. Sem coerção: ("200" ?? 0) + (111 ?? 0) dá
     * "200111" — que reprova a validação, cai como saída ZERO e grava a linha
     * com `thinkingTokens > outputTokens`, quebrando a invariante que quatro
     * lugares declaram ter testada. O erro é sempre PARA BAIXO.
     */
    const usage = medidaDoAssistenteGemini("gemini-3.5-flash", {
      promptTokenCount: "6" as unknown as number,
      candidatesTokenCount: "200" as unknown as number,
      thoughtsTokenCount: "111" as unknown as number,
    });
    expect(usage.outputTokens).toBe(311);
    expect(usage.inputTokens).toBe(6);
    expect(usage.thinkingTokens).toBe(111);
  });

  it("sem `usageMetadata` nenhum, devolve zeros e não `NaN`", () => {
    const usage = medidaDoAssistenteGemini("gemini-3.5-flash", undefined);
    expect(usage.outputTokens).toBe(0);
    expect(usage.inputTokens).toBe(0);
    expect(Number.isNaN(usage.outputTokens)).toBe(false);
    expect(usage.thinkingTokens).toBeUndefined();
  });

  it("a invariante `thinkingTokens <= outputTokens` vale aqui também", () => {
    /*
     * Não é decoração: é o DETECTOR de que a polaridade de um provedor mudou.
     * Sem ela a mudança seria invisível, porque nada lança e o número só desliza.
     */
    for (const meta of [
      { candidatesTokenCount: 1, thoughtsTokenCount: 111 },
      { candidatesTokenCount: 500, thoughtsTokenCount: 0 },
      { thoughtsTokenCount: 40 },
    ]) {
      const usage = medidaDoAssistenteGemini("gemini-3.5-flash", meta);
      expect(usage.thinkingTokens ?? 0).toBeLessThanOrEqual(usage.outputTokens);
    }
  });
});
