import { describe, expect, it } from "vitest";
import {
  DiaSchema,
  LIMIARES_DO_TETO,
  NovoPrecoDeIaSchema,
  estadoDoCusto,
  estadoDoTeto,
  fracaoDoTeto,
  limiaresCruzados,
  tetoMensalEmCentavos,
  tokensDaQuebra,
  type QuebraDeConsumo,
} from "./ai-usage";

/**
 * O QUE O PAINEL DE IA DECIDE ANTES DE DESENHAR (sprint 7, features 7.1–7.4).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * AS QUATRO FALHAS QUE ESTE ARQUIVO EXISTE PARA PEGAR — e as quatro são MUDAS
 *
 *   • **"R$ 0,00" no lugar de "indisponível"**: o custo de uma chamada sem preço
 *     cadastrado é gravado como 0 (D110). Somado, é indistinguível de "não
 *     gastou". Uma tela que não separe os dois afirma que a IA foi de graça no
 *     mês em que ninguém cadastrou preço — mentira com cara de número, e nada
 *     acende.
 *   • **teto de zero desligando o produto**: `ASSISTANT_MONTHLY_BUDGET_CENTS=0`
 *     é sempre-cruzado, e derruba o assistente para TODA clínica. O comentário
 *     do `apps/web` dizia impedir isso e não impedia (ver o caso marcado 🔴).
 *   • **percentual em ordem de grandeza errada**: micros contra centavos dá
 *     0,004% onde o certo é 40% — um número plausível, na casa errada.
 *   • **data que rola em silêncio**: `2026-02-31` vira 3 de março, e a vigência
 *     de um preço passa a valer num dia que ninguém escolheu. É a classe da
 *     B381, com lastro de reincidência no `AGENTS.md`.
 */

/** Uma quebra com os campos que o caso precisa; o resto zerado. */
function quebra(campos: Partial<QuebraDeConsumo>): QuebraDeConsumo {
  return {
    chave: "x",
    chamadas: 0,
    chamadasSemPreco: 0,
    custoMicros: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    thinkingTokens: 0,
    ...campos,
  };
}

describe("estadoDoCusto — 'sem consumo' e 'indisponível' são respostas diferentes", () => {
  it("período sem chamada nenhuma é 'sem_consumo' — R$ 0,00 é a verdade @spec:AC-7.1.1", () => {
    expect(estadoDoCusto({ chamadas: 0, chamadasSemPreco: 0 })).toBe("sem_consumo");
  });

  it("houve chamada e NENHUMA tinha preço: 'indisponivel', nunca R$ 0,00 @spec:AC-7.1.2", () => {
    expect(estadoDoCusto({ chamadas: 12, chamadasSemPreco: 12 })).toBe("indisponivel");
  });

  it("parte com preço e parte sem: 'parcial' — o número exibido é PISO @spec:AC-7.1.2", () => {
    expect(estadoDoCusto({ chamadas: 12, chamadasSemPreco: 5 })).toBe("parcial");
  });

  it("toda chamada carimbada: 'ok' @spec:AC-7.1.1", () => {
    expect(estadoDoCusto({ chamadas: 12, chamadasSemPreco: 0 })).toBe("ok");
  });

  /*
   * ☠️ O CASO QUE SEPARA ESTA FUNÇÃO DE UM `if` INGÊNUO.
   *
   * Zero chamadas com zero sem-preço e zero chamadas com "sem preço" contado
   * errado caem no MESMO ramo — e têm de cair, senão a tela diria "indisponível"
   * num mês em que simplesmente não houve consumo. A ordem das guardas é o que
   * garante isso: `chamadas <= 0` decide ANTES de qualquer comparação com
   * `chamadasSemPreco`.
   *
   * Inverter as duas primeiras linhas da função deixa este caso vermelho e
   * nenhum outro — foi por isso que ele foi escrito.
   */
  it("🔴 zero chamadas vence a contagem de sem-preço, qualquer que ela seja @spec:AC-7.1.1", () => {
    expect(estadoDoCusto({ chamadas: 0, chamadasSemPreco: 7 })).toBe("sem_consumo");
  });
});

