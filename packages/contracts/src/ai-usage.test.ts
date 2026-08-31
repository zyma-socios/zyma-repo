import { describe, expect, it } from "vitest";
import {
  NovoConsumoDeIaSchema,
  TETO_DE_CONTAGEM_DE_TOKENS,
  custoEmMicros,
  microsEmReais,
  montarConsumoDeChamada,
  precoVigenteEm,
  raciocinioForaDeFaixa,
  type PrecoDeModelo,
} from "./ai-usage";

/**
 * A ARITMÉTICA DO CONSUMO DE IA (SPEC-ASSISTENTE-IA, sprint 2, feature 2.2).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE SE PROVA AQUI — e por que nenhuma destas falhas apareceria na tela
 *
 * As quatro garantias deste arquivo erram para o lado do dinheiro, em silêncio:
 *
 *   • `NaN` gravado como custo não dá erro em lugar nenhum — só faz o total do
 *     mês sumir, e some junto a chance de descobrir quando começou;
 *   • arredondar componente a componente zera toda mensagem barata, e é
 *     exatamente delas que o assistente é feito;
 *   • `<` em vez de `<=` erra uma chamada por vigência, e some no ruído;
 *   • preço empatado sem desempate declarado faz o MESMO mês custar valores
 *     diferentes em duas leituras — o defeito que o B300 já registrou uma vez
 *     nesta base, com 120¢ e 999¢ decididos por ordem alfabética.
 *
 * ⚠️ Nenhuma delas quebra tela, teste de fumaça ou build. É por isso que a
 * prova é de MESA: os números abaixo foram conferidos à mão e a conta está
 * escrita ao lado de cada um.
 */

/* ═══════════════════════════════════════════════════════════════════════════
 * A TABELA DE PREÇOS DE MESA
 *
 * Micros de real por MILHÃO de tokens. R$ 1,50/Mtok de entrada é 1.500.000
 * micros; R$ 12,00/Mtok de saída é 12.000.000. Os valores são da ordem de
 * grandeza real de um modelo rápido, mas o que importa aqui é que a conta com
 * eles fecha à mão.
 * ═══════════════════════════════════════════════════════════════════════════ */

const preco = (over: Partial<PrecoDeModelo> = {}): PrecoDeModelo => ({
  id: "price_jul",
  provider: "gemini",
  model: "gemini-2.5-flash",
  inputMicrosPerMTok: 1_500_000,
  outputMicrosPerMTok: 12_000_000,
  cacheWriteMicrosPerMTok: 1_875_000,
  cacheReadMicrosPerMTok: 150_000,
  effectiveFrom: new Date("2026-07-01T00:00:00.000Z"),
  ...over,
});

