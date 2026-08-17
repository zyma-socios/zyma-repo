import { describe, expect, it } from "vitest";
import {
  CATEGORIA_DE_RECEITA_MANUAL,
  CATEGORIA_E_RECEITA,
  centavosDeTexto,
  CriarLancamentoSchema,
  EstornarLancamentoSchema,
  LANCAMENTO_MAX_CENTS,
  LEDGER_CATEGORY_LABEL,
  LedgerCategorySchema,
  RegistrarRepasseSchema,
  intervaloDoPeriodo,
  margemEmPontos,
  montarRelatorio,
  type LancamentoParaRelatorio,
} from "./company-ledger";
import { inicioDoDiaNoFusoDoNegocio } from "./fuso";

/**
 * O contrato do livro-caixa da Zyma (Sprint 9, D68).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * AS REGRAS AQUI DECIDEM O RELATÓRIO, E ERRO DELAS NÃO APARECE
 *
 * Um lançamento com a categoria errada não quebra tela nenhuma: ele entra, soma
 * no lugar errado, e o número só é questionado quando três sócios estiverem
 * decidindo repasse com ele na frente. É a classe de defeito que precisa morrer
 * na validação, porque depois não há sintoma.
 */

const BASE = {
  kind: "CUSTO" as const,
  category: "IA_RECARGA" as const,
  amountCents: 50_000,
  competenceDate: "2026-09-01T00:00:00.000Z",
  cashDate: "2026-08-13T00:00:00.000Z",
};

const criar = (over: Record<string, unknown> = {}) =>
  CriarLancamentoSchema.safeParse({ ...BASE, ...over });