describe("tokensDaQuebra — o raciocínio NÃO é a quinta parcela", () => {
  /*
   * ⚠️ `thinkingTokens` já está DENTRO de `outputTokens` nos dois provedores
   * (docblock do schema, lastro B388). Somá-lo aqui contaria o pensamento duas
   * vezes — e a mutação que faz exatamente isso matou ZERO testes em
   * `@repo/contracts` quando o defeito foi achado, porque nenhum caso de mesa
   * passava o campo. Este caso passa.
   */
  it("🔴 soma os quatro que se paga e ignora o pensamento @spec:AC-7.1.2", () => {
    const linha = quebra({
      inputTokens: 1_000,
      outputTokens: 500,
      cacheWriteTokens: 30,
      cacheReadTokens: 7,
      thinkingTokens: 400,
    });
    expect(tokensDaQuebra(linha)).toBe(1_537);
  });
});

describe("tetoMensalEmCentavos — um typo numa env não pode parar o produto", () => {
  it("valor válido vira número @spec:AC-7.4.4", () => {
    expect(tetoMensalEmCentavos("50000")).toBe(50_000);
    expect(tetoMensalEmCentavos("  50000  ")).toBe(50_000);
  });

  it("env ausente ou vazia = sem teto @spec:AC-7.4.4", () => {
    expect(tetoMensalEmCentavos(undefined)).toBeNull();
    expect(tetoMensalEmCentavos(null)).toBeNull();
    expect(tetoMensalEmCentavos("")).toBeNull();
    expect(tetoMensalEmCentavos("   ")).toBeNull();
  });

  it("lixo é AUSENTE, não zero — zero desligaria o assistente por um typo @spec:AC-7.4.4", () => {
    expect(tetoMensalEmCentavos("abc")).toBeNull();
    expect(tetoMensalEmCentavos("1e400")).toBeNull();
    expect(tetoMensalEmCentavos("-1")).toBeNull();
  });

  /*
   * ☠️ ESTE CASO REPROVA O CÓDIGO QUE EXISTIA ATÉ 23/08/2026.
   *
   * A versão privada em `apps/web/lib/ai-usage.ts` guardava `n < 0`, então
   * `"0"` atravessava e devolvia 0. E teto ZERO está sempre cruzado
   * (`micros >= 0 * 10_000` é sempre verdade): o assistente ficava desligado
   * para TODA clínica, em silêncio, por um caractere numa env — exatamente o
   * desfecho que o comentário logo acima da guarda dizia estar impedindo.
   *
   * ⚠️ Não havia teste nenhum sobre aquela função. É por isso que o defeito
   * atravessou cinco sprints com a suíte verde.
   */
  it("🔴 zero EXPLÍCITO também é ausência de teto (B417) @spec:AC-7.4.4", () => {
    expect(tetoMensalEmCentavos("0")).toBeNull();
    expect(tetoMensalEmCentavos("0.0")).toBeNull();
  });
});

describe("fracaoDoTeto — micros de um lado, centavos do outro", () => {
  /*
   * 40% escolhido de propósito, e não 50%: com 50% o certo (0,5) e um erro de
   * fator 2 (1,0 ou 0,25) ainda parecem plausíveis lado a lado. E o número foi
   * escolhido para que a conversão ERRADA produza um resultado visivelmente de
   * outra ordem — comparar micros com centavos daria 0,00004, não 0,4.
   */
  it("🔴 converte centavos para micros antes de dividir @spec:AC-7.4.1", () => {
    // Teto de R$ 500,00 = 50.000 centavos = 500.000.000 micros. 40% = 200.000.000.
    expect(fracaoDoTeto(200_000_000, 50_000)).toBeCloseTo(0.4, 10);
  });

  it("sem teto configurado não há fração a calcular @spec:AC-7.4.4", () => {
    expect(fracaoDoTeto(200_000_000, null)).toBeNull();
    expect(fracaoDoTeto(200_000_000, 0)).toBeNull();
  });

  it("não arredonda — quem formata decide as casas @spec:AC-7.4.1", () => {
    // 74,6% e 75,0% precisam continuar diferentes: é a comparação que o alerta faz.
    expect(fracaoDoTeto(373_000_000, 50_000)).toBeCloseTo(0.746, 10);
    expect(fracaoDoTeto(375_000_000, 50_000)).toBeCloseTo(0.75, 10);
  });
});

