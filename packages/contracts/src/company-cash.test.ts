import { describe, expect, it } from "vitest";
import {
  InformarSaldoSchema,
  META_MESES_PADRAO,
  SALDO_VELHO_DIAS,
  custoMedioMensal,
  diasDesde,
  faltaParaMeta,
  mesesDeFolga,
  montarCapitalDeGiro,
} from "./company-cash";

/**
 * A ARITMÉTICA DO CAPITAL DE GIRO (Sprint 13).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * TODAS AS GARANTIAS DAQUI ERRAM PARA O LADO DO OTIMISMO SE ERRAREM
 *
 * E otimismo é o erro caro aqui: uma folga inflada autoriza um repasse que não
 * devia acontecer, e o desfecho aparece dois meses depois, na conta.
 *
 *   • saldo ausente não vira "0 meses de folga" (isso diria que quebrou);
 *   • mês sem custo lançado não entra na média (puxaria a folga para cima);
 *   • sem divisor não há folga — dividir por zero não dá número útil.
 */

/* ═══════════════════════════════════════════════════════════════════════════
 * MESES DE FOLGA
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("quantos meses o saldo cobre", () => {
  it("divide o saldo pelo custo médio", () => {
    // R$ 60.000 com R$ 15.000/mês → 4 meses.
    expect(mesesDeFolga(6_000_000, 1_500_000)).toBe(4);
  });

  /**
   * ⚠️ "0 meses de folga" diria que a empresa quebrou. O que houve foi ninguém
   * ter digitado o saldo — e as duas coisas pedem reações opostas.
   */
  it("sem saldo informado é `null`, nunca zero", () => {
    expect(mesesDeFolga(null, 1_500_000)).toBeNull();
  });

  it("sem custo médio é `null` — não há divisor", () => {
    expect(mesesDeFolga(6_000_000, null)).toBeNull();
    expect(mesesDeFolga(6_000_000, 0)).toBeNull();
  });

  it("aceita fração: 4,5 meses é informação melhor que 4", () => {
    expect(mesesDeFolga(6_750_000, 1_500_000)).toBeCloseTo(4.5);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * A META
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("quanto falta para a meta", () => {
  it("positivo quando falta", () => {
    // Meta de 6 meses a R$ 15.000 = R$ 90.000. Com R$ 60.000, faltam R$ 30.000.
    expect(faltaParaMeta(6_000_000, 1_500_000, 6)).toBe(3_000_000);
  });

  /**
   * O sinal negativo é o que autoriza o repasse — e é justamente por isso que
   * ele não pode aparecer por engano.
   */
  it("negativo quando sobra além da meta", () => {
    expect(faltaParaMeta(12_000_000, 1_500_000, 6)).toBe(-3_000_000);
  });

  it("exatamente na meta dá zero", () => {
    expect(faltaParaMeta(9_000_000, 1_500_000, 6)).toBe(0);
  });

  it("sem qualquer uma das pontas, não existe comparação", () => {
    expect(faltaParaMeta(null, 1_500_000, 6)).toBeNull();
    expect(faltaParaMeta(6_000_000, null, 6)).toBeNull();
    expect(faltaParaMeta(6_000_000, 0, 6)).toBeNull();
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * A MÉDIA — e por que meses vazios ficam de fora
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("o custo médio mensal", () => {
  it("é a média dos meses com custo, e diz quantos foram", () => {
    expect(custoMedioMensal([1_000_000, 2_000_000])).toEqual({
      mediaCents: 1_500_000,
      meses: 2,
    });
  });

  /**
   * ⚠️ A GARANTIA MAIS IMPORTANTE DO ARQUIVO.
   *
   * Um mês sem custo lançado quase sempre significa "ainda não lançaram", não
   * "não houve custo". Incluí-lo puxaria a média para BAIXO e inflaria a folga
   * — o erro na direção que autoriza tirar dinheiro.
   */
  it("mês SEM custo lançado fica de fora — ele infla a folga", () => {
    const comVazio = custoMedioMensal([1_000_000, 0, 2_000_000]);

    expect(comVazio.mediaCents).toBe(1_500_000);
    expect(comVazio.meses).toBe(2);
    // A prova pela negativa: incluir o zero daria uma média menor, e uma folga
    // maior do que a real.
    expect(comVazio.mediaCents).not.toBe(1_000_000);
  });

  /**
   * Média de zero meses não é zero — é ausência de média. Zero como divisor
   * produziria folga infinita, que é a mentira mais convidativa possível.
   */
  it("nenhum mês com custo devolve `null`, e a contagem em zero", () => {
    expect(custoMedioMensal([])).toEqual({ mediaCents: null, meses: 0 });
    expect(custoMedioMensal([0, 0])).toEqual({ mediaCents: null, meses: 0 });
  });

  it("arredonda para o centavo — meio centavo de custo médio não é dinheiro", () => {
    expect(custoMedioMensal([100, 101]).mediaCents).toBe(101);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * A IDADE DO SALDO
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("quão velho está o saldo", () => {
  const em = (iso: string) => new Date(iso);

  it("conta os dias inteiros desde a observação", () => {
    expect(diasDesde(em("2026-08-01T00:00:00Z"), em("2026-08-11T00:00:00Z"))).toBe(10);
  });

  /**
   * Observação no futuro é erro de digitação, e "−3 dias" na tela seria pior
   * que a data crua. O piso em zero deixa a tela dizer "hoje".
   */
  it("observação no futuro não vira dia negativo", () => {
    expect(diasDesde(em("2026-08-20T00:00:00Z"), em("2026-08-11T00:00:00Z"))).toBe(0);
  });

  /**
   * ⚠️ O LIMITE EXISTE PORQUE SALDO DIGITADO ENVELHECE. Sem ele, a tela trata
   * um extrato de agosto como fresco em novembro — e alguém decide repasse com
   * ele.
   */
  it("o limite de 'velho' é o que deixa a tela ficar insistente", () => {
    expect(SALDO_VELHO_DIAS).toBe(45);
    expect(diasDesde(em("2026-06-01T00:00:00Z"), em("2026-08-11T00:00:00Z"))).toBeGreaterThan(
      SALDO_VELHO_DIAS,
    );
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * INFORMAR
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("informar o saldo", () => {
  const valido = {
    amountCents: 6_000_000,
    observedAt: "2026-08-11T00:00:00.000Z",
    metaMeses: 6,
  };

  it("aceita o caso comum", () => {
    expect(InformarSaldoSchema.safeParse(valido).success).toBe(true);
  });

  /**
   * O teto é rede contra dedo escorregado: um zero a mais faz a folga saltar de
   * 4 meses para 40, e a leitura errada autoriza um repasse que não devia
   * acontecer.
   */
  it("recusa saldo acima do teto", () => {
    const r = InformarSaldoSchema.safeParse({ ...valido, amountCents: 99_999_999_999 });
    expect(r.success).toBe(false);
    if (r.success) return;
    expect(r.error.issues[0]!.message).toMatch(/sobrou um zero/i);
  });

  it("recusa saldo zero ou negativo", () => {
    expect(InformarSaldoSchema.safeParse({ ...valido, amountCents: 0 }).success).toBe(false);
    expect(InformarSaldoSchema.safeParse({ ...valido, amountCents: -1 }).success).toBe(false);
  });

  /**
   * Meta zero desligaria a comparação sem dizer que desligou; 120 meses não é
   * reserva, é erro de digitação que faria a tela pedir milhões.
   */
  it("a meta tem piso e teto", () => {
    expect(InformarSaldoSchema.safeParse({ ...valido, metaMeses: 0 }).success).toBe(false);
    expect(InformarSaldoSchema.safeParse({ ...valido, metaMeses: 120 }).success).toBe(false);
    expect(InformarSaldoSchema.safeParse({ ...valido, metaMeses: 1 }).success).toBe(true);
    expect(InformarSaldoSchema.safeParse({ ...valido, metaMeses: 36 }).success).toBe(true);
  });

  it("a mensagem de data em branco é em português e diz qual data", () => {
    const r = InformarSaldoSchema.safeParse({ ...valido, observedAt: "" });
    expect(r.success).toBe(false);
    if (r.success) return;
    expect(r.error.issues[0]!.message).toMatch(/data do saldo/i);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * A MONTAGEM — O FIO
 *
 * ⚠️ ESTA SEÇÃO EXISTE POR CAUSA DO SPRINT 12.
 *
 * Lá as quatro funções de aritmética estavam travadas uma a uma, e a MONTAGEM
 * — quem recebe `null` de quem, e qual ausência contamina qual leitura — morava
 * dentro de uma tela, sem trava nenhuma. O defeito estava na montagem. "Cobrir
 * as duas pontas não prova o fio" foi a lição, e `montarCapitalDeGiro` existe
 * como função pura para o fio ser exercível sem banco e sem sessão.
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("a montagem das três leituras", () => {
  const AGORA = new Date("2026-08-14T12:00:00Z");
  const saldo = (amountCents: number, observedAt: string, metaMeses = 6) => ({
    amountCents,
    observedAt: new Date(observedAt),
    metaMeses,
  });

  it("com saldo e custo, as três leituras saem juntas", () => {
    const r = montarCapitalDeGiro(
      saldo(4_000_000, "2026-08-01T00:00:00Z"),
      [500_000, 500_000, 500_000],
      AGORA,
    );

    expect(r.saldoCents).toBe(4_000_000);
    expect(r.custoMedioMensalCents).toBe(500_000);
    expect(r.mesesNaMedia).toBe(3);
    expect(r.mesesDeFolga).toBe(8);
    // meta 6 × 500.000 = 3.000.000; sobra 1.000.000 além dela.
    expect(r.faltaParaMetaCents).toBe(-1_000_000);
    expect(r.diasDesdeAObservacao).toBe(13);
  });

  /**
   * ⚠️ A AUSÊNCIA DE SALDO CONTAMINA AS DUAS LEITURAS DERIVADAS, E SÓ ELAS.
   *
   * O custo médio continua existindo e sendo exibível — é medido, não digitado.
   * Zerar tudo junto esconderia que o divisor está pronto e só falta o saldo,
   * que é exatamente a informação que faz a pessoa saber o que fazer.
   */
  it("sem saldo: folga e meta viram `null`, mas a média sobrevive", () => {
    const r = montarCapitalDeGiro(null, [500_000, 500_000], AGORA);

    expect(r.saldoCents).toBeNull();
    expect(r.observadoEm).toBeNull();
    expect(r.diasDesdeAObservacao).toBeNull();
    expect(r.mesesDeFolga).toBeNull();
    expect(r.faltaParaMetaCents).toBeNull();
    // o que É medido continua lá:
    expect(r.custoMedioMensalCents).toBe(500_000);
    expect(r.mesesNaMedia).toBe(2);
  });

  /**
   * ⚠️ A META CAI NO PADRÃO, E NÃO EM ZERO. Ela viaja junto com a observação,
   * então "nenhuma observação" significa "ninguém escolheu meta ainda". Zero
   * diria que o dono decidiu não guardar nada — uma decisão que ele não tomou.
   */
  it("sem saldo, a meta é a padrão — nunca zero", () => {
    expect(montarCapitalDeGiro(null, [], AGORA).metaMeses).toBe(META_MESES_PADRAO);
    expect(META_MESES_PADRAO).toBeGreaterThan(0);
  });

  it("a meta gravada vence a padrão", () => {
    const r = montarCapitalDeGiro(saldo(1_000_000, "2026-08-10T00:00:00Z", 12), [100_000], AGORA);
    expect(r.metaMeses).toBe(12);
    // e ela É o multiplicador: 12 × 100.000 − 1.000.000 = 200.000 faltando.
    expect(r.faltaParaMetaCents).toBe(200_000);
  });

  /**
   * ⚠️ SEM MÊS FECHADO, A FOLGA NÃO É INFINITA — é desconhecida. Saldo sem
   * divisor produziria divisão por zero, e o que sairia dali ("Infinity meses
   * de folga") é a leitura mais perigosa que esta tela poderia emitir.
   */
  it("com saldo e SEM custo nenhum, a folga é desconhecida — não infinita", () => {
    const r = montarCapitalDeGiro(saldo(4_000_000, "2026-08-01T00:00:00Z"), [], AGORA);

    expect(r.saldoCents).toBe(4_000_000);
    expect(r.custoMedioMensalCents).toBeNull();
    expect(r.mesesNaMedia).toBe(0);
    expect(r.mesesDeFolga).toBeNull();
    expect(r.faltaParaMetaCents).toBeNull();
  });

  /**
   * A restrição inegociável do sprint: a recarga de IA distorce a média, e a
   * defesa é dizer sobre quantos meses ela foi tirada. Aqui se prova que os
   * meses zerados NÃO entram na contagem — senão "média de 6 meses" seria uma
   * afirmação falsa sobre uma média de 2.
   */
  it("meses zerados não contam na base declarada da média", () => {
    const r = montarCapitalDeGiro(
      saldo(1_000_000, "2026-08-01T00:00:00Z"),
      [0, 0, 300_000, 0, 500_000, 0],
      AGORA,
    );

    expect(r.mesesNaMedia).toBe(2);
    expect(r.custoMedioMensalCents).toBe(400_000);
    expect(r.mesesDeFolga).toBe(2.5);
  });

  /**
   * ⚠️ `agora` É ARGUMENTO, e esta trava é o que garante que continue sendo.
   *
   * Se alguém trocar por `new Date()` lá dentro, "o saldo está velho?" volta a
   * depender do relógio de quem roda o teste — e a pergunta que evita decidir
   * repasse em novembro com o extrato de agosto fica sem guarda.
   */
  it("a idade do saldo é medida contra o `agora` recebido, não contra o relógio", () => {
    const observado = saldo(1_000_000, "2026-06-01T00:00:00Z");

    expect(montarCapitalDeGiro(observado, [], new Date("2026-06-01T00:00:00Z"))
      .diasDesdeAObservacao).toBe(0);
    expect(montarCapitalDeGiro(observado, [], new Date("2026-07-16T00:00:00Z"))
      .diasDesdeAObservacao).toBe(45);
    expect(SALDO_VELHO_DIAS).toBe(45);
  });
});
