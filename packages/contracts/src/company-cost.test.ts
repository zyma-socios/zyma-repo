import { describe, expect, it } from "vitest";
import {
  FaixasSchema,
  SalvarCustoSchema,
  custoEstimado,
  custoMedidoPorUnidade,
  desvioDaEstimativa,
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
 * A REGRA VIGENTE — o passado não se reescreve
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("qual regra vale em qual mês", () => {
  const regras = [
    { validFrom: "2026-01", unitCents: 80 },
    { validFrom: "2026-08", unitCents: 85 },
    { validFrom: "2026-11", unitCents: 120 },
  ];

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
    expect(regraVigenteEm(regras, "2026-08")?.unitCents).toBe(85);
    expect(regraVigenteEm(regras, "2026-09")?.unitCents).toBe(85);
    expect(regraVigenteEm(regras, "2026-11")?.unitCents).toBe(120);
    expect(regraVigenteEm(regras, "2027-03")?.unitCents).toBe(120);
  });

  it("mês ANTERIOR à primeira regra não tem custo — e isso é `null`, não zero", () => {
    // Zero diria que a consulta era de graça em 2025. `null` diz que ninguém
    // registrou quanto custava, que é a verdade.
    expect(regraVigenteEm(regras, "2025-12")).toBeNull();
  });

  it("a regra vale a partir do PRÓPRIO mês, não do seguinte", () => {
    expect(regraVigenteEm(regras, "2026-01")?.unitCents).toBe(80);
  });

  it("a ordem de entrada não importa — quem decide é a data", () => {
    const embaralhadas = [regras[2]!, regras[0]!, regras[1]!];
    expect(regraVigenteEm(embaralhadas, "2026-09")?.unitCents).toBe(85);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * AS FAIXAS — buraco e sobreposição são erros silenciosos
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("a tabela de faixas", () => {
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