describe("DiaSchema — a forma E a faixa, e a recusa diz qual falhou", () => {
  it("dia válido passa @spec:AC-7.1.3", () => {
    expect(DiaSchema.safeParse("2026-08-23").success).toBe(true);
    expect(DiaSchema.safeParse("2026-02-28").success).toBe(true);
    // 2028 é bissexto; 2026 não é. O par abaixo é o que prova que a `refine`
    // consulta o CALENDÁRIO e não uma tabela fixa de 31 dias.
    expect(DiaSchema.safeParse("2028-02-29").success).toBe(true);
    expect(DiaSchema.safeParse("2026-02-29").success).toBe(false);
  });

  it("🔴 mês 13 é recusado — `\\d{2}` aceitaria, e o Date rolaria para 2027 @spec:AC-7.1.3", () => {
    expect(DiaSchema.safeParse("2026-13-01").success).toBe(false);
    expect(DiaSchema.safeParse("2026-00-01").success).toBe(false);
  });

  it("🔴 dia que não existe no mês é recusado, não rolado @spec:AC-7.1.3", () => {
    // `new Date(Date.UTC(2026, 1, 31))` é 3 de março — silenciosamente.
    expect(DiaSchema.safeParse("2026-02-31").success).toBe(false);
    expect(DiaSchema.safeParse("2026-04-31").success).toBe(false);
    expect(DiaSchema.safeParse("2026-01-32").success).toBe(false);
  });

  it("ano de dois dígitos é recusado — `Date.UTC` remapeia para 1900+ano @spec:AC-7.1.3", () => {
    expect(DiaSchema.safeParse("0050-03-01").success).toBe(false);
    expect(DiaSchema.safeParse("1999-12-31").success).toBe(false);
  });

  /**
   * ⚠️ O PISO É INCLUSIVO, E ESTE CASO NASCEU DO SENSOR MECÂNICO.
   *
   * Trocar `>= 2000` por `> 2000` recusaria o ano 2000 inteiro e a suíte ficava
   * VERDE — o caso vizinho usa ano 50, que cai fora dos dois jeitos. É o
   * off-by-one de sempre, na borda exata onde ninguém escreve fixture.
   *
   * A régua do piso é "ano que a LINGUAGEM não reescreve" (`Date.UTC` remapeia
   * dois dígitos para 1900+ano), não "ano em que a empresa existe" — mesma
   * escolha do `PeriodoSchema`, e é por isso que 2000 vale.
   */
  it("🔴 o ano 2000 PASSA — o piso é inclusivo @spec:AC-7.1.3", () => {
    expect(DiaSchema.safeParse("2000-01-01").success).toBe(true);
  });

  it("a mensagem separa FORMA de FAIXA, senão o próximo conserta a metade errada @spec:AC-7.1.3", () => {
    const forma = DiaSchema.safeParse("23/08/2026");
    expect(forma.success).toBe(false);
    expect(forma.error?.issues[0]?.message).toContain("AAAA-MM-DD");

    const faixa = DiaSchema.safeParse("2026-02-31");
    expect(faixa.success).toBe(false);
    expect(faixa.error?.issues[0]?.message).toContain("não existe nesse mês");
  });
});