describe("custoEmMicros — a conta de mesa", () => {
  /**
   * ⚠️ O TESTE CENTRAL DA FEATURE, e a conta inteira está aqui:
   *
   *   entrada       12.000 × 1.500.000  = 18.000.000.000
   *   saída            800 × 12.000.000 =  9.600.000.000
   *   escrita cache  4.000 × 1.875.000  =  7.500.000.000
   *   leitura cache 30.000 ×   150.000  =  4.500.000.000
   *                                      ────────────────
   *   numerador                            39.600.000.000
   *   ÷ 1.000.000                          =       39.600 micros  (R$ 0,0396)
   *
   * Os quatro componentes entram porque um provedor com cache barato muda o
   * custo em ordem de grandeza — somar só entrada e saída daria um número
   * plausível e errado, que é a pior classe de defeito num painel de custo.
   */
  it("soma os quatro componentes e devolve micros @spec:AC-2.2.1", () => {
    const custo = custoEmMicros(
      { inputTokens: 12_000, outputTokens: 800, cacheWriteTokens: 4_000, cacheReadTokens: 30_000 },
      preco(),
    );
    expect(custo).toBe(39_600);
    expect(microsEmReais(custo)).toBeCloseTo(0.0396, 6);
  });

  /**
   * ☠️ ZERO TOKEN DÁ ZERO — nunca `NaN`.
   *
   * É a conta que quebra em silêncio: `NaN` gravado no `costMicros` não derruba
   * nada, não aparece em log e contamina a soma do mês inteiro. Um mês inteiro
   * de custo somando `NaN` é indistinguível, na tela, de um mês sem uso.
   */
  it("chamada de 0 tokens custa 0, e o resultado é número @spec:AC-2.2.1", () => {
    const custo = custoEmMicros(
      { inputTokens: 0, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0 },
      preco(),
    );
    expect(custo).toBe(0);
    expect(Number.isNaN(custo)).toBe(false);
  });

  /**
   * Os campos de cache são opcionais porque a maioria dos provedores não os
   * reporta — e `undefined × 1.875.000` é `NaN`. Este é o caminho REAL da
   * maioria das chamadas de hoje, não um caso de borda.
   */
  it("tokens de cache ausentes contam 0 em vez de virar NaN @spec:AC-2.2.1", () => {
    const custo = custoEmMicros({ inputTokens: 1_000, outputTokens: 500 }, preco());
    // 1.000 × 1.500.000 = 1.500.000.000 ; 500 × 12.000.000 = 6.000.000.000
    // (1.500.000.000 + 6.000.000.000) ÷ 1.000.000 = 7.500
    expect(custo).toBe(7_500);
    expect(Number.isNaN(custo)).toBe(false);
  });

  /**
   * ⚠️ A REGRA DE ARREDONDAMENTO, PROVADA: soma-se o NUMERADOR inteiro e
   * divide-se UMA vez.
   *
   * Quatro componentes de 0,3 micro cada. Arredondando por componente, cada um
   * vira 0 e o total vira ZERO. Somando antes, o total é 1,2 → 1 micro.
   *
   * Este teste existe para reprovar a implementação alternativa, não para
   * conferir um número: numa mensagem curta do assistente os quatro componentes
   * são todos frações, e a versão que arredonda cedo registraria custo zero o
   * mês inteiro enquanto a fatura do provedor não registraria.
   */
  it("arredonda uma vez, no fim — quatro frações somam 1 e não 0 @spec:AC-2.2.1", () => {
    const centavoDeFracao = preco({
      inputMicrosPerMTok: 100_000,
      outputMicrosPerMTok: 100_000,
      cacheWriteMicrosPerMTok: 100_000,
      cacheReadMicrosPerMTok: 100_000,
    });
    // 3 × 100.000 = 300.000 por componente ⇒ 0,3 micro cada; 1.200.000 ÷ 1e6 = 1,2
    const custo = custoEmMicros(
      { inputTokens: 3, outputTokens: 3, cacheWriteTokens: 3, cacheReadTokens: 3 },
      centavoDeFracao,
    );
    expect(custo).toBe(1);
  });

  /** Meio micro sobe. A regra é "meio para cima", e ela precisa estar num teste para não virar detalhe de implementação. */
  it("meio micro arredonda para cima, e 0,4 para baixo @spec:AC-2.2.1", () => {
    const meio = preco({
      inputMicrosPerMTok: 500_000,
      outputMicrosPerMTok: 0,
      cacheWriteMicrosPerMTok: 0,
      cacheReadMicrosPerMTok: 0,
    });
    expect(custoEmMicros({ inputTokens: 1, outputTokens: 0 }, meio)).toBe(1); // 0,5 → 1
    const quaseMeio = preco({
      inputMicrosPerMTok: 400_000,
      outputMicrosPerMTok: 0,
      cacheWriteMicrosPerMTok: 0,
      cacheReadMicrosPerMTok: 0,
    });
    expect(custoEmMicros({ inputTokens: 1, outputTokens: 0 }, quaseMeio)).toBe(0); // 0,4 → 0
  });

  /** A ordem dos componentes não muda o total: são inteiros somados antes da única divisão. */
  it("o resultado não depende de qual componente é maior @spec:AC-2.2.1", () => {
    const a = custoEmMicros({ inputTokens: 7_777, outputTokens: 131 }, preco());
    const b = custoEmMicros({ outputTokens: 131, inputTokens: 7_777 }, preco());
    expect(a).toBe(b);
  });

  /** Sem preço, custo 0 — e é a função de montar a linha que registra o `priceRuleId` nulo ao lado. */
  it("sem preço o custo é 0 e a função não lança @spec:AC-2.2.3", () => {
    expect(custoEmMicros({ inputTokens: 9_999, outputTokens: 9_999 }, null)).toBe(0);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * QUAL PREÇO VALE NAQUELE INSTANTE
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("precoVigenteEm", () => {
  const junho = preco({ id: "p_jun", effectiveFrom: new Date("2026-06-01T00:00:00.000Z"), inputMicrosPerMTok: 1_000_000 });
  const julho = preco({ id: "p_jul", effectiveFrom: new Date("2026-07-01T00:00:00.000Z"), inputMicrosPerMTok: 1_500_000 });
  const agosto = preco({ id: "p_ago", effectiveFrom: new Date("2026-08-01T00:00:00.000Z"), inputMicrosPerMTok: 2_000_000 });
  const tres = [junho, julho, agosto];

  const alvo = (em: string) => ({ provider: "gemini", model: "gemini-2.5-flash", em: new Date(em) });

  /** Três preços, uma chamada no meio: sai o do meio. É o critério inteiro em uma linha. */
  it("com três preços, a chamada no meio pega o do meio @spec:AC-2.2.2", () => {
    expect(precoVigenteEm(tres, alvo("2026-07-15T12:00:00.000Z"))?.id).toBe("p_jul");
  });

  /**
   * ⚠️ A BORDA. O critério é `<=`, e é aqui que "menor" e "menor ou igual"
   * discordam — exatamente uma vez por vigência, na chamada que cai no mesmo
   * instante do início do preço novo.
   *
   * O segundo `expect` é o que dá sentido ao primeiro: um milissegundo ANTES
   * ainda é julho. Sem ele, o teste passaria com `<` e com `<=`.
   */
  it("chamada no instante exato do effectiveFrom já usa o preço novo @spec:AC-2.2.2", () => {
    expect(precoVigenteEm(tres, alvo("2026-08-01T00:00:00.000Z"))?.id).toBe("p_ago");
    expect(precoVigenteEm(tres, alvo("2026-07-31T23:59:59.999Z"))?.id).toBe("p_jul");
  });

  it("a ordem da lista não muda a escolha @spec:AC-2.2.2", () => {
    const embaralhado = [agosto, junho, julho];
    expect(precoVigenteEm(embaralhado, alvo("2026-07-15T12:00:00.000Z"))?.id).toBe("p_jul");
  });

  it("chamada anterior ao primeiro preço não tem preço — e isso é null @spec:AC-2.2.3", () => {
    expect(precoVigenteEm(tres, alvo("2026-05-31T23:00:00.000Z"))).toBeNull();
  });

  /**
   * ⚠️ O FILTRO POR MODELO FAZ PARTE DA ESCOLHA.
   *
   * Um preço de `pro` carimbando uma chamada de `flash` produz um número
   * plausível — e ninguém confere número plausível.
   */
  it("preço de outro modelo não vale para esta chamada @spec:AC-2.2.2", () => {
    const soPro = [preco({ id: "p_pro", model: "gemini-2.5-pro" })];
    expect(precoVigenteEm(soPro, alvo("2026-08-10T00:00:00.000Z"))).toBeNull();
  });

  it("preço de outro provedor não vale para esta chamada @spec:AC-2.2.2", () => {
    const soAnthropic = [preco({ id: "p_ant", provider: "anthropic" })];
    expect(precoVigenteEm(soAnthropic, alvo("2026-08-10T00:00:00.000Z"))).toBeNull();
  });

  /**
   * ☠️ O DESEMPATE, DECLARADO: com `effectiveFrom` IGUAL vence o de MAIOR `id`
   * em ordem lexicográfica — a mesma convenção do `regraVigenteEm` em
   * `company-cost.ts`.
   *
   * O `@@unique([provider, model, effectiveFrom])` torna este empate impossível
   * no banco para o mesmo par. O teste existe assim mesmo porque esta função
   * recebe uma LISTA, e porque esta base já pagou uma vez pelo comentário que
   * prometia garantia de índice e estava errado (B300): sem regra escrita, o
   * custo do mês passaria a depender da ordem em que as linhas voltaram.
   */
  it("effectiveFrom empatado desempata pelo MAIOR id, não pela ordem da lista @spec:AC-2.2.2", () => {
    const mesmoInstante = new Date("2026-08-01T00:00:00.000Z");
    const a = preco({ id: "p_aaa", effectiveFrom: mesmoInstante, inputMicrosPerMTok: 111 });
    const z = preco({ id: "p_zzz", effectiveFrom: mesmoInstante, inputMicrosPerMTok: 999 });

    expect(precoVigenteEm([a, z], alvo("2026-08-05T00:00:00.000Z"))?.id).toBe("p_zzz");
    expect(precoVigenteEm([z, a], alvo("2026-08-05T00:00:00.000Z"))?.id).toBe("p_zzz");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * A LINHA PRONTA PARA GRAVAR
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("montarConsumoDeChamada", () => {
  const base = {
    tenantId: "tnt_1",
    kind: "assistant" as const,
    provider: "gemini",
    model: "gemini-2.5-flash",
    refId: "msg_1",
    inputTokens: 12_000,
    outputTokens: 800,
    cacheWriteTokens: 4_000,
    cacheReadTokens: 30_000,
    em: new Date("2026-08-10T14:00:00.000Z"),
  };

  it("carimba o custo e o preço que o produziu @spec:AC-2.2.1", () => {
    const linha = montarConsumoDeChamada(base, [preco({ id: "p_ago" })]);
    expect(linha.costMicros).toBe(39_600);
    expect(linha.priceRuleId).toBe("p_ago");
    expect(NovoConsumoDeIaSchema.safeParse(linha).success).toBe(true);
  });

  /**
   * ☠️ SEM PREÇO CADASTRADO, A LINHA AINDA NASCE — com os tokens intactos.
   *
   * A linha existir sem custo é recuperável: dá para conferir a fatura do
   * provedor e cadastrar o preço depois, sabendo exatamente quantos tokens
   * houve. A linha NÃO existir não é recuperável por ninguém. Perder a medição
   * por falta de preço é trocar o dado pelo derivado.
   */
  it("sem preço grava costMicros 0, priceRuleId null e PRESERVA os tokens @spec:AC-2.2.3", () => {
    const linha = montarConsumoDeChamada(base, []);
    expect(linha.costMicros).toBe(0);
    expect(linha.priceRuleId).toBeNull();
    expect(linha.inputTokens).toBe(12_000);
    expect(linha.outputTokens).toBe(800);
    expect(linha.cacheWriteTokens).toBe(4_000);
    expect(linha.cacheReadTokens).toBe(30_000);
    expect(NovoConsumoDeIaSchema.safeParse(linha).success).toBe(true);
  });

  it("sem preço não lança — nem com lista vazia, nem com preço de outro modelo @spec:AC-2.2.3", () => {
    expect(() => montarConsumoDeChamada(base, [])).not.toThrow();
    expect(() => montarConsumoDeChamada(base, [preco({ model: "outro" })])).not.toThrow();
  });

  /**
   * `priceRuleId` nulo é o que separa "custou zero" de "não sabíamos o preço".
   * Somados, os dois dão o mesmo total no painel e significam coisas opostas.
   */
  it("custo zero POR falta de preço é distinguível de custo zero por falta de token @spec:AC-2.2.3", () => {
    const semPreco = montarConsumoDeChamada(base, []);
    const semToken = montarConsumoDeChamada(
      { ...base, inputTokens: 0, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0 },
      [preco({ id: "p_ago" })],
    );
    expect(semPreco.costMicros).toBe(0);
    expect(semToken.costMicros).toBe(0);
    expect(semPreco.priceRuleId).toBeNull();
    expect(semToken.priceRuleId).toBe("p_ago");
  });

  it("tenantId e refId ausentes viram null, não string vazia @spec:AC-2.2.3", () => {
    const linha = montarConsumoDeChamada(
      { kind: "scribe", provider: "stub", model: "stub", inputTokens: 0, outputTokens: 0, em: base.em },
      [],
    );
    expect(linha.tenantId).toBeNull();
    expect(linha.refId).toBeNull();
    expect(NovoConsumoDeIaSchema.safeParse(linha).success).toBe(true);
  });

  /**
   * ⚠️ O PERÍODO É O MÊS NO FUSO DO NEGÓCIO, não em UTC (D77/B352).
   *
   * `2026-09-01T01:00:00Z` é 31/08 às 22h em São Paulo. Em UTC esta chamada
   * cairia em setembro — e o custo de agosto ficaria menor do que foi, na
   * mesma direção do defeito que já debitou franquia do mês seguinte uma vez.
   */
  it("o período usa o fuso do negócio: 01/09 01:00Z ainda é 2026-08 @spec:AC-2.2.1", () => {
    const linha = montarConsumoDeChamada(
      { ...base, em: new Date("2026-09-01T01:00:00.000Z") },
      [preco({ id: "p_ago" })],
    );
    expect(linha.period).toBe("2026-08");
  });

  /**
   * ═════════════════════════════════════════════════════════════════════════
   * ☠️ `thinkingTokens` É SUBCONJUNTO DE `outputTokens`, NÃO A QUINTA PARCELA
   * (B388 — decisão do dono, letra B)
   *
   * Os testes acima são de MESA e nenhum deles passa `thinkingTokens`: por
   * isso, quando alguém acrescenta um quinto termo em `custoEmMicros`, **este
   * arquivo inteiro continua verde**. Medido: a mutação que soma
   * `thinkingTokens × outputMicrosPerMTok` matava 3 testes em `@repo/core` e
   * ZERO aqui — na camada que é dona da aritmética.
   *
   * A trava tem que morar onde a conta mora. Se ela só existisse nos adapters,
   * bastaria alguém trocar um adapter de lugar para a decisão evaporar.
   */
  it("thinkingTokens NÃO entra no custo — é subconjunto de outputTokens @spec:AC-2.3.1", () => {
    /* Mesmíssima chamada, uma delas declarando que 800 dos 800 tokens de saída
       foram raciocínio. O custo TEM que ser idêntico: o raciocínio já foi
       cobrado dentro de `outputTokens`. */
    const semRaciocinio = montarConsumoDeChamada(base, [preco({ id: "p_ago" })]);
    const comRaciocinio = montarConsumoDeChamada({ ...base, thinkingTokens: 800 }, [
      preco({ id: "p_ago" }),
    ]);

    expect(semRaciocinio.thinkingTokens).toBe(0);
    expect(comRaciocinio.thinkingTokens).toBe(800);
    // 39.600 micros nos dois — a conta conferida à mão lá em cima não muda.
    expect(comRaciocinio.costMicros).toBe(39_600);
    expect(comRaciocinio.costMicros).toBe(semRaciocinio.costMicros);
    expect(NovoConsumoDeIaSchema.safeParse(comRaciocinio).success).toBe(true);
  });

  /**
   * O campo passa pelo MESMO `contagemUtil` dos outros quatro — a defesa que
   * existe para o `NaN` nunca chegar à multiplicação. Um campo de contagem que
   * escapasse dela seria a única porta aberta que sobrou.
   */
  it("thinkingTokens ausente, negativo ou fracionário vira inteiro útil @spec:AC-2.3.1", () => {
    const precos = [preco({ id: "p_ago" })];
    expect(montarConsumoDeChamada(base, precos).thinkingTokens).toBe(0);
    expect(
      montarConsumoDeChamada({ ...base, thinkingTokens: -5 }, precos).thinkingTokens,
    ).toBe(0);
    expect(
      montarConsumoDeChamada({ ...base, thinkingTokens: 12.9 }, precos).thinkingTokens,
    ).toBe(12);
    expect(
      montarConsumoDeChamada({ ...base, thinkingTokens: Number.NaN }, precos).thinkingTokens,
    ).toBe(0);
  });
});

/**
 * ☠️ B395 — O ACESSÓRIO NÃO PODE DERRUBAR O PRINCIPAL.
 *
 * `thinkingTokens` é INFORMATIVO: por decisão do dono (B388, letra B) ele **não
 * entra no cálculo de custo**. Mesmo assim, acima do teto de
 * `ContagemDeTokensSchema` ele fazia o `parse` do sink lançar — e a linha inteira
 * se perdia: provider, modelo, os quatro contadores E o custo. Um número que não
 * participa da conta apagava a conta.
 *
 * É a MESMA regra que o caso "sem preço cadastrado" logo acima já estabelece —
 * *"a linha existir sem custo é recuperável; a linha não existir não é
 * recuperável por ninguém"* —, aplicada ao raciocínio.
 *
 * ⚠️ ESTES CASOS MORAM AQUI, no pacote DONO da forma da linha, e não no sink que
 * a grava: quem decide o que é contagem válida é `@repo/contracts`. Trava que só
 * vivesse no `apps/web` deixaria este pacote verde sob mutação — regra do
 * AGENTS.md, com dois lastros já pagos (B388 e o `failure-message`).
 */
describe("montarConsumoDeChamada — B395: raciocínio fora de faixa não derruba a linha", () => {
  const base = {
    tenantId: "tnt_1",
    kind: "assistant" as const,
    provider: "gemini",
    model: "gemini-2.5-flash",
    refId: "msg_1",
    inputTokens: 12_000,
    outputTokens: 800,
    cacheWriteTokens: 4_000,
    cacheReadTokens: 30_000,
    em: new Date("2026-08-10T14:00:00.000Z"),
  };

  it("acima do teto, a linha SOBREVIVE e continua validando pelo schema", () => {
    const linha = montarConsumoDeChamada(
      { ...base, thinkingTokens: TETO_DE_CONTAGEM_DE_TOKENS + 1 },
      [],
    );
    /* O que estava em jogo: sem o conserto, ESTA asserção era a que quebrava —
       e junto com ela sumiam os tokens e o custo de uma chamada real. */
    expect(NovoConsumoDeIaSchema.safeParse(linha).success).toBe(true);
  });

  it("o valor implausível vira AUSENTE (0), não o teto", () => {
    /*
     * Clampar para 50.000.000 manteria um número que ninguém mediu e que
     * entraria nas somas do relatório como se fosse observação. Zero é a
     * codificação de "ausente" que a coluna já usa (`NOT NULL DEFAULT 0`).
     */
    const linha = montarConsumoDeChamada(
      { ...base, thinkingTokens: TETO_DE_CONTAGEM_DE_TOKENS + 1 },
      [],
    );
    expect(linha.thinkingTokens).toBe(0);
  });

  it("os OUTROS campos ficam intactos — é isto que o defeito destruía", () => {
    const linha = montarConsumoDeChamada(
      { ...base, thinkingTokens: 9_000_000_000 },
      [preco({ id: "p_ago" })],
    );
    expect(linha.inputTokens).toBe(12_000);
    expect(linha.outputTokens).toBe(800);
    expect(linha.cacheWriteTokens).toBe(4_000);
    expect(linha.cacheReadTokens).toBe(30_000);
    expect(linha.priceRuleId).toBe("p_ago");
    expect(linha.costMicros).toBeGreaterThan(0);
  });

  it("valor plausível continua passando inteiro — o conserto não cega o campo", () => {
    /*
     * O par obrigatório: sem este caso, zerar SEMPRE o `thinkingTokens` passaria
     * verde nos três de cima, e a B388 voltaria por baixo.
     */
    const linha = montarConsumoDeChamada({ ...base, thinkingTokens: 111 }, []);
    expect(linha.thinkingTokens).toBe(111);
  });

  it("a BORDA do teto é inclusiva — exatamente o teto ainda é medição", () => {
    const linha = montarConsumoDeChamada(
      { ...base, outputTokens: TETO_DE_CONTAGEM_DE_TOKENS, thinkingTokens: TETO_DE_CONTAGEM_DE_TOKENS },
      [],
    );
    expect(linha.thinkingTokens).toBe(TETO_DE_CONTAGEM_DE_TOKENS);
    expect(NovoConsumoDeIaSchema.safeParse(linha).success).toBe(true);
  });

  it("`raciocinioForaDeFaixa` responde a pergunta que o log precisa fazer", () => {
    /*
     * ⚠️ Sem esta função o descarte seria SILENCIOSO — e o `0` da coluna, que já
     * significava "não pensou" e "não medido" (B396), ganharia uma terceira
     * leitura indistinguível das outras duas. O log no `usage-sink` é a única
     * coisa que separa os três casos.
     */
    expect(raciocinioForaDeFaixa(TETO_DE_CONTAGEM_DE_TOKENS + 1)).toBe(true);
    expect(raciocinioForaDeFaixa(TETO_DE_CONTAGEM_DE_TOKENS)).toBe(false);
    expect(raciocinioForaDeFaixa(111)).toBe(false);
    expect(raciocinioForaDeFaixa(undefined)).toBe(false);
    expect(raciocinioForaDeFaixa(null)).toBe(false);
  });
});
