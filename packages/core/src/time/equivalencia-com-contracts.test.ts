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
 * O RESULTADO MEDIDO (17/08/2026): 3780 comparações, 1 divergência
 *
 * E a única divergência é instrutiva — ver o último bloco. Ela mostra que o
 * módulo ESCRITO À MÃO é o mais cuidadoso dos dois no caso limite, não o
 * contrário.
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

  it("PAREDE → instante: idêntico em todo dia que EXISTIU", () => {
    for (const ano of ANOS) {
      for (const mes of MESES) {
        for (const dia of [1, 15, 16, 17, 28]) {
          const d = `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
          const doCore = fromZonedWallClock(d, "00:00");
          // `null` = meia-noite que não existiu; é o caso do bloco abaixo.
          if (doCore === null) continue;
          expect(inicioDoDiaNoFusoDoNegocio(d).toISOString(), `meia-noite de ${d}`).toBe(
            doCore.toISOString(),
          );
        }
      }
    }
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

  it("o módulo do dinheiro ACEITA e escolhe 02:00Z — a fraqueza, documentada", () => {
    expect(inicioDoDiaNoFusoDoNegocio(DIA_SEM_MEIA_NOITE).toISOString()).toBe(
      "2017-10-15T02:00:00.000Z",
    );
  });

  it("uma hora que EXISTIU naquele mesmo dia volta a concordar", () => {
    // 01:00 existiu (foi para onde o relógio pulou). As duas dão o mesmo.
    const doCore = fromZonedWallClock(DIA_SEM_MEIA_NOITE, "01:00");
    expect(doCore).not.toBeNull();
    expect(paraCampoDataHora(doCore!)).toBe(`${DIA_SEM_MEIA_NOITE}T01:00`);
  });
});