describe("NovoPrecoDeIaSchema — o único verbo desta tabela é acrescentar", () => {
  const base = {
    provider: "anthropic",
    model: "claude-sonnet-4-5-20250929",
    inputMicrosPerMTok: 15_000_000,
    outputMicrosPerMTok: 75_000_000,
    effectiveFrom: "2026-08-01",
    cotacao: null,
  };

  it("preço em real, sem cotação, é válido @spec:AC-7.1.3", () => {
    const r = NovoPrecoDeIaSchema.safeParse(base);
    expect(r.success).toBe(true);
    // Cache sem valor informado é 0 — provedor sem cache não cobra por ele, e
    // 0 é a resposta certa, não "desconhecido".
    expect(r.data?.cacheWriteMicrosPerMTok).toBe(0);
    expect(r.data?.cacheReadMicrosPerMTok).toBe(0);
  });

  it("a cotação carrega valor, DIA e ORIGEM — as três, ou nenhuma @spec:AC-7.1.6", () => {
    const comCotacao = NovoPrecoDeIaSchema.safeParse({
      ...base,
      cotacao: { valor: 5.1625, dia: "2026-08-21", origem: "ptax" },
    });
    expect(comCotacao.success).toBe(true);

    // Sem a origem, uma cotação buscada e uma digitada são a mesma linha — e a
    // diferença entre as duas é justamente a auditabilidade do número (B244).
    const semOrigem = NovoPrecoDeIaSchema.safeParse({
      ...base,
      cotacao: { valor: 5.1625, dia: "2026-08-21" },
    });
    expect(semOrigem.success).toBe(false);
  });

  /*
   * ☠️ O DIA É STRING NO CONTRATO, E ISTO É TRAVA — não detalhe de serialização.
   *
   * Um `Date` aqui significa que ALGUÉM o construiu, e o único lugar que teria
   * feito isso é o navegador: `new Date(dia + "T00:00:00Z")` carimba meia-noite
   * UTC, que em São Paulo é 21h do dia ANTERIOR — a linha de preço passaria a
   * afirmar uma cotação de ontem (B355/B9). A conversão mora no servidor, com
   * `inicioDoDiaNoFusoDoNegocio` (D77), num lugar só.
   *
   * ⚠️ O `check-fuso.mjs` da raiz pega o PADRÃO no código; este caso pega a
   * FORMA no contrato. Os dois são necessários: a trava por varredura cobre
   * grafia, não semântica, e ela mesma declara esse furo.
   */
  it("🔴 um Date no lugar do dia é RECUSADO — a conversão é do servidor @spec:AC-7.1.4", () => {
    const comDate = NovoPrecoDeIaSchema.safeParse({
      ...base,
      cotacao: { valor: 5.1625, dia: new Date("2026-08-21T00:00:00.000Z"), origem: "ptax" },
    });
    expect(comDate.success).toBe(false);
  });

  it("origem fora do vocabulário é recusada @spec:AC-7.1.6", () => {
    const r = NovoPrecoDeIaSchema.safeParse({
      ...base,
      cotacao: { valor: 5.1625, dia: "2026-08-21", origem: "chute" },
    });
    expect(r.success).toBe(false);
  });

  it("🔴 cotação zero ou negativa é recusada — converteria todo preço em R$ 0,00 @spec:AC-7.1.4", () => {
    for (const valor of [0, -1]) {
      const r = NovoPrecoDeIaSchema.safeParse({
        ...base,
        cotacao: { valor, dia: "2026-08-21", origem: "ptax" },
      });
      expect(r.success).toBe(false);
    }
  });

  it("vigência com dia inexistente é recusada @spec:AC-7.1.3", () => {
    expect(NovoPrecoDeIaSchema.safeParse({ ...base, effectiveFrom: "2026-02-31" }).success).toBe(
      false,
    );
  });

  it("modelo vazio é recusado — o id precisa casar com o que o adapter envia @spec:AC-7.1.2", () => {
    expect(NovoPrecoDeIaSchema.safeParse({ ...base, model: "   " }).success).toBe(false);
  });
});

describe("limiaresCruzados — o pulo, e a ausência de teto", () => {
  /** Teto de R$ 500,00: 50.000 centavos = 500.000.000 micros. */
  const TETO = 50_000;
  const MICROS = TETO * 10_000;

  it("abaixo de 75% não cruza nada @spec:AC-7.4.1", () => {
    expect(limiaresCruzados(Math.round(MICROS * 0.6), TETO)).toEqual([]);
    expect(limiaresCruzados(Math.round(MICROS * 0.7499), TETO)).toEqual([]);
  });

  it("exatamente 75% já cruza — é `>=`, não `>` @spec:AC-7.4.1", () => {
    expect(limiaresCruzados(MICROS * 0.75, TETO)).toEqual([75]);
  });

  /*
   * ☠️ O CASO QUE SEPARA `filter` DE "o maior limiar ultrapassado".
   *
   * Um gasto que salta de 60% para 97% numa chamada só cruza os DOIS. Uma
   * implementação que procurasse o maior mandaria só o de 95%, e o histórico do
   * mês passaria a afirmar que o de 75% nunca aconteceu.
   */
  it("🔴 pulo de 60% para 97% cruza os DOIS, na ordem dos fatos @spec:AC-7.4.2", () => {
    expect(limiaresCruzados(Math.round(MICROS * 0.97), TETO)).toEqual([75, 95]);
  });

  /*
   * ☠️ ESTA TRAVA MORA AQUI, E NÃO SÓ NO `.db` DO `apps/web` — a regra do "Não
   * repetir": a trava mora no PACOTE onde o comportamento mora.
   *
   * A campanha de mutação do sprint 7 pegou exatamente isto: mutar a guarda de
   * `null` DESTA função deixava os 8 casos do `ai-spend-alert.db` verdes,
   * porque o chamador tinha uma segunda guarda segurando. Guarda redundante não
   * é defesa em profundidade — é uma trava cega, e é o que o docblock do
   * `aiQuotaWarning` já registrou uma vez neste repositório.
   *
   * ⚠️ E a conta ingênua quebra em SILÊNCIO aqui: `null * 10_000` é `0`,
   * `gasto >= 0` é sempre verdadeiro, e um produto SEM teto passaria a mandar os
   * dois e-mails na primeira chamada de IA do mês. É a forma do B370 e da D80.
   */
  it("🔴 sem teto não cruza limiar nenhum, nem com gasto absurdo @spec:AC-7.4.4", () => {
    expect(limiaresCruzados(MICROS * 100, null)).toEqual([]);
    expect(limiaresCruzados(0, null)).toEqual([]);
  });

  it("teto zero ou negativo também não cruza — não é teto @spec:AC-7.4.4", () => {
    expect(limiaresCruzados(MICROS, 0)).toEqual([]);
    expect(limiaresCruzados(MICROS, -1)).toEqual([]);
  });
});

