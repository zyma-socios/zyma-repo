import { describe, expect, it } from "vitest";
import {
  CriarLancamentoSchema,
  LANCAMENTO_MAX_CENTS,
  PeriodoSchema,
  centavosDeTexto,
  intervaloDoPeriodo,
  margemEmPontos,
  montarRelatorio,
  type LancamentoParaRelatorio,
} from "./company-ledger";

/**
 * SABOTAGEM do livro-caixa da Zyma (gate `testar-sistema:features`, sprint 9).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ESTE ARQUIVO NÃO REPETE `company-ledger.test.ts`
 *
 * Aquele prova o contrato: o caminho que a SPEC descreve, com os casos
 * alternativos que ela lista. Este ataca o que a SPEC NÃO listou — o que um
 * humano cansado digita às onze da noite, o que um período vindo da URL pode
 * conter, o que acontece quando estorno e moeda estrangeira caem no mesmo
 * lançamento, e se a aritmética sobrevive a valores de borda.
 *
 * A régua de prioridade da skill é dinheiro > dados > acesso. Aqui é tudo
 * dinheiro, e a classe de defeito é sempre a mesma: o número sai PLAUSÍVEL.
 * Relatório financeiro errado não derruba página nenhuma — ele só é questionado
 * quando três sócios já decidiram repasse em cima dele.
 *
 * ⚠️ CONVENÇÃO DESTE ARQUIVO. Quando um teste usa `it.fails`, ele descreve o
 * comportamento CORRETO e está vermelho por dentro de propósito: o defeito está
 * aberto no `docs/BUGS.md` com o ID citado no comentário. No dia em que alguém
 * consertar, o `it.fails` passa a FALHAR (porque a asserção passou) e obriga a
 * trocar por um `it` comum. É o oposto de um teste verde que afirma um defeito
 * que já não existe — o erro que o B124 cometeu nesta base.
 */

const lanc = (over: Partial<LancamentoParaRelatorio> = {}): LancamentoParaRelatorio => ({
  kind: "CUSTO",
  category: "IA_RECARGA",
  amountCents: 50_000,
  currency: "BRL",
  competenceDate: new Date("2026-08-15T00:00:00.000Z"),
  cashDate: new Date("2026-08-15T00:00:00.000Z"),
  voidedAt: null,
  ...over,
});

