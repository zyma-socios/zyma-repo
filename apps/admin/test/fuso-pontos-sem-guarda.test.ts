import { describe, expect, it } from "vitest";
import { inicioDoDiaNoFusoDoNegocio, inicioDoMesNoFusoDoNegocio } from "@repo/contracts";
import { saoPauloMonthStartUtc } from "@/lib/period";

/**
 * OS PONTOS DO SPRINT 2 QUE ESTAVAM MIGRADOS **SEM GUARDA** (achado N2 do
 * `evaluator`, 2ª rodada).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ISTO EXISTE: TRÊS DOS SETE PONTOS REVERTIAM SEM UM VERMELHO
 *
 * O `inventario_do_fuso` da SPEC lista sete pontos a migrar. O `evaluator` mutou
 * os sete, um a um, e mediu:
 *
 *   • `lancamento-dialog`, `saldo-dialog`, `announcement-editor`,
 *     `intervaloDoPeriodo` e `usagePeriod` → reprovam;
 *   • ☠️ `repasse-dialog`, `coupon-editor` e `saoPauloMonthStartUtc` →
 *     **1197 testes verdes**. Código certo, escopo declarado, zero guarda.
 *
 * ⚠️ E eu havia declarado no gate que era só UM (*"o `repasse-dialog` continua
 * sem guarda própria (o `lançamento` e o `saldo` têm)"*). Eram três. Declarar
 * uma lacuna pela metade é pior que não declarar: dá a impressão de que alguém
 * contou.
 *
 * ⚠️ A trava `check-fuso.mjs` também não pegava dois deles, porque ela mira a
 * GRAFIA. Reescrever `` `${data}T00:00:00.000Z` `` como
 * `data + "T00:00:00.000Z"` — mesma semântica, mesmo defeito — passava reto
 * (achado N3). Isto é prova de COMPORTAMENTO, que é o que sobrevive à grafia.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE SE AFIRMA AQUI
 *
 * A meia-noite de São Paulo é `T03:00:00.000Z`, e não `T00:00:00.000Z`. Este
 * arquivo cobre o que dá para provar sem montar tela; os dois de diálogo
 * (`repasse` e `cupom`) ficam nos arquivos de componente irmãos.
 */

describe("N2 — `saoPauloMonthStartUtc` (apps/admin/lib/period.ts)", () => {
  /**
   * Era `Date.UTC(y, m - 1, 1, 3)` — três horas somadas à mão. Hoje delega para
   * `inicioDoMesNoFusoDoNegocio`.
   *
   * ═════════════════════════════════════════════════════════════════════════
   * ⚠️ ESTE PONTO FICA SEM GUARDA DISCRIMINANTE — POR DECISÃO REGISTRADA (D80),
   * NÃO POR AFIRMAÇÃO MINHA.
   *
   * ☠️ E a distinção é a lição desta sessão. A primeira versão deste bloco dizia
   * *"não é pego por teste nenhum e NÃO DÁ PARA PEGAR"*. O `evaluator` derrubou
   * na 3ª rodada, medindo: **dá para pegar** — `saoPauloMonthStartUtc("2018-01")`
   * devolve `03:00Z` à mão contra `02:00Z` pela biblioteca. Uma linha no laço
   * abaixo bastaria. E ele apontou a incoerência: este mesmo arquivo testa
   * `saoPauloMonthStartUtc("abacaxi")`, entrada que também não acontece — então
   * "o caso não ocorre" não era o critério que eu de fato aplicava.
   *
   * O que vale: somar 3h à mão e perguntar ao banco de fusos dão o **mesmo
   * instante** para toda data de 2019 em diante, e os 4 call-sites reais
   * (`business-data-access.ts:1249,1250,4094,4095`) são fronteira de mês sobre
   * clínicas que nasceram em 2026. O dono dispensou o teste com isso na mão:
   * *"pode ignorar"*. **Risco aceito: sem guarda contra mudança sem efeito
   * observável.** Ver `D80` na SPEC-PRE-PENTEST.
   *
   * ⚠️ O que este bloco AINDA guarda é a regressão distinguível: trocar por
   * `Date.UTC(y, m - 1, 1)` **sem hora** dá 00:00Z e joga a fronteira do mês três
   * horas para trás. Essa é pega.
   * ═════════════════════════════════════════════════════════════════════════
   */
  it("o começo do mês é a meia-noite de São Paulo, não meia-noite em UTC", () => {
    expect(saoPauloMonthStartUtc("2026-08").toISOString()).toBe("2026-08-01T03:00:00.000Z");
    expect(saoPauloMonthStartUtc("2026-01").toISOString()).toBe("2026-01-01T03:00:00.000Z");
    expect(saoPauloMonthStartUtc("2026-12").toISOString()).toBe("2026-12-01T03:00:00.000Z");
  });

  /**
   * ☠️ E ELE TEM DE CONCORDAR COM A FONTE ÚNICA, não só com um literal.
   *
   * ⚠️ E este caso NÃO pega o offset somado à mão: os dois valores coincidem em
   * 2026. Ele pega o que É distinguível aqui — perder a hora, inverter o sinal,
   * errar o mês.
   *
   * ⚠️ E NÃO diga que "quem garante é a trava": eu escrevi isso e o `evaluator`
   * furou a trava neste mesmo ponto de três formas (`Date.UTC(y,m-1,1) + 3*3600*1000`
   * entre elas). A guarda deste ponto é a **D80** — uma exceção registrada —, não
   * um mecanismo. Chamar exceção de guarda é como o item se declara fechado sem
   * estar.
   */
  it("responde o MESMO que a fonte única, mês a mês, num ano inteiro", () => {
    for (let mes = 1; mes <= 12; mes += 1) {
      const periodo = `2026-${String(mes).padStart(2, "0")}`;
      expect(saoPauloMonthStartUtc(periodo).toISOString(), periodo).toBe(
        inicioDoMesNoFusoDoNegocio(2026, mes).toISOString(),
      );
    }
  });

  /** O fallback tolerante ficou (ver o docblock da função) — e continua ali. */
  it("período ilegível cai em 1970, sem lançar", () => {
    expect(() => saoPauloMonthStartUtc("abacaxi")).not.toThrow();
    expect(saoPauloMonthStartUtc("abacaxi").getUTCFullYear()).toBe(1970);
  });
});

/* ── A régua, afirmada uma vez só ─────────────────────────────────────────── */

describe("N2 — a régua que os três pontos compartilham", () => {
  /**
   * ⚠️ ESTE CASO DEFENDE A CLASSE, não as instâncias.
   *
   * Os três defeitos eram a MESMA coisa escrita de três jeitos: carimbar uma
   * hora à mão numa data digitada (`T00:00:00.000Z`, `T12:00:00.000Z`,
   * `Date.UTC(..., 3)`). Se alguém escrever a quarta variação, os casos de
   * instância não a pegam — mas quem ler este bloco sabe qual é a pergunta:
   * *o instante gravado é a meia-noite de São Paulo daquele dia?*
   */
  it("meia-noite de São Paulo é 03:00Z — e não nenhuma das três formas removidas", () => {
    const gravado = inicioDoDiaNoFusoDoNegocio("2026-08-01").toISOString();

    expect(gravado).toBe("2026-08-01T03:00:00.000Z");
    expect(gravado).not.toBe("2026-08-01T00:00:00.000Z");
    expect(gravado).not.toBe("2026-08-01T12:00:00.000Z");
  });
});