/*
 * O ESTADO DO TETO (sprint 8, AC-8.2.3).
 *
 * A tela do sprint 7 tinha UMA frase para dois fatos diferentes, e por isso
 * falava no futuro sobre o passado: a 103% ela dizia "o assistente para em
 * 100%". Os casos abaixo separam os quatro estados, e os dois de FRONTEIRA
 * (exatamente 100%, exatamente 95%) são os que uma mutação de `>=` para `>`
 * atravessaria sem ninguém ver.
 */
describe("estadoDoTeto — 'vai parar' e 'já parou' não são a mesma frase", () => {
  it("sem teto configurado não tem estado a mostrar @spec:AC-8.2.3", () => {
    expect(estadoDoTeto(null)).toBe("sem_teto");
  });

  it("consumo normal, longe do limiar @spec:AC-8.2.3", () => {
    expect(estadoDoTeto(0)).toBe("normal");
    expect(estadoDoTeto(0.62)).toBe("normal");
  });

  /*
   * 🔴 O DEFEITO ORIGINAL, na forma exata em que ele aparecia na tela: 103%
   * consumido caía no mesmo ramo de 96% e herdava a frase "o assistente para em
   * 100%". Se este caso voltar a dizer "aviso", a tela voltou a mentir.
   */
  it("🔴 acima de 100% é CRUZADO, nunca 'aviso' — era aqui que a tela falava no futuro @spec:AC-8.2.3", () => {
    expect(estadoDoTeto(1.03)).toBe("cruzado");
    expect(estadoDoTeto(9)).toBe("cruzado");
  });

  it("🔴 exatamente 100% já é cruzado — a D113 desliga EM 100%, não depois @spec:AC-8.2.3", () => {
    expect(estadoDoTeto(1)).toBe("cruzado");
  });

  it("🔴 exatamente 95% já é aviso — o limiar da D130 é inclusivo @spec:AC-8.2.3", () => {
    expect(estadoDoTeto(0.95)).toBe("aviso");
  });

  it("logo abaixo do limiar ainda é normal — senão o aviso começa antes da decisão @spec:AC-8.2.3", () => {
    expect(estadoDoTeto(0.9499)).toBe("normal");
  });

  /*
   * ⚠️ A trava contra o SEGUNDO literal: se alguém escrever `0.95` à mão aqui
   * dentro, o painel avisa num ponto e o e-mail da D130 sai noutro. Este caso
   * amarra os dois na mesma constante — mudar LIMIARES_DO_TETO move os dois
   * juntos ou acende vermelho.
   */
  it("o limiar do aviso é o MESMO da D130, não um literal paralelo @spec:AC-8.2.3", () => {
    const limiarDoAviso = LIMIARES_DO_TETO[1] / 100;
    expect(estadoDoTeto(limiarDoAviso)).toBe("aviso");
    expect(estadoDoTeto(limiarDoAviso - 0.0001)).toBe("normal");
  });
});