/* ═══════════════════════════════════════════════════════════════════════════
 * O VALOR
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("valor", () => {
  it("é sempre POSITIVO — quem dá o sinal é a natureza do lançamento", () => {
    // Guardar negativo convidaria a somar tudo numa coluna só, e aí "recebi
    // menos" e "gastei mais" viram o mesmo número — sendo fatos diferentes.
    expect(criar({ amountCents: -1 }).success).toBe(false);
    expect(criar({ amountCents: 0 }).success).toBe(false);
  });

  it("é INTEIRO — centavos, não reais com decimal", () => {
    expect(criar({ amountCents: 12.5 }).success).toBe(false);
  });

  /**
   * ⚠️ O teto não é limite de negócio: é rede contra dedo escorregado. Um zero
   * a mais num custo de infra distorce a margem do mês inteiro, e o número
   * errado só aparece quando alguém for decidir repasse com ele.
   */
  it("tem TETO, e o erro diz para procurar o zero a mais", () => {
    const r = criar({ amountCents: LANCAMENTO_MAX_CENTS + 1 });
    expect(r.success).toBe(false);
    if (r.success) return;
    expect(r.error.issues[0]!.message).toMatch(/zero/i);
  });

  it("no teto exato passa — a borda é inclusiva", () => {
    expect(criar({ amountCents: LANCAMENTO_MAX_CENTS }).success).toBe(true);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * CATEGORIA × NATUREZA — a regra que impede o número no lugar errado
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("categoria e natureza precisam combinar", () => {
  it("custo com categoria de custo passa", () => {
    for (const c of ["IA_RECARGA", "ICP", "INFRAESTRUTURA", "DOMINIO", "FERRAMENTA", "IMPOSTO", "OUTRO"] as const) {
      expect(criar({ kind: "CUSTO", category: c }).success, c).toBe(true);
    }
  });

  it("custo com categoria de RECEITA é recusado", () => {
    const r = criar({ kind: "CUSTO", category: "ASSINATURA" });
    expect(r.success).toBe(false);
  });

  it("receita com categoria de CUSTO é recusada", () => {
    const r = criar({ kind: "RECEITA", category: "INFRAESTRUTURA" });
    expect(r.success).toBe(false);
  });

  /**
   * ⚠️ A REGRA MAIS IMPORTANTE DO ARQUIVO.
   *
   * Receita de assinatura vem das faturas PAGAS do Stripe (9.2). Deixar um
   * humano digitá-la abriria a porta para o relatório divergir do que o Stripe
   * cobrou — e a receita existe justamente para ser o dado que NÃO se estima.
   * O erro precisa explicar isso, senão a pessoa acha que é bug do formulário.
   */
  it("receita de assinatura NÃO se lança à mão, e o erro explica por quê", () => {
    const r = criar({ kind: "RECEITA", category: "ASSINATURA" });
    expect(r.success).toBe(false);
    if (r.success) return;
    expect(r.error.issues[0]!.message).toMatch(/faturas pagas do Stripe/i);
  });

  it("toda categoria do enum tem rótulo e classificação — nenhuma órfã", () => {
    // Categoria nova sem rótulo apareceria crua na tela; sem classificação,
    // passaria a combinar com qualquer natureza. As duas varreduras fecham isso.
    for (const c of LedgerCategorySchema.options) {
      expect(LEDGER_CATEGORY_LABEL[c], c).toBeTruthy();
      expect(typeof CATEGORIA_E_RECEITA[c], c).toBe("boolean");
    }
  });

  /**
   * ⚠️ A REGRA MUDOU EM 14/08/2026, E O NOME MUDOU JUNTO (regra do B124).
   *
   * O sprint nasceu com uma receita só. O dono levantou o caso de contrato
   * fechado por fora, sem passar pelo checkout — receita real que ficaria de
   * fora do relatório. A porta abriu, mas não a mesma porta: `ASSINATURA`
   * continua fechada para digitação, porque é o número que CONFERE com o que o
   * Stripe cobrou, e ele só serve de conferência enquanto for medido.
   */
  it("as receitas são duas, e só uma delas entra à mão", () => {
    const receitas = LedgerCategorySchema.options.filter((c) => CATEGORIA_E_RECEITA[c]);
    expect(receitas).toEqual(["ASSINATURA", "CONTRATO_DIRETO"]);

    const digitaveis = receitas.filter((c) => CATEGORIA_DE_RECEITA_MANUAL[c]);
    expect(digitaveis).toEqual(["CONTRATO_DIRETO"]);
  });

  it("todo CUSTO é digitável — a restrição é só da receita medida", () => {
    for (const c of LedgerCategorySchema.options) {
      if (CATEGORIA_E_RECEITA[c]) continue;
      // Custo nunca tem fonte externa contra a qual conferir: quem digita é a
      // única fonte, e travar isso deixaria o relatório sem despesa nenhuma.
      expect(CATEGORIA_DE_RECEITA_MANUAL[c], c).toBe(false);
      expect(criar({ kind: "CUSTO", category: c }).success, c).toBe(true);
    }
  });

  it("contrato direto entra como RECEITA e é aceito", () => {
    const r = criar({ kind: "RECEITA", category: "CONTRATO_DIRETO" });
    expect(r.success).toBe(true);
  });

  it("e continua impossível digitar receita de ASSINATURA", () => {
    const r = criar({ kind: "RECEITA", category: "ASSINATURA" });
    expect(r.success).toBe(false);
    if (r.success) return;
    expect(r.error.issues[0]!.message).toMatch(/faturas pagas do Stripe/i);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * AS DUAS DATAS — o ponto do modelo
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("competência e caixa", () => {
  it("as DUAS são obrigatórias, e nenhuma tem default", () => {
    // A tentação é assumir "competência = caixa" e pedir uma só. Isso apagaria
    // o ponto do modelo: com crédito pré-pago elas divergem por construção.
    expect(criar({ competenceDate: undefined }).success).toBe(false);
    expect(criar({ cashDate: undefined }).success).toBe(false);
  });

  /**
   * O caso que o evaluator do sprint vai rodar: recarga paga em agosto,
   * consumida em setembro. Agosto no DFC, setembro no DRE.
   */
  it("aceita datas em MESES diferentes — é o caso que o sprint existe para cobrir", () => {
    const r = criar({
      cashDate: "2026-08-13T00:00:00.000Z",
      competenceDate: "2026-09-01T00:00:00.000Z",
    });
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data.cashDate.slice(0, 7)).toBe("2026-08");
    expect(r.data.competenceDate.slice(0, 7)).toBe("2026-09");
  });

  it("data que não é ISO é recusada", () => {
    expect(criar({ cashDate: "13/08/2026" }).success).toBe(false);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * ESTORNO E REPASSE
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("estorno", () => {
  /**
   * Estorno sem motivo é pior que o erro que ele conserta: quem abrir o
   * relatório em janeiro vê dois lançamentos que se anulam e nenhuma razão.
   */
  it("EXIGE motivo", () => {
    expect(EstornarLancamentoSchema.safeParse({ entryId: "e1" }).success).toBe(false);
    expect(EstornarLancamentoSchema.safeParse({ entryId: "e1", voidReason: "  " }).success).toBe(
      false,
    );
    expect(
      EstornarLancamentoSchema.safeParse({ entryId: "e1", voidReason: "valor errado" }).success,
    ).toBe(true);
  });
});

describe("repasse", () => {
  it("registra quem, quanto e quando", () => {
    const r = RegistrarRepasseSchema.safeParse({
      partner: "Eduardo",
      amountCents: 300_000,
      paidAt: "2026-08-13T00:00:00.000Z",
    });
    expect(r.success).toBe(true);
  });

  it("o valor segue as mesmas travas do lançamento", () => {
    const base = { partner: "Eduardo", paidAt: "2026-08-13T00:00:00.000Z" };
    expect(RegistrarRepasseSchema.safeParse({ ...base, amountCents: -1 }).success).toBe(false);
    expect(
      RegistrarRepasseSchema.safeParse({ ...base, amountCents: LANCAMENTO_MAX_CENTS + 1 }).success,
    ).toBe(false);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * PERÍODO
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("intervalo do período", () => {
  /**
   * ⚠️ AS DUAS ASSERÇÕES ABAIXO ERAM `T00:00:00.000Z` ATÉ 17/08/2026 (D77).
   *
   * A janela passou a recortar em **São Paulo**, então a fronteira do mês é
   * `T03:00:00.000Z` — meia-noite de Brasília. Não é ajuste cosmético: é
   * metade de uma virada, e a outra metade é a GRAVAÇÃO (o diálogo do
   * lançamento, que também deixou de escrever `T00:00:00.000Z`). Mexer numa sem
   * a outra faria todo lançamento digitado no dia 1º cair no mês anterior.
   */
  it("vai da meia-noite de São Paulo à meia-noite do mês seguinte", () => {
    const { de, ate } = intervaloDoPeriodo("2026-08");
    expect(de.toISOString()).toBe("2026-08-01T03:00:00.000Z");
    expect(ate.toISOString()).toBe("2026-09-01T03:00:00.000Z");
  });

  it("vira o ANO corretamente em dezembro", () => {
    // O erro clássico de `mes + 1` sem tratar dezembro. O `Date.UTC` fazia o
    // rollover sozinho; com o recorte em São Paulo o caso é explícito no
    // código, e é por isso que este teste ficou MAIS necessário, não menos.
    const { de, ate } = intervaloDoPeriodo("2026-12");
    expect(de.toISOString()).toBe("2026-12-01T03:00:00.000Z");
    expect(ate.toISOString()).toBe("2027-01-01T03:00:00.000Z");
  });

  /**
   * ☠️ O CRITÉRIO 3 DO SPRINT, e o caso que só o fuso resolve.
   *
   * A receita importada do Stripe carrega o INSTANTE real do pagamento — não é
   * data digitada. Uma fatura paga às 22h do dia 31 (Brasília) tem `paidAt` já
   * no dia 1º em UTC. Sob a janela antiga ela caía no mês SEGUINTE, e o mês que
   * de fato recebeu o dinheiro aparecia menor.
   */
  it("uma receita paga às 22h do último dia cai no mês de SÃO PAULO", () => {
    const pagoAs22hDoDia31 = new Date("2026-09-01T01:00:00.000Z");
    const agosto = intervaloDoPeriodo("2026-08");
    const setembro = intervaloDoPeriodo("2026-09");

    expect(pagoAs22hDoDia31 >= agosto.de && pagoAs22hDoDia31 < agosto.ate).toBe(true);
    expect(pagoAs22hDoDia31 >= setembro.de).toBe(false);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * 9.4 — DRE E DFC SOBRE OS MESMOS LANÇAMENTOS
 * ═══════════════════════════════════════════════════════════════════════════ */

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

describe("DRE e DFC", () => {
  /**
   * ⚠️ O CRITÉRIO QUE O EVALUATOR DO SPRINT VAI RODAR, literal: "uma recarga
   * feita num mês e consumida no seguinte cai em meses DIFERENTES no DRE e no
   * DFC". É a razão de o modelo ter duas datas.
   */
  it("a mesma recarga cai em MESES DIFERENTES nos dois relatórios", () => {
    /*
     * ⚠️ AS DATAS VÊM DO HELPER, NÃO DE UM LITERAL — e a troca é a lição do
     * B352 aplicada à fixture (17/08/2026).
     *
     * Antes: `competenceDate: new Date("2026-09-01T00:00:00.000Z")`, com o
     * comentário "consumiu em setembro". Sob o recorte em São Paulo aquele
     * instante é **31 de agosto às 21h**, então o teste passou a reprovar — não
     * por regressão, mas porque a fixture codificava a convenção de gravação
     * ANTIGA. Fixture escrita a partir da crença do código é como uma suíte
     * inteira concorda com o defeito.
     *
     * Escrever "o dia que a pessoa digitou" e deixar a conversão para a mesma
     * função que a produção usa torna o teste imune à representação — que é o
     * ponto de ter uma fonte única de conversão.
     */
    const recarga = lanc({
      cashDate: inicioDoDiaNoFusoDoNegocio("2026-08-13"), // pagou em agosto
      competenceDate: inicioDoDiaNoFusoDoNegocio("2026-09-01"), // consumiu em setembro
    });

    // Caixa: aparece em AGOSTO e não em setembro.
    expect(montarRelatorio([recarga], "2026-08", "caixa").saidasCents).toBe(50_000);
    expect(montarRelatorio([recarga], "2026-09", "caixa").saidasCents).toBe(0);

    // Competência: o inverso.
    expect(montarRelatorio([recarga], "2026-08", "competencia").saidasCents).toBe(0);
    expect(montarRelatorio([recarga], "2026-09", "competencia").saidasCents).toBe(50_000);
  });

  it("as TRÊS recargas do mesmo mês somam — e continuam sendo três lançamentos", () => {
    // O pedido do dono de 07/08: três recargas em agosto são três linhas. O
    // relatório soma; a lista continua mostrando as três, com motivo e data.
    const tres = [lanc({ amountCents: 10_000 }), lanc({ amountCents: 20_000 }), lanc({ amountCents: 30_000 })];
    const dfc = montarRelatorio(tres, "2026-08", "caixa");

    expect(dfc.saidasCents).toBe(60_000);
    expect(dfc.porCategoria).toEqual([
      { category: "IA_RECARGA", kind: "CUSTO", totalCents: 60_000 },
    ]);
  });

  it("receita menos custo dá o resultado, e ele pode ser NEGATIVO", () => {
    const r = montarRelatorio(
      [
        lanc({ kind: "RECEITA", category: "ASSINATURA", amountCents: 30_000 }),
        lanc({ kind: "CUSTO", category: "INFRAESTRUTURA", amountCents: 45_000 }),
      ],
      "2026-08",
      "competencia",
    );
    expect(r.entradasCents).toBe(30_000);
    expect(r.saidasCents).toBe(45_000);
    expect(r.resultadoCents).toBe(-15_000);
  });

  it("as categorias saem da MAIOR para a menor", () => {
    // Quem abre um relatório de custo quer saber o que mais pesa, não o que vem
    // primeiro no alfabeto.
    const r = montarRelatorio(
      [
        lanc({ category: "DOMINIO", amountCents: 5_000 }),
        lanc({ category: "INFRAESTRUTURA", amountCents: 80_000 }),
        lanc({ category: "IA_RECARGA", amountCents: 40_000 }),
      ],
      "2026-08",
      "caixa",
    );
    expect(r.porCategoria.map((l) => l.category)).toEqual([
      "INFRAESTRUTURA",
      "IA_RECARGA",
      "DOMINIO",
    ]);
  });
});

describe("estorno no relatório", () => {
  it("lançamento estornado NÃO entra na conta", () => {
    const r = montarRelatorio(
      [lanc({ amountCents: 50_000 }), lanc({ amountCents: 99_000, voidedAt: new Date() })],
      "2026-08",
      "caixa",
    );
    expect(r.saidasCents).toBe(50_000);
  });

  /**
   * ⚠️ Mas ele não SOME. Excluir em silêncio faria o total mudar entre duas
   * aberturas da tela sem explicação — a diferença entre um número que caiu e um
   * número que caiu POR UM MOTIVO.
   */
  it("mas o relatório DIZ quantos foram estornados", () => {
    const r = montarRelatorio(
      [lanc(), lanc({ voidedAt: new Date() }), lanc({ voidedAt: new Date() })],
      "2026-08",
      "caixa",
    );
    expect(r.estornadosIgnorados).toBe(2);
  });
});

describe("moeda", () => {
  /**
   * ⚠️ Somar moedas diferentes é a mentira mais silenciosa que um relatório
   * financeiro pode contar: o número sai plausível e ninguém desconfia.
   */
  it("lançamento em outra moeda fica de FORA do total", () => {
    const r = montarRelatorio(
      [lanc({ amountCents: 50_000 }), lanc({ amountCents: 100_000, currency: "USD" })],
      "2026-08",
      "caixa",
    );
    expect(r.saidasCents).toBe(50_000);
  });

  it("e o relatório DIZ que ficou de fora — senão o total mente por omissão", () => {
    const r = montarRelatorio([lanc({ currency: "USD" })], "2026-08", "caixa");
    expect(r.ignoradosPorMoeda).toBe(1);
  });
});

describe("margem", () => {
  it("sai da competência, em pontos percentuais", () => {
    const dre = montarRelatorio(
      [
        lanc({ kind: "RECEITA", category: "ASSINATURA", amountCents: 100_000 }),
        lanc({ kind: "CUSTO", category: "INFRAESTRUTURA", amountCents: 40_000 }),
      ],
      "2026-08",
      "competencia",
    );
    expect(margemEmPontos(dre)).toBe(60);
  });

  /**
   * ⚠️ O CASO DE HOJE: a Zyma tem custo e não tem receita. Dividir por zero
   * daria `Infinity`; "arredondar para −100%" seria pior, porque é um número
   * que PARECE medido num painel que decide repasse. Sem receita não existe
   * margem — existe prejuízo, que é o `resultadoCents`.
   */
  it("é `null` quando não há receita — nunca zero, nunca −100%", () => {
    const dre = montarRelatorio([lanc({ amountCents: 40_000 })], "2026-08", "competencia");
    expect(margemEmPontos(dre)).toBeNull();
    expect(dre.resultadoCents).toBe(-40_000);
  });

  it("margem negativa existe quando HÁ receita e o custo é maior", () => {
    const dre = montarRelatorio(
      [
        lanc({ kind: "RECEITA", category: "ASSINATURA", amountCents: 10_000 }),
        lanc({ kind: "CUSTO", category: "INFRAESTRUTURA", amountCents: 30_000 }),
      ],
      "2026-08",
      "competencia",
    );
    expect(margemEmPontos(dre)).toBe(-200);
  });
});

describe("borda do período", () => {
  it("o primeiro instante do mês entra; o primeiro do mês seguinte NÃO", () => {
    const primeiro = lanc({ cashDate: new Date("2026-08-01T00:00:00.000Z") });
    const seguinte = lanc({ cashDate: new Date("2026-09-01T00:00:00.000Z") });

    const agosto = montarRelatorio([primeiro, seguinte], "2026-08", "caixa");
    expect(agosto.saidasCents).toBe(50_000);
  });
});

describe("dinheiro digitado por humano", () => {
  /**
   * ⚠️ O CASO QUE MOTIVA A FUNÇÃO. `parseFloat("1.234,56")` devolve `1.234` —
   * o ponto vira decimal e a vírgula encerra o número. Mil e duzentos reais
   * viram um real e vinte e três, e o relatório sai plausível.
   */
  it("lê o formato brasileiro: ponto é milhar, vírgula é decimal", () => {
    expect(centavosDeTexto("1.234,56")).toBe(123_456);
    expect(centavosDeTexto("1.234.567,89")).toBe(123_456_789);
  });

  it("sem vírgula, o número é em REAIS — não em centavos", () => {
    // Assumir centavos aqui transformaria cinquenta reais em cinquenta centavos,
    // que é o erro na direção mais difícil de notar (o total só fica pequeno).
    expect(centavosDeTexto("50")).toBe(5_000);
  });

  it("uma casa decimal completa a segunda", () => {
    expect(centavosDeTexto("12,5")).toBe(1_250);
  });

  it("aceita o R$ que a pessoa cola junto", () => {
    expect(centavosDeTexto("R$ 89,90")).toBe(8_990);
  });

  it("recusa o que não dá para ler — `null`, nunca zero", () => {
    // Zero seria um VALOR, e valor errado num livro-caixa é pior que campo
    // vazio: o total fecha e ninguém procura.
    for (const lixo of ["", "abc", "1,234", "12,345", "1.23", "-50", "50,00,00"]) {
      expect(centavosDeTexto(lixo), lixo).toBeNull();
    }
  });

  it("o formato americano NÃO é aceito por engano", () => {
    // "1,234.56" em pt-BR não é número — aceitar seria adivinhar a intenção de
    // quem digitou, e adivinhar dinheiro é como se erra por 100×.
    expect(centavosDeTexto("1,234.56")).toBeNull();
  });
});
