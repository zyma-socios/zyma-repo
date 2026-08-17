import { describe, expect, it } from "vitest";
import {
  FUSO_DO_NEGOCIO,
  diaNoFusoDoNegocio,
  inicioDoDiaNoFusoDoNegocio,
  inicioDoMesNoFusoDoNegocio,
  paraCampoDataHora,
} from "@repo/contracts";
import {
  CLINIC_TIMEZONE,
  fromZonedWallClock,
  toZonedParts,
  zonedMonthRange,
} from "./sao-paulo";

/**
 * AS DUAS IMPLEMENTAÇÕES DE FUSO DO REPOSITÓRIO, COMPARADAS UMA CONTRA A OUTRA.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE ARQUIVO EXISTE — E ELE NASCEU DE UMA PERGUNTA DO DONO
 *
 * O critério 9 do sprint 2 da SPEC-PRE-PENTEST diz: *"`date-fns-tz` é a única
 * fonte de conversão; nenhum arquivo reimplementa"*. O repositório tem DUAS:
 *
 *   • `packages/contracts/src/fuso.ts` — o fuso do DINHEIRO (D77), com
 *     `date-fns-tz`. Livro-caixa, franquia de IA, cupom, avisos;
 *   • `packages/core/src/time/sao-paulo.ts` — este módulo, o fuso da CLÍNICA
 *     (`CLINIC_TIMEZONE`), escrito à mão sobre `Intl.DateTimeFormat`. Agenda,
 *     lembretes de WhatsApp, remarcação.
 *
 * O dono perguntou o que importava: *"são arquivos diferentes mas resultam no
 * mesmo horário? Se sim, não tem problema; se não, tem problema e você me
 * avisa."* Este arquivo é a resposta executável — e é o que substitui "confie
 * em mim, são equivalentes" por uma medição que reprova se deixarem de ser.
 *
 * ⚠️ ELE NÃO EXISTE PARA JUSTIFICAR AS DUAS. Existe para que a duplicação seja
 * BARATA enquanto durar: se um dia alguém migrar o módulo da clínica (B353),
 * este arquivo é o teste de aceite da migração. E enquanto não migrar, ele
 * impede que as duas derivem sem ninguém ver — que é o único jeito de duas
 * réguas para a mesma pergunta machucarem.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O RESULTADO MEDIDO (17/08/2026): 2 divergências, e a lista é FECHADA
 *
 * ⚠️ OS NÚMEROS DA PRIMEIRA VERSÃO DESTE CABEÇALHO ESTAVAM ERRADOS, e o
 * registro fica porque eles viraram ARGUMENTO — foram para a SPEC, para o B353
 * e para o gate, e o dono decidiu reescrever o critério 9 depois de lê-los.
 * Diziam "3780 comparações, 1 divergência". A divergência era 2 — a segunda
 * (04/11/2018) era inalcançável, porque a amostragem de dias nunca a visitava
 * e o laço pulava em silêncio a classe do desacordo (achado do `evaluator`,
 * 2ª rodada). Depois publiquei "2916 comparações", e esse número também estava
 * errado — são 4926 (achado da 3ª rodada).
 *
 * ☠️ TRÊS TOTAIS ERRADOS SEGUIDOS, ENTÃO O TOTAL SAIU DAQUI. Ele não servia a
 * nada: o que importa é O QUE se varre e que a lista de divergências seja
 * FECHADA — as duas coisas estão nos `it` abaixo, onde o leitor confere em vez
 * de confiar. Número que não serve a nada é número que apodrece.
 *
 * As duas divergências são instrutivas do mesmo jeito: mostram que o módulo
 * ESCRITO À MÃO é o mais cuidadoso dos dois no caso limite, não o contrário.
 */

/** Anos com e sem horário de verão: o Brasil aboliu em 2019. */
const ANOS = [2017, 2018, 2019, 2025, 2026, 2027];
/** Meses de borda + os meses em que o DST antigo virava (out e fev). */
const MESES = [1, 2, 3, 10, 11, 12];