/* ═══════════════════════════════════════════════════════════════════════════
 * `centavosDeTexto` — a função que corrompe dinheiro em silêncio
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("sabotagem do valor digitado", () => {
  /**
   * O erro de 100× tem duas direções, e as duas passam despercebidas: para cima
   * o total incha, para baixo ele encolhe. Nenhuma quebra tela.
   */
  it("recusa toda notação que NÃO é pt-BR, em vez de adivinhar", () => {
    const hostis = [
      "1,234.56", // americano completo
      "1.234.56", // americano com milhar e decimal de 2
      "12.34", // decimal americano curto
      "1.2", // ponto com uma casa
      "1.2345", // ponto com quatro casas
      "50e2", // notação científica
      "1e3",
      "0x64", // hexadecimal
      "Infinity",
      "NaN",
      "+50", // sinal explícito
      "-50",
      "R$-50",
      "50-", // sinal no fim
      ".50", // sem parte inteira
      ",",
      ",50",
      "50,", // vírgula órfã
      "50,000", // três casas decimais (ou milhar americano — ambíguo dos dois jeitos)
      "1..234",
      "1,2,3",
      "R$", // só o símbolo
      "５０", // dígitos de largura inteira
      "٥٠", // dígitos indo-arábicos
      "cinquenta",
      "1.234,5.6",
    ];
    for (const bruto of hostis) {
      expect(centavosDeTexto(bruto), bruto).toBeNull();
    }
  });

  it("aceita as formas que uma pessoa realmente digita", () => {
    expect(centavosDeTexto("50")).toBe(5_000);
    expect(centavosDeTexto("  50  ")).toBe(5_000);
    expect(centavosDeTexto("R$50")).toBe(5_000);
    expect(centavosDeTexto("r$ 50")).toBe(5_000);
    // Espaço no meio: quem cola de planilha traz separador de milhar como espaço.
    expect(centavosDeTexto("1 234,56")).toBe(123_456);
    // Espaço NÃO-QUEBRÁVEL — é o que o próprio `Intl` produz depois do "R$".
    expect(centavosDeTexto("R$ 1.234,56")).toBe(123_456);
    expect(centavosDeTexto("007")).toBe(700);
  });

  /**
   * ⚠️ A VOLTA COMPLETA. A tela formata com `Intl.NumberFormat("pt-BR")` e a
   * pessoa copia e cola esse texto de volta no campo — do relatório para o
   * lançamento seguinte, ou de uma conversa entre os sócios. Se a ida e a volta
   * não fecharem, o valor muda sozinho no caminho.
   */
  it("o que a tela imprime volta a ser o MESMO número de centavos", () => {
    const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
    const valores = [1, 9, 99, 100, 101, 999, 1_000, 12_345, 100_000, 1_234_567, 99_999_999, LANCAMENTO_MAX_CENTS];
    for (const cents of valores) {
      expect(centavosDeTexto(BRL.format(cents / 100)), `${cents}`).toBe(cents);
    }
  });

  /**
   * Estouro de precisão: acima de `Number.MAX_SAFE_INTEGER` a aritmética de
   * ponto flutuante começa a arredondar em silêncio, e um livro-caixa que
   * arredonda sozinho não é livro-caixa.
   */
  it("recusa o que não cabe em inteiro seguro, em vez de arredondar", () => {
    expect(centavosDeTexto("9".repeat(20))).toBeNull();
    expect(centavosDeTexto("90071992547409,93")).toBeNull();
    /*
     * A borda EXATA: `Number.MAX_SAFE_INTEGER` é 9_007_199_254_740_991, e
     * `Number.isSafeInteger` recusa o 992 — o primeiro valor em que a soma
     * deixaria de ser representável sem perda. Um centavo abaixo ainda passa.
     */
    expect(centavosDeTexto("90071992547409,92")).toBeNull();
    expect(centavosDeTexto("90071992547409,91")).toBe(Number.MAX_SAFE_INTEGER);
  });

  /**
   * ⚠️ ACHADO B144 — `"0"` devolve `0`, e `0` NÃO é `null`. (O ID é do gate
   * `verificar-seguranca:piso`, que rodou na mesma árvore e chegou ao mesmo
   * ponto por outro caminho; aqui fica a trava executável.)
   *
   * O docblock da função promete: "Devolve `null` no que não dá para ler. `null`
   * é recusa; zero seria um valor". Zero É um valor aqui, e o formulário só
   * bloqueia o envio em `centavos === null`: com "0" digitado, o botão fica
   * habilitado, a prévia diz "Vai lançar R$ 0,00" e a recusa só vem do servidor.
   *
   * Este teste fixa o comportamento ATUAL para o defeito não mudar de forma sem
   * ninguém ver; o teste do comportamento desejado está logo abaixo, em
   * `it.fails`.
   */
  it("zero é RECUSA na leitura, e não só no servidor (B144 fechado)", () => {
    // Antes devolvia `0`: a prévia dizia "Vai lançar R$ 0,00" com o botão
    // habilitado, e a pessoa só descobria depois de clicar. Agora a leitura e o
    // botão contam a mesma história.
    expect(centavosDeTexto("0")).toBeNull();
    expect(centavosDeTexto("0,00")).toBeNull();
    expect(centavosDeTexto("R$ 0,00")).toBeNull();

    // E o servidor de fato recusa — é a segunda metade da prova.
    const r = CriarLancamentoSchema.safeParse({
      kind: "CUSTO",
      category: "IA_RECARGA",
      amountCents: 0,
      competenceDate: "2026-08-13T00:00:00.000Z",
      cashDate: "2026-08-13T00:00:00.000Z",
    });
    expect(r.success).toBe(false);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * O PERÍODO — o único campo desta aba que vem da URL
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("sabotagem do período", () => {
  it("o formato óbvio errado é recusado", () => {
    for (const p of ["", "2026", "2026-8", "26-08", "2026/08", "2026-08-13", "abc", "  2026-08  "]) {
      expect(PeriodoSchema.safeParse(p).success, p).toBe(false);
    }
  });

  /**
   * ⚠️ ACHADO B130 — `PeriodoSchema` só olha o FORMATO, não o calendário.
   *
   * `/financeiro?periodo=2026-13` passa pela validação, `intervaloDoPeriodo`
   * transborda para janeiro de 2027 e a aba mostra o mês seguinte com um rótulo
   * que ninguém pediu. Dois endereços diferentes passam a mostrar o mesmo mês, e
   * a trilha `finance.viewed` grava a janela transbordada.
   *
   * Não é dinheiro errado — é endereço que mente sobre o mês que abriu, numa
   * tela cujo propósito declarado é ser COMPARTILHADA entre os três sócios.
   */
  it("recusa mês fora de 01–12 (B130 fechado)", () => {
    expect(PeriodoSchema.safeParse("2026-13").success).toBe(false);
    expect(PeriodoSchema.safeParse("2026-00").success).toBe(false);
    expect(PeriodoSchema.safeParse("2026-99").success).toBe(false);
  });

  /**
   * ⚠️ O PRIMEIRO CONSERTO FECHOU SÓ METADE DA CLASSE — e é o padrão que este
   * projeto já viu três vezes.
   *
   * O `refine` do mês entrou e o ano ficou aberto. `Date.UTC` REMAPEIA ano de
   * dois dígitos para 1900+ano — regra da linguagem, não do nosso código —,
   * então `0050-03` passava e a janela virava março de **1950**: uma varredura
   * de setenta e cinco anos atrás, gravada na trilha como se alguém tivesse
   * pedido. Achado pela rerodada do gate de segurança (B174).
   *
   * A lição não é sobre datas: quando um conserto fecha UM valor de um campo,
   * vale perguntar quais outros valores do MESMO campo têm o mesmo destino.
   */
  it("recusa ano que a linguagem reescreve — a outra metade do B130 (B174)", () => {
    expect(PeriodoSchema.safeParse("0050-03").success).toBe(false);
    expect(PeriodoSchema.safeParse("0099-12").success).toBe(false);
    expect(PeriodoSchema.safeParse("0000-01").success).toBe(false);
    // E o ano de verdade continua passando.
    expect(PeriodoSchema.safeParse("2026-08").success).toBe(true);
  });

  /**
   * ☠️ ESTES DOIS CASOS FORAM VIRADOS EM 17/08/2026 (D77), e a virada é a
   * notícia — não um detalhe de migração.
   *
   * Eles afirmavam o comportamento do `Date.UTC`, que **nunca recusa nada**:
   * `"0050-03"` virava março de **1950** (a linguagem remapeia ano de dois
   * dígitos) e `"2026-13"` rolava para janeiro de 2027. Estavam escritos como
   * LEMBRETE — "a aritmética é pura, quem valida é o schema na borda" —, e o
   * B174 nasceu justamente de uma action que era borda e não tinha a guarda.
   *
   * Com `date-fns-tz` esses valores não produzem mais uma janela plausível, e
   * `inicioDoDiaNoFusoDoNegocio` passou a **LANÇAR** em vez de devolver
   * `Invalid Date` — o porquê está no docblock de `garantirInstanteValido`.
   * Resumo: janela de relatório de dinheiro que não dá para calcular não tem
   * resposta correta para devolver, e falhar longe da causa é o mesmo defeito
   * adiado.
   *
   * ⚠️ A LIÇÃO DO B130/B174 NÃO FOI REVOGADA, ela foi REFORÇADA: a validação na
   * borda continua obrigatória (`PeriodoSchema` nos dois call-sites reais), e
   * agora quem esquecer descobre na hora, com o valor ofensor na mensagem, em
   * vez de receber um relatório de 1950 com cara de normal.
   */
  it("ano que a linguagem remapeava agora é RECUSADO, não vira 1950 (B174)", () => {
    expect(() => intervaloDoPeriodo("0050-03")).toThrow(RangeError);
    // A mensagem carrega o valor ofensor — é o que torna o erro acionável.
    expect(() => intervaloDoPeriodo("0050-03")).toThrow(/"0050-03"/);
  });

  it("e o transbordo de mês também é recusado, em vez de rolar em silêncio (B130)", () => {
    expect(() => intervaloDoPeriodo("2026-13")).toThrow(RangeError);
    expect(() => intervaloDoPeriodo("2026-00")).toThrow(RangeError);
  });

  it("o período VÁLIDO continua passando — a recusa não pegou geral", () => {
    // A trava contra "consertei recusando tudo", que é o modo de errar mais
    // barato depois de uma mudança dessas.
    expect(() => intervaloDoPeriodo("2026-08")).not.toThrow();
    expect(intervaloDoPeriodo("2026-08").de.toISOString()).toBe("2026-08-01T03:00:00.000Z");
  });

  it("a janela é semiaberta: o primeiro instante entra, o do mês seguinte não", () => {
    const { de, ate } = intervaloDoPeriodo("2026-08");
    const naBorda = lanc({ cashDate: new Date(de) });
    const umMsAntesDoFim = lanc({ cashDate: new Date(ate.getTime() - 1) });
    const noFim = lanc({ cashDate: new Date(ate) });

    const r = montarRelatorio([naBorda, umMsAntesDoFim, noFim], "2026-08", "caixa");
    expect(r.saidasCents).toBe(100_000);
  });

  it("fevereiro de ano bissexto fecha no dia 29, não no 28", () => {
    const bissexto = lanc({ cashDate: new Date("2028-02-29T23:59:59.999Z") });
    expect(montarRelatorio([bissexto], "2028-02", "caixa").saidasCents).toBe(50_000);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * O CRITÉRIO DO EVALUATOR, com as TRÊS recargas do dono juntas
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("três recargas no mesmo mês, uma delas consumida no seguinte", () => {
  /*
   * O cenário do dono (07/08) e o do evaluator (SPEC 9.4) na MESMA fixture,
   * porque é assim que o mês real fica: três recargas em agosto, cada uma com
   * seu motivo, e a terceira comprada no fim do mês para queimar em setembro.
   */
  const recargas = [
    lanc({
      amountCents: 30_000,
      cashDate: new Date("2026-08-03T00:00:00.000Z"),
      competenceDate: new Date("2026-08-03T00:00:00.000Z"),
    }),
    lanc({
      amountCents: 45_000,
      cashDate: new Date("2026-08-17T00:00:00.000Z"),
      competenceDate: new Date("2026-08-17T00:00:00.000Z"),
    }),
    lanc({
      amountCents: 60_000,
      cashDate: new Date("2026-08-29T00:00:00.000Z"), // pagou no fim de agosto
      competenceDate: new Date("2026-09-02T00:00:00.000Z"), // queimou em setembro
    }),
  ];

  it("o CAIXA de agosto tem as três; o RESULTADO de agosto tem duas", () => {
    expect(montarRelatorio(recargas, "2026-08", "caixa").saidasCents).toBe(135_000);
    expect(montarRelatorio(recargas, "2026-08", "competencia").saidasCents).toBe(75_000);
  });

  it("e setembro é o espelho: nada no caixa, a terceira no resultado", () => {
    expect(montarRelatorio(recargas, "2026-09", "caixa").saidasCents).toBe(0);
    expect(montarRelatorio(recargas, "2026-09", "competencia").saidasCents).toBe(60_000);
  });

  /**
   * ⚠️ A soma por categoria NÃO é a lista. O agregado devolve UMA linha para as
   * três recargas — e é por isso que o critério "três lançamentos com motivo e
   * data" não pode ser conferido aqui: ele é conferido na LISTA (ver
   * `apps/admin/test/financeiro-lista.test.tsx`). Este teste existe para que a
   * confusão entre os dois fique registrada em código.
   */
  it("o agregado por categoria colapsa as três numa linha só — a lista é que não pode", () => {
    const porCategoria = montarRelatorio(recargas, "2026-08", "caixa").porCategoria;
    expect(porCategoria).toEqual([
      { category: "IA_RECARGA", kind: "CUSTO", totalCents: 135_000 },
    ]);
    expect(porCategoria).toHaveLength(1);
  });

  /**
   * ⚠️ O CONSUMO DE IA NÃO ENTRA EM NENHUM DOS DOIS, e a prova é ESTRUTURAL:
   * `montarRelatorio` só sabe somar o que está em `lancamentos`. Não existe
   * parâmetro, campo ou caminho por onde o consumo medido (`AiUsageEvent`)
   * alcance `entradasCents`, `saidasCents` ou `porCategoria` — o dinheiro saiu
   * na recarga, que já está lançada (decisão do dono, 13/08).
   *
   * A tentação futura é somar: num mês SEM recarga o relatório parece não ter
   * custo de IA. Este teste é a trava — se alguém acrescentar o consumo à conta,
   * o total de agosto deixa de ser exatamente a soma das três recargas.
   */
  it("nenhuma entrada de consumo alcança o total — só lançamento soma", () => {
    const dfc = montarRelatorio(recargas, "2026-08", "caixa");
    const somaDosLancamentos = recargas
      .filter((l) => l.cashDate >= new Date("2026-08-01") && l.cashDate < new Date("2026-09-01"))
      .reduce((t, l) => t + l.amountCents, 0);

    expect(dfc.saidasCents).toBe(somaDosLancamentos);
    expect(dfc.entradasCents).toBe(0);
    expect(dfc.porCategoria.reduce((t, l) => t + l.totalCents, 0)).toBe(somaDosLancamentos);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * ESTORNO × MOEDA — o cruzamento que nenhum dos dois testes anteriores cobre
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("estorno e moeda ao mesmo tempo", () => {
  /**
   * A ordem importa: estornado sai PRIMEIRO, então um lançamento em dólar JÁ
   * ESTORNADO conta como estorno e não como "ficou de fora por moeda". Sem esta
   * trava, uma refatoração que invertesse a ordem faria a tela avisar duas vezes
   * sobre o mesmo lançamento — e "2 lançamentos ficaram de fora" quando é um só
   * é a ressalva mentindo, que é pior que ressalva nenhuma.
   */
  it("estornado em outra moeda conta UMA vez, como estorno", () => {
    const r = montarRelatorio(
      [lanc(), lanc({ currency: "USD", voidedAt: new Date() })],
      "2026-08",
      "caixa",
    );
    expect(r.estornadosIgnorados).toBe(1);
    expect(r.ignoradosPorMoeda).toBe(0);
    expect(r.saidasCents).toBe(50_000);
  });

  it("moeda é comparada exatamente — `brl` minúsculo NÃO é `BRL`", () => {
    // O Stripe devolve a moeda em minúsculas; quem grava precisa normalizar.
    // Se a normalização falhar, o lançamento vira "outra moeda" e some do total
    // — com a ressalva acesa, que é o desfecho seguro.
    const r = montarRelatorio([lanc({ currency: "brl" })], "2026-08", "caixa");
    expect(r.saidasCents).toBe(0);
    expect(r.ignoradosPorMoeda).toBe(1);
  });

  it("um mês inteiro em moeda estrangeira devolve zero COM a ressalva acesa", () => {
    // O pior desfecho possível seria um zero silencioso: "não gastamos nada".
    const r = montarRelatorio(
      [lanc({ currency: "USD" }), lanc({ currency: "USD" }), lanc({ currency: "EUR" })],
      "2026-08",
      "caixa",
    );
    expect(r.saidasCents).toBe(0);
    expect(r.ignoradosPorMoeda).toBe(3);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * MARGEM — o número que decide repasse
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("sabotagem da margem", () => {
  it("mês inteiramente vazio é `null`, não zero", () => {
    expect(margemEmPontos(montarRelatorio([], "2026-08", "competencia"))).toBeNull();
  });

  it("custo sem receita nenhuma é `null` — nunca −100%", () => {
    const dre = montarRelatorio([lanc({ amountCents: 1 })], "2026-08", "competencia");
    expect(margemEmPontos(dre)).toBeNull();
    expect(margemEmPontos(dre)).not.toBe(-100);
  });

  /**
   * A receita existe mas ficou de fora por moeda: `entradasCents` é zero, e a
   * margem tem de ser `null` — não "−100%". A tela mostra a ressalva de moeda ao
   * lado, e as duas coisas juntas contam a verdade: o total está incompleto e a
   * margem não é calculável.
   */
  it("receita que ficou de fora por moeda não vira margem negativa", () => {
    const dre = montarRelatorio(
      [
        lanc({ kind: "RECEITA", category: "ASSINATURA", amountCents: 500_000, currency: "USD" }),
        lanc({ kind: "CUSTO", category: "INFRAESTRUTURA", amountCents: 20_000 }),
      ],
      "2026-08",
      "competencia",
    );
    expect(dre.entradasCents).toBe(0);
    expect(dre.ignoradosPorMoeda).toBe(1);
    expect(margemEmPontos(dre)).toBeNull();
  });

  it("receita inteiramente estornada também é `null`", () => {
    const dre = montarRelatorio(
      [
        lanc({ kind: "RECEITA", category: "ASSINATURA", amountCents: 100_000, voidedAt: new Date() }),
        lanc({ kind: "CUSTO", category: "INFRAESTRUTURA", amountCents: 10_000 }),
      ],
      "2026-08",
      "competencia",
    );
    expect(margemEmPontos(dre)).toBeNull();
  });

  it("custo zero com receita dá 100%, e não estoura", () => {
    const dre = montarRelatorio(
      [lanc({ kind: "RECEITA", category: "ASSINATURA", amountCents: 100_000 })],
      "2026-08",
      "competencia",
    );
    expect(margemEmPontos(dre)).toBe(100);
  });

  it("nunca devolve `Infinity` nem `NaN`, em nenhuma combinação", () => {
    const combinacoes: LancamentoParaRelatorio[][] = [
      [],
      [lanc()],
      [lanc({ kind: "RECEITA", category: "ASSINATURA" })],
      [lanc({ kind: "RECEITA", category: "ASSINATURA", amountCents: 1 }), lanc({ amountCents: LANCAMENTO_MAX_CENTS })],
      [lanc({ currency: "USD" })],
      [lanc({ voidedAt: new Date() })],
    ];
    for (const c of combinacoes) {
      const m = margemEmPontos(montarRelatorio(c, "2026-08", "competencia"));
      expect(m === null || Number.isFinite(m)).toBe(true);
    }
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * O QUADRO POR CATEGORIA — achado B131
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("por categoria mistura entrada e saída", () => {
  /**
   * ⚠️ ACHADO B131. `porCategoria` soma RECEITA e CUSTO no mesmo mapa, sem sinal
   * e sem separação — e a tela imprime a lista ordenada da maior para a menor.
   * Num mês com receita, "Assinatura de cliente" aparece no TOPO do quadro
   * intitulado "Por categoria", ao lado de "Infraestrutura", sem nada no texto
   * dizendo que uma entrou e a outra saiu.
   *
   * O total de cima (Entrou/Saiu/Resultado) está certo — o defeito é do quadro
   * de baixo, que é justamente onde alguém olha para responder "o que mais
   * pesa". Ler a maior receita como o maior custo é a leitura natural.
   *
   * O teste fixa o comportamento atual; o desejado está no `it.fails` seguinte.
   */
  it("receita e custo dividem o quadro COM sinal, e o custo vem primeiro (B131 fechado)", () => {
    const r = montarRelatorio(
      [
        lanc({ kind: "RECEITA", category: "ASSINATURA", amountCents: 900_000 }),
        lanc({ kind: "CUSTO", category: "INFRAESTRUTURA", amountCents: 120_000 }),
      ],
      "2026-08",
      "competencia",
    );

    /*
     * Antes a maior RECEITA liderava um quadro que o olho lê como despesas —
     * total certo, leitura errada. Agora CUSTO vem primeiro (é o que se procura
     * aqui) e cada linha carrega o `kind`, que a tela transforma em `+`/`−`.
     */
    expect(r.porCategoria).toEqual([
      { category: "INFRAESTRUTURA", kind: "CUSTO", totalCents: 120_000 },
      { category: "ASSINATURA", kind: "RECEITA", totalCents: 900_000 },
    ]);
    // A linha da receita é indistinguível da linha de custo: mesmo formato,
    // A ordenação deixou de ser só por tamanho: CUSTO primeiro, e dentro
    // dele o maior no topo. Receita vai para o fim porque já está no
    // "Entrou" acima — aqui ela é detalhe, não manchete.
    expect(r.porCategoria[0]!.kind).toBe("CUSTO");
  });

  /**
   * O que deveria acontecer: a linha de categoria carrega a natureza, para a
   * tela poder separar (ou pelo menos marcar) entrada e saída. Enquanto B131
   * estiver aberto, este teste está vermelho por dentro.
   */
  it("a linha por categoria diz se é entrada ou saída (B131 fechado)", () => {
    const r = montarRelatorio(
      [lanc({ kind: "RECEITA", category: "ASSINATURA", amountCents: 900_000 })],
      "2026-08",
      "competencia",
    );
    expect(r.porCategoria[0]).toHaveProperty("kind");
  });
});
