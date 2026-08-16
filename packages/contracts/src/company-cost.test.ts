import { describe, expect, it } from "vitest";
import {
  FaixasSchema,
  SalvarCustoSchema,
  custoEstimado,
  custoMedidoPorUnidade,
  desvioDaEstimativa,
  mesesAfetados,
  precoUnitario,
  regraVigenteEm,
  type Faixa,
} from "./company-cost";

/**
 * A ARITMÉTICA DOS CUSTOS VARIÁVEIS (Sprint 12).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE SE PROVA AQUI, E POR QUE NENHUMA DELAS QUEBRA TELA
 *
 * Todas as garantias deste arquivo erram para o lado do dinheiro, em silêncio:
 *
 *   • meses fechados continuam fechados quando o custo muda;
 *   • faixa com buraco não deixa volume sem preço;
 *   • faixa sobreposta não faz o mesmo mês custar dois valores;
 *   • "sem recarga" e "sem consumo" não viram R$ 0,00 por consulta.
 *
 * A última é a mais atraente de errar: zero é um número plausível, e num painel
 * que decide repasse ele passa despercebido por meses.
 */

const faixa = (minQty: number, maxQty: number | null, unitCents: number): Faixa => ({
  minQty,
  maxQty,
  unitCents,
});

/* ═══════════════════════════════════════════════════════════════════════════
 * A REGRA VIGENTE — o passado não se reescreve SOZINHO
 *
 * ⚠️ O título dizia "o passado não se reescreve", e a D70 tornou isso falso
 * (B298): um mês fechado muda de valor por regra retroativa ou por correção.
 * O que estes testes guardam é a outra afirmação, a que continua verdadeira —
 * a busca resolve a cadeia de `corrigeId` e devolve UMA ponta por mês, de
 * forma determinística, e nada aqui sobrescreve ou apaga linha gravada.
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("qual regra vale em qual mês", () => {
  /** Uma regra ORIGINAL — sem correção apontando para ela. */
  const reg = (id: string, validFrom: string, unitCents: number, corrigeId: string | null = null) => ({
    id,
    validFrom,
    corrigeId,
    faixas: [faixa(1, null, unitCents)],
  });

  const regras = [reg("a", "2026-01", 80), reg("b", "2026-08", 85), reg("c", "2026-11", 120)];

  /**
   * ⚠️ O TESTE CENTRAL DO SPRINT.
   *
   * A alternativa que este modelo recusa é guardar UM valor e editá-lo. Com
   * ela, subir o custo em novembro faria o relatório de agosto — já lido, já
   * usado para decidir repasse — passar a mostrar outro número, sem nada
   * indicando que mudou. História que se reescreve sozinha é a pior classe de
   * erro num painel entre sócios: ninguém desconfia de um número que sempre
   * esteve ali.
   */
  it("agosto continua com o custo de agosto depois de novembro mudar", () => {
    expect(regraVigenteEm(regras, "2026-08")?.faixas[0]!.unitCents).toBe(85);
    expect(regraVigenteEm(regras, "2026-09")?.faixas[0]!.unitCents).toBe(85);
    expect(regraVigenteEm(regras, "2026-11")?.faixas[0]!.unitCents).toBe(120);
    expect(regraVigenteEm(regras, "2027-03")?.faixas[0]!.unitCents).toBe(120);
  });

  it("mês ANTERIOR à primeira regra não tem custo — e isso é `null`, não zero", () => {
    // Zero diria que a consulta era de graça em 2025. `null` diz que ninguém
    // registrou quanto custava, que é a verdade.
    expect(regraVigenteEm(regras, "2025-12")).toBeNull();
  });

  it("a regra vale a partir do PRÓPRIO mês, não do seguinte", () => {
    expect(regraVigenteEm(regras, "2026-01")?.faixas[0]!.unitCents).toBe(80);
  });

  it("a ordem de entrada não importa — quem decide é a data", () => {
    const embaralhadas = [regras[2]!, regras[0]!, regras[1]!];
    expect(regraVigenteEm(embaralhadas, "2026-09")?.faixas[0]!.unitCents).toBe(85);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * A CADEIA DE CORREÇÕES — D70
 *
 * ⚠️ POR QUE ISTO EXISTE. Eu afirmava que "meses fechados ficam fechados", e o
 * gate de segurança provou que era falso: um INSERT retroativo mudava três
 * meses de uma vez, sem passar por UPDATE nem DELETE (B242).
 *
 * A resposta do dono separou dois casos que eu tinha juntado, e a régua que
 * saiu deles é: **preencher vazio é livre; substituir o que já valia exige
 * dizer o quê.** Corrigir não pode apagar o fato de que houve engano — é ele
 * que explica, meses depois, por que um relatório antigo dizia outra coisa.
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("a cadeia de correções", () => {
  const reg = (
    id: string,
    validFrom: string,
    unitCents: number,
    corrigeId: string | null = null,
  ) => ({ id, validFrom, corrigeId, faixas: [faixa(1, null, unitCents)] });

  /**
   * ⚠️ A CORREÇÃO GANHA, E A ERRADA CONTINUA NO CONJUNTO.
   *
   * Nada é editado e nada é apagado — o GRANT segue sem `UPDATE` e sem
   * `DELETE`. A garantia fica MAIS forte que antes: a história não só não se
   * perde, como fica legível.
   */
  it("a correção vence a regra que ela corrige", () => {
    const regras = [reg("a", "2026-08", 85), reg("b", "2026-08", 90, "a")];

    expect(regraVigenteEm(regras, "2026-08")?.id).toBe("b");
    expect(regraVigenteEm(regras, "2026-08")?.faixas[0]!.unitCents).toBe(90);
  });

  it("e a corrente segue até a ponta, com mais de uma correção", () => {
    const regras = [
      reg("a", "2026-08", 85),
      reg("b", "2026-08", 90, "a"),
      reg("c", "2026-08", 88, "b"),
    ];

    expect(regraVigenteEm(regras, "2026-08")?.faixas[0]!.unitCents).toBe(88);
  });

  /**
   * Corrigir agosto não pode MOVER agosto: a correção herda o `validFrom` da
   * regra corrigida. Se ela pudesse trazer outro, corrigir viraria um jeito
   * oblíquo de retroagir sem dizer.
   */
  it("corrigir agosto não mexe em setembro, que tem regra própria", () => {
    const regras = [
      reg("a", "2026-08", 85),
      reg("b", "2026-08", 90, "a"),
      reg("c", "2026-09", 100),
    ];

    expect(regraVigenteEm(regras, "2026-08")?.faixas[0]!.unitCents).toBe(90);
    expect(regraVigenteEm(regras, "2026-09")?.faixas[0]!.unitCents).toBe(100);
  });

  /**
   * A ordem de entrada não pode decidir o preço — e o `createdAt` não serve de
   * desempate porque duas correções podem cair no mesmo milissegundo.
   */
  it("a ordem do array não muda o resultado", () => {
    const a = reg("a", "2026-08", 85);
    const b = reg("b", "2026-08", 90, "a");

    expect(regraVigenteEm([a, b], "2026-08")?.id).toBe("b");
    expect(regraVigenteEm([b, a], "2026-08")?.id).toBe("b");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * OS MESES AFETADOS — o que a tela é obrigada a mostrar antes de salvar
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("quais meses mudam de valor", () => {
  const reg = (
    id: string,
    validFrom: string,
    unitCents: number,
    corrigeId: string | null = null,
  ) => ({ id, validFrom, corrigeId, faixas: [faixa(1, null, unitCents)] });

  /**
   * ⚠️ O CASO QUE A D70 LIBEROU: preencher vazio. Nenhum relatório muda de
   * valor — eles passam a TER valor onde não tinham. Por isso os `antesCents`
   * vêm `null`: é a diferença entre "vai mudar" e "vai passar a existir".
   */
  it("sem regra nenhuma, tudo o que se preenche é vazio", () => {
    const r = mesesAfetados([], "2026-06", "2026-08");

    expect(r.map((m) => m.periodo)).toEqual(["2026-06", "2026-07", "2026-08"]);
    expect(r.every((m) => m.tinhaRegra === false)).toBe(true);
    expect(r.every((m) => m.antesCents === null)).toBe(true);
  });

  /**
   * ⚠️ O CASO QUE A D70 PROIBIU EM SILÊNCIO: passar por cima. Com regra em
   * março, inserir em janeiro muda janeiro e fevereiro — e a tela precisa
   * dizer QUAIS, com o valor que eles tinham.
   */
  it("com regra existente, os meses cobertos por ela aparecem com o valor ANTIGO", () => {
    const r = mesesAfetados([reg("a", "2026-01", 80)], "2026-01", "2026-03");

    // Todos os três eram cobertos pela regra de janeiro: os três mudam.
    expect(r).toEqual([
      { periodo: "2026-01", tinhaRegra: true, antesCents: 80 },
      { periodo: "2026-02", tinhaRegra: true, antesCents: 80 },
      { periodo: "2026-03", tinhaRegra: true, antesCents: 80 },
    ]);
  });

  /**
   * ⚠️ A TRAVA DO B296, E ELA GUARDA A CLASSIFICAÇÃO, NÃO O CENTAVO.
   *
   * Regra de MAIS DE UMA FAIXA não tem "o preço do mês" — ele dependeu do
   * volume, e citar a primeira faixa afirmava um número que só valia se o
   * volume tivesse caído nela. Mas o mês MUDA do mesmo jeito, e é por isso que
   * `tinhaRegra` existe separado: enquanto a tela classificava por
   * `antesCents !== null`, zerar o preço mandaria este mês para o texto que
   * diz "nenhum relatório muda de valor" — trocando uma mentira de centavo por
   * uma mentira de consequência.
   */
  it("regra MULTIFAIXA: o mês muda, mas não há um preço único a citar", () => {
    const multifaixa = {
      id: "m",
      validFrom: "2026-01",
      corrigeId: null,
      faixas: [faixa(1, 100, 33), faixa(101, null, 22)],
    };

    const r = mesesAfetados([multifaixa], "2026-01", "2026-02");

    expect(r).toEqual([
      { periodo: "2026-01", tinhaRegra: true, antesCents: null },
      { periodo: "2026-02", tinhaRegra: true, antesCents: null },
    ]);
    // O que NÃO pode acontecer: o mês ser lido como vazio.
    expect(r.some((m) => !m.tinhaRegra)).toBe(false);
  });

  /**
   * ⚠️ O MÊS COBERTO POR REGRA MAIS RECENTE NÃO MUDA — e este é o teste que
   * impede a tela de assustar à toa. Inserir em janeiro com regra em março
   * mexe em janeiro e fevereiro; março em diante continua com a dele.
   */
  it("mês com regra POSTERIOR ao novo validFrom não é afetado", () => {
    const r = mesesAfetados([reg("a", "2026-03", 90)], "2026-01", "2026-05");

    expect(r.map((m) => m.periodo)).toEqual(["2026-01", "2026-02"]);
    expect(r.every((m) => m.tinhaRegra === false)).toBe(true);
    expect(r.every((m) => m.antesCents === null)).toBe(true);
  });

  it("regra que só vale do mês que vem não afeta nada", () => {
    expect(mesesAfetados([reg("a", "2026-01", 80)], "2026-09", "2026-08")).toEqual([]);
  });

  it("a conta para no mês corrente — o futuro ainda não foi lido por ninguém", () => {
    const r = mesesAfetados([], "2026-11", "2026-12");
    expect(r.map((m) => m.periodo)).toEqual(["2026-11", "2026-12"]);
  });

  it("atravessa a virada do ano sem transbordar", () => {
    const r = mesesAfetados([], "2026-11", "2027-01");
    expect(r.map((m) => m.periodo)).toEqual(["2026-11", "2026-12", "2027-01"]);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * AS FAIXAS — buraco e sobreposição são erros silenciosos
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("a tabela de faixas", () => {
  /**
   * ☠️ B228 — O `.sort` DO `superRefine` NÃO ERA EXERCIDO POR NADA.
   *
   * Trocar `[...faixas].sort((a, b) => a.minQty - b.minQty)` por `[...faixas]`
   * sobrevivia aos 410 testes: todos os casos existentes já chegavam ordenados,
   * então a ordenação nunca fazia diferença.
   *
   * E ela é carga real no sentido de ACEITAR: sem o `sort`, uma tabela VÁLIDA
   * digitada fora de ordem seria recusada com "a primeira faixa precisa começar
   * em 1" — sobre uma tabela cuja primeira faixa começa em 1. A mensagem estaria
   * errada e a pessoa não teria como consertar o que já está certo.
   *
   * A UI ordena antes de enviar, então isto nunca apareceu na tela. O contrato é
   * quem recusa, e ele precisa valer sozinho — quem chama pode ser outro amanhã.
   */
  it("aceita a tabela VÁLIDA digitada fora de ordem", () => {
    const r = FaixasSchema.safeParse([
      { minQty: 500, maxQty: null, unitCents: 240 },
      { minQty: 1, maxQty: 499, unitCents: 290 },
    ]);

    expect(r.success).toBe(true);
  });

  /** E continua recusando o que é de fato inválido, mesmo fora de ordem. */
  it("mas recusa a que não começa em 1, na ordem que vier", () => {
    const r = FaixasSchema.safeParse([
      { minQty: 500, maxQty: null, unitCents: 240 },
      { minQty: 10, maxQty: 499, unitCents: 290 },
    ]);

    expect(r.success).toBe(false);
  });

  it("aceita a tabela bem formada", () => {
    const r = FaixasSchema.safeParse([
      faixa(1, 100, 150),
      faixa(101, 500, 120),
      faixa(501, null, 90),
    ]);
    expect(r.success).toBe(true);
  });

  it("preço único é uma faixa só — não existem dois mecanismos", () => {
    const r = FaixasSchema.safeParse([faixa(1, null, 85)]);
    expect(r.success).toBe(true);
  });

  /**
   * Buraco significa volume para o qual não existe preço, e o custo do mês
   * simplesmente não sai. É silencioso ao salvar e caro no fechamento.
   */
  it("RECUSA buraco entre faixas", () => {
    const r = FaixasSchema.safeParse([faixa(1, 100, 150), faixa(200, null, 90)]);
    expect(r.success).toBe(false);
    if (r.success) return;
    expect(r.error.issues[0]!.message).toMatch(/buraco entre 100 e 200/i);
  });

  /**
   * Sobreposição é pior que buraco: o mês passa a custar valores diferentes em
   * duas aberturas da tela, porque a conta depende da ordem de leitura.
   */
  it("RECUSA faixas que se sobrepõem", () => {
    const r = FaixasSchema.safeParse([faixa(1, 100, 150), faixa(50, null, 90)]);
    expect(r.success).toBe(false);
    if (r.success) return;
    expect(r.error.issues.some((i) => /sobrep/i.test(i.message))).toBe(true);
  });

  it("RECUSA tabela que não começa em 1 — volume baixo ficaria sem preço", () => {
    const r = FaixasSchema.safeParse([faixa(10, null, 90)]);
    expect(r.success).toBe(false);
    if (r.success) return;
    expect(r.error.issues[0]!.message).toMatch(/começar em 1/i);
  });

  /**
   * O mês em que a clínica crescer é exatamente o mês em que ninguém quer
   * descobrir que a última faixa era fechada.
   */
  it("RECUSA última faixa fechada", () => {
    const r = FaixasSchema.safeParse([faixa(1, 100, 150), faixa(101, 500, 120)]);
    expect(r.success).toBe(false);
    if (r.success) return;
    expect(r.error.issues[0]!.message).toMatch(/última faixa precisa ser aberta/i);
  });

  it("RECUSA faixa aberta no meio", () => {
    const r = FaixasSchema.safeParse([faixa(1, null, 150), faixa(101, null, 120)]);
    expect(r.success).toBe(false);
  });

  it("RECUSA faixa que termina antes de começar", () => {
    const r = FaixasSchema.safeParse([faixa(1, null, 150), faixa(2, 1, 90)]);
    expect(r.success).toBe(false);
  });

  it("RECUSA preço zero ou negativo", () => {
    expect(FaixasSchema.safeParse([faixa(1, null, 0)]).success).toBe(false);
    expect(FaixasSchema.safeParse([faixa(1, null, -50)]).success).toBe(false);
  });

  it("RECUSA tabela vazia — regra sem preço nenhum não é regra", () => {
    expect(FaixasSchema.safeParse([]).success).toBe(false);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * O PREÇO DE UM VOLUME
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("o preço de um volume", () => {
  const tabela = [faixa(1, 100, 150), faixa(101, 500, 120), faixa(501, null, 90)];

  it("acha a faixa certa nas bordas, que é onde erro de `<` e `<=` mora", () => {
    expect(precoUnitario(tabela, 1)).toBe(150);
    expect(precoUnitario(tabela, 100)).toBe(150);
    expect(precoUnitario(tabela, 101)).toBe(120);
    expect(precoUnitario(tabela, 500)).toBe(120);
    expect(precoUnitario(tabela, 501)).toBe(90);
    expect(precoUnitario(tabela, 999_999)).toBe(90);
  });

  it("volume zero não tem preço — e `null` não é R$ 0,00", () => {
    expect(precoUnitario(tabela, 0)).toBeNull();
    expect(custoEstimado(tabela, 0)).toBeNull();
  });

  /**
   * ⚠️ FAIXA NÃO É PROGRESSIVA, como imposto de renda: 300 documentos custam
   * 300 × R$ 1,20, e não "os 100 primeiros a R$ 1,50 e o resto a R$ 1,20". É
   * como o PSC cobra. Se um dia o contrato mudar, isto muda junto — e é
   * decisão nova, não ajuste.
   */
  it("cobra o preço da faixa por TODAS as unidades, não por degrau", () => {
    expect(custoEstimado(tabela, 300)).toBe(300 * 120);
    // A prova pela negativa: o progressivo daria outro número.
    const progressivo = 100 * 150 + 200 * 120;
    expect(custoEstimado(tabela, 300)).not.toBe(progressivo);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * O CUSTO MEDIDO — os três desfechos que não são zero
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("o custo medido por unidade", () => {
  it("divide o que se gastou pelo que se consumiu", () => {
    // R$ 1.200,00 de recarga, 1.500 consultas → 80 centavos por consulta.
    expect(custoMedidoPorUnidade(120_000, 1_500)).toBe(80);
  });

  /**
   * ⚠️ O ERRO MAIS ATRAENTE DA TELA. Um mês sem recarga não custou zero por
   * consulta — ele não teve COMPRA, e o crédito queimado foi comprado antes.
   * "R$ 0,00 por consulta" é plausível o suficiente para passar meses
   * despercebido num painel que decide repasse.
   */
  it("mês sem recarga é `null`, nunca R$ 0,00", () => {
    expect(custoMedidoPorUnidade(0, 1_500)).toBeNull();
  });

  it("mês sem consumo é `null` — dividir por zero não dá zero", () => {
    expect(custoMedidoPorUnidade(120_000, 0)).toBeNull();
  });

  it("arredonda para o centavo: meio centavo por consulta não é dinheiro", () => {
    expect(custoMedidoPorUnidade(100, 3)).toBe(33);
  });
});

describe("a distância entre o que se achava e o que se gastou", () => {
  it("diz quantos por cento o real ficou acima do estimado", () => {
    expect(desvioDaEstimativa(80, 100)).toBeCloseTo(25);
  });

  it("e abaixo, com sinal negativo", () => {
    expect(desvioDaEstimativa(100, 80)).toBeCloseTo(-20);
  });

  /**
   * Comparação com metade dos dados é pior que comparação nenhuma, porque
   * PARECE informação. Sem um dos dois lados, não há desvio.
   */
  it("sem um dos dois lados, não existe desvio", () => {
    expect(desvioDaEstimativa(null, 100)).toBeNull();
    expect(desvioDaEstimativa(80, null)).toBeNull();
    expect(desvioDaEstimativa(0, 100)).toBeNull();
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * SALVAR
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("salvar uma regra", () => {
  const valido = {
    key: "IA_POR_CONSULTA" as const,
    validFrom: "2026-08",
    faixas: [faixa(1, null, 85)],
  };

  it("aceita o caso comum", () => {
    expect(SalvarCustoSchema.safeParse(valido).success).toBe(true);
  });

  it("recusa período malformado, e o ano remapeado junto", () => {
    expect(SalvarCustoSchema.safeParse({ ...valido, validFrom: "2026-13" }).success).toBe(false);
    // A mesma armadilha do `Date.UTC` que o B174 fechou no Financeiro.
    expect(SalvarCustoSchema.safeParse({ ...valido, validFrom: "0050-03" }).success).toBe(false);
  });

  it("recusa chave que não existe — o vocabulário é fechado", () => {
    expect(SalvarCustoSchema.safeParse({ ...valido, key: "INVENTADO" }).success).toBe(false);
  });

  it("a nota é opcional, mas cabe um motivo", () => {
    const r = SalvarCustoSchema.safeParse({ ...valido, note: "Anthropic subiu o preço do Sonnet" });
    expect(r.success).toBe(true);
  });
});

describe("a chave de preço único (B226)", () => {
  const base = { key: "IA_POR_CONSULTA" as const, validFrom: "2026-08" };

  /**
   * ☠️ `salvarCustoAction` é Server Action — logo endpoint — e recebe `unknown`.
   * `COBRA_POR_FAIXA` governava só a TELA (se oferece o botão "acrescentar
   * faixa"); o schema aceitava até 12 faixas para qualquer chave. Duas faixas na
   * IA fazem `custoDeConsultaNoPeriodo` (faixa do volume 1) e a aba de custos
   * (faixa do volume do mês) devolverem números diferentes — as três telas
   * voltam a discordar, que é o defeito que o sprint existe para fechar.
   */
  it("recusa a segunda faixa numa chave que não cobra por faixa", () => {
    const r = SalvarCustoSchema.safeParse({
      ...base,
      faixas: [
        { minQty: 1, maxQty: 100, unitCents: 85 },
        { minQty: 101, maxQty: null, unitCents: 70 },
      ],
    });

    expect(r.success).toBe(false);
    if (r.success) return;
    expect(r.error.issues[0]!.message).toMatch(/preço único/i);
  });

  it("e aceita a faixa única — que é a forma normal dela", () => {
    const r = SalvarCustoSchema.safeParse({
      ...base,
      faixas: [{ minQty: 1, maxQty: null, unitCents: 85 }],
    });

    expect(r.success).toBe(true);
  });

  /** ⚠️ E a chave que COBRA por faixa continua livre — o teto é por chave. */
  it("a assinatura digital continua aceitando várias", () => {
    const r = SalvarCustoSchema.safeParse({
      key: "ASSINATURA_DIGITAL",
      validFrom: "2026-08",
      faixas: [
        { minQty: 1, maxQty: 100, unitCents: 250 },
        { minQty: 101, maxQty: null, unitCents: 190 },
      ],
    });

    expect(r.success).toBe(true);
  });
});