describe("as duas implementações de fuso concordam", () => {
  it("falam do MESMO fuso", () => {
    expect(CLINIC_TIMEZONE).toBe(FUSO_DO_NEGOCIO);
  });

  it("INSTANTE → dia de parede: idêntico em toda a varredura", () => {
    for (const ano of ANOS) {
      for (const mes of MESES) {
        for (const dia of [1, 14, 15, 16, 17, 18, 28]) {
          for (const h of [0, 1, 2, 3, 4, 11, 23]) {
            const instante = new Date(Date.UTC(ano, mes - 1, dia, h, 30, 0));
            expect(
              diaNoFusoDoNegocio(instante),
              `dia de ${instante.toISOString()}`,
            ).toBe(toZonedParts(instante).date);
          }
        }
      }
    }
  });

  it("INSTANTE → parede completa (data e hora): idêntico", () => {
    for (const ano of ANOS) {
      for (const mes of MESES) {
        for (const dia of [1, 15, 16, 17, 28]) {
          for (const h of [0, 2, 3, 11, 23]) {
            const instante = new Date(Date.UTC(ano, mes - 1, dia, h, 30, 0));
            const p = toZonedParts(instante);
            expect(
              paraCampoDataHora(instante),
              `parede de ${instante.toISOString()}`,
            ).toBe(`${p.date}T${p.time}`);
          }
        }
      }
    }
  });

  it("começo de mês: idêntico nos 72 meses varridos", () => {
    for (const ano of ANOS) {
      for (let mes = 1; mes <= 12; mes += 1) {
        expect(
          inicioDoMesNoFusoDoNegocio(ano, mes).toISOString(),
          `início de ${ano}-${mes}`,
        ).toBe(zonedMonthRange(ano, mes).start.toISOString());
      }
    }
  });

  /**
   * ☠️ ESTE CASO FOI REESCRITO EM 17/08/2026, E O MOTIVO É O ACHADO N1 DA 2ª
   * RODADA DO `evaluator` — a versão anterior MEDIA MENOS DO QUE DIZIA.
   *
   * Ela varria uma AMOSTRA de dias (`[1, 15, 16, 17, 28]`) e fazia
   * `if (doCore === null) continue` — ou seja, **pulava em silêncio exatamente
   * a classe onde as duas discordam**. Resultado: o arquivo anunciava "1
   * divergência" quando há **2** nos anos varridos, e a segunda (04/11/2018)
   * era inalcançável porque o dia 4 nunca entrava na grade.
   *
   * O número virou argumento: ele foi para a SPEC, para o B353 e para o gate, e
   * o dono decidiu reescrever o critério 9 depois de lê-lo. Amostra apresentada
   * como varredura é pior que amostra assumida.
   *
   * Agora varre TODOS os dias dos anos escolhidos, e as divergências não são
   * puladas — são COLETADAS e conferidas contra a lista esperada. Uma
   * divergência nova aparece como falha, com a data no erro.
   */
  it("PAREDE → instante: varre TODO dia, e a lista de divergências é FECHADA", () => {
    /** Os dias em que a meia-noite não existiu — início do horário de verão. */
    const DIVERGENCIAS_ESPERADAS = ["2017-10-15", "2018-11-04"];
    const achadas: string[] = [];

    for (const ano of ANOS) {
      for (let mes = 1; mes <= 12; mes += 1) {
        for (let dia = 1; dia <= 31; dia += 1) {
          /*
           * ⚠️ 30 DE FEVEREIRO NÃO É DIVERGÊNCIA DE FUSO — é data que não existe
           * no calendário, e as DUAS implementações a recusam. Misturá-la com o
           * buraco do horário de verão encheria a lista de 44 entradas e
           * afogaria as 2 que importam. O filtro é o round-trip do `Date.UTC`.
           */
          const teste = new Date(Date.UTC(ano, mes - 1, dia));
          if (teste.getUTCMonth() !== mes - 1 || teste.getUTCDate() !== dia) continue;

          const d = `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
          const doCore = fromZonedWallClock(d, "00:00");

          if (doCore === null) {
            // Não pula: REGISTRA. É a classe inteira do desacordo.
            achadas.push(d);
            continue;
          }
          expect(inicioDoDiaNoFusoDoNegocio(d).toISOString(), `meia-noite de ${d}`).toBe(
            doCore.toISOString(),
          );
        }
      }
    }

    /*
     * Lista FECHADA, não `toContain`: se um dia novo passar a divergir — outra
     * regra de fuso, outra versão do banco de fusos —, isto reprova com a data
     * no erro em vez de engolir.
     */
    expect(achadas.sort()).toEqual(DIVERGENCIAS_ESPERADAS);
  });
});

/* ── A ÚNICA divergência, isolada e explicada ─────────────────────────────── */

describe("☠️ o buraco do horário de verão — onde as duas DISCORDAM", () => {
  /**
   * 15/10/2017 foi o dia em que o horário de verão começou no Brasil: o relógio
   * pulou de 00:00 direto para 01:00. **Meia-noite daquele dia não existiu.**
   *
   * ⚠️ E AQUI O MÓDULO ESCRITO À MÃO É O MAIS CUIDADOSO DOS DOIS:
   *
   *   • `fromZonedWallClock` devolve `null` — ele faz round-trip e percebe que a
   *     parede reconstruída não bate com a pedida;
   *   • `inicioDoDiaNoFusoDoNegocio` (o `fromZonedTime` do `date-fns-tz`)
   *     devolve `02:00Z`, escolhendo um instante para uma hora que não houve.
   *
   * **Consequência prática hoje: nenhuma.** O Brasil não tem horário de verão
   * desde 2019, e nenhuma superfície do produto grava data anterior a isso — o
   * livro-caixa da Zyma começou em 2026, e a agenda é de consultas futuras.
   *
   * ⚠️ **Consequência se o horário de verão voltar**: o lado do DINHEIRO passaria
   * a aceitar, em silêncio, uma meia-noite que não existe naquele dia. É a mesma
   * classe do B352 (defeito que só aparece em condição rara) e está registrado
   * no B353 — é argumento A FAVOR de unificar, não contra.
   *
   * Este teste fixa a diferença para ela não mudar sem ninguém ver.
   */
  const DIA_SEM_MEIA_NOITE = "2017-10-15";

  it("o módulo da clínica RECUSA a meia-noite que não existiu", () => {
    expect(fromZonedWallClock(DIA_SEM_MEIA_NOITE, "00:00")).toBeNull();
  });

  /**
   * ☠️ ESTE CASO ERA UMA TRAVA QUE AFIRMAVA O DEFEITO, E FOI VIRADO EM 17/08.
   *
   * Ele cravava `expect(inicioDoDiaNoFusoDoNegocio("2017-10-15").toISOString())
   * .toBe("2017-10-15T02:00:00.000Z")` — igualdade dura sobre a hora inventada.
   *
   * O problema: no dia em que alguém consertar o lado do dinheiro para RECUSAR
   * a meia-noite inexistente — o conserto que este próprio arquivo argumenta ser
   * o certo —, aquele teste ficaria VERMELHO e o conserto pareceria a
   * regressão. É a sexta ocorrência do padrão nesta base, e a `SPEC-PRE-PENTEST`
   * o lista entre os `principios_herdados`: *"trava que AFIRMA o defeito é pior
   * que trava ausente"*. Achado pelo `evaluator`, na 2ª rodada.
   *
   * O que fica é a AFIRMAÇÃO CERTA: as duas discordam aqui, e a discordância é
   * do tipo "uma recusa, a outra não". Ela continua reprovando se as duas
   * passarem a concordar por acidente — mas ACEITA o conserto, porque não crava
   * qual valor a implementação nova devolve.
   */
  it("as duas DISCORDAM aqui — e o teste aceita o conserto, em vez de barrá-lo", () => {
    const doCore = fromZonedWallClock(DIA_SEM_MEIA_NOITE, "00:00");
    expect(doCore, "o módulo da clínica recusa").toBeNull();

    let doDinheiro: Date | null = null;
    try {
      doDinheiro = inicioDoDiaNoFusoDoNegocio(DIA_SEM_MEIA_NOITE);
    } catch {
      // ✅ O DIA DO CONSERTO: se o lado do dinheiro passar a recusar também, as
      // duas concordam e a divergência acaba. Este caminho é sucesso, não falha.
      doDinheiro = null;
    }

    if (doDinheiro === null) {
      // Migrado/consertado: nada a documentar, e o teste NÃO atrapalha.
      return;
    }

    /*
     * Estado ATUAL: o lado do dinheiro escolhe um instante para uma hora que
     * não houve. A asserção é sobre a FORMA do desacordo — "ele devolve alguma
     * coisa" —, não sobre o valor: `02:00Z` é o que `date-fns-tz` devolve hoje,
     * e cravá-lo transformaria uma troca de versão da biblioteca numa falha
     * inexplicável.
     *
     * ⚠️ E o instante que ele escolhe NEM SEQUER cai no dia pedido: `02:00Z` é
     * 23:00 do dia 14 em São Paulo, porque a transição só acontece às 03:00Z.
     * Ou seja, pedir a meia-noite de 15/10 devolve um instante do dia ANTERIOR
     * — o que torna o silêncio ainda pior que o valor.
     */
    expect(doDinheiro).toBeInstanceOf(Date);
    expect(diaNoFusoDoNegocio(doDinheiro)).toBe("2017-10-14");
  });

  it("uma hora que EXISTIU naquele mesmo dia volta a concordar", () => {
    // 01:00 existiu (foi para onde o relógio pulou). As duas dão o mesmo.
    const doCore = fromZonedWallClock(DIA_SEM_MEIA_NOITE, "01:00");
    expect(doCore).not.toBeNull();
    expect(paraCampoDataHora(doCore!)).toBe(`${DIA_SEM_MEIA_NOITE}T01:00`);
  });
});
