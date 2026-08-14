import { describe, expect, it } from "vitest";
import { money, nomeDoMes } from "@/app/(admin)/financeiro/custos/_components/formato";

/**
 * OS DOIS FORMATADORES DA TELA DE CUSTOS (B302).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ESTE ARQUIVO NASCE DE ENTRADA PARCIAL, NÃO DE ENTRADA HOSTIL
 *
 * Ninguém ataca `nomeDoMes`. O que chega nela é o valor CRU do campo de mês
 * durante a renderização do diálogo, e dois caminhos banais produzem lixo:
 *
 *   1. em Chrome, o `<input type="month">` pode ser esvaziado;
 *   2. em Firefox e Safari iOS o widget não existe e o campo degrada para texto
 *      livre (B278b) — a pessoa digita, e cada tecla passa por aqui.
 *
 * Medido pelo gate `testar-sistema:features` do sprint 13, com sonda:
 *
 *     nomeDoMes("")        → THROW RangeError      ← derrubava o diálogo
 *     nomeDoMes("2026")    → THROW RangeError
 *     nomeDoMes("abc")     → THROW RangeError
 *     nomeDoMes("2026-")   → "Dezembro de 2025"    ← MENTIA em silêncio
 *     nomeDoMes("2026-0")  → "Dezembro de 2025"    ← idem
 *     nomeDoMes("2026-13") → "Janeiro de 2027"     ← transbordava
 *     nomeDoMes("0000-01") → "Janeiro de 1900"     ← o remap do B174, na exibição
 *
 * ⚠️ O SEGUNDO GRUPO É PIOR QUE O PRIMEIRO. Lançar derruba a tela e alguém
 * percebe na hora; devolver "Dezembro de 2025" faz o aviso da D70 — o bloco que
 * existe para provar que ninguém foi pego de surpresa — nomear um mês que não
 * está em jogo.
 *
 * A saída é a do irmão `formatPeriodLabel` de `lib/period.ts`, que já fazia
 * isto há dois sprints: texto que não parseia volta como veio.
 */

describe("nomeDoMes com entrada válida", () => {
  /**
   * ⚠️ ESTA TRAVA JÁ FIXOU O ERRADO, E POR ISSO ELA EXPLICA DUAS VOLTAS.
   *
   * A primeira versão afirmava `toBe("Julho de 2026")` — com maiúscula — e o
   * gate `conserta-design-ruim` do sprint 12 mediu a consequência (**B309**):
   * nenhum dos OITO chamadores desta pasta começa frase. Todos dizem "em …",
   * "desde …", "correção de …", e o resultado na tela era
   * "desde **O**utubro de 2026".
   *
   * A maiúscula tinha vindo do conserto do **B271**, que tirou o `capitalize`
   * do Tailwind (ele maiusculizava TODA palavra e produzia "Julho **De** 2026")
   * e a pôs no formatador. Trocou dois defeitos por oito — e travou o novo.
   *
   * **Maiúscula é decisão de FRASE, não de dado.** O formatador não sabe onde
   * vai ser colado; quem sabe é o ponto de uso.
   */
  it("devolve o mês em MINÚSCULA — maiúscula é decisão de quem monta a frase", () => {
    expect(nomeDoMes("2026-07")).toBe("julho de 2026");
    expect(nomeDoMes("2026-01")).toBe("janeiro de 2026");
    expect(nomeDoMes("2026-12")).toBe("dezembro de 2026");
  });

  /** A lição do B271 continua valendo: a preposição do meio nunca sobe. */
  it("a preposição do meio fica em minúscula", () => {
    expect(nomeDoMes("2026-07")).toContain(" de ");
    expect(nomeDoMes("2026-07")).not.toContain(" De ");
  });
});

describe("nomeDoMes com entrada parcial ou inválida", () => {
  /**
   * ⚠️ NENHUMA DELAS PODE LANÇAR. Esta função roda durante a RENDERIZAÇÃO do
   * diálogo: um `RangeError` aqui derruba o formulário preenchido.
   */
  it("não lança para nenhuma das entradas que a sonda mediu", () => {
    for (const v of ["", "2", "20", "202", "2026", "2026-", "2026-0", "abc", "2026-13", "0000-01"]) {
      expect(() => nomeDoMes(v), `nomeDoMes(${JSON.stringify(v)}) lançou`).not.toThrow();
    }
  });

  /**
   * ⚠️ E NENHUMA DELAS PODE INVENTAR UM MÊS. Devolver o texto cru é o que faz
   * a tela mostrar algo reconhecidamente incompleto, em vez de uma data
   * plausível e errada — que é a informação certa para quem está digitando.
   */
  it("devolve o texto CRU, sem inventar mês", () => {
    expect(nomeDoMes("")).toBe("");
    expect(nomeDoMes("2026")).toBe("2026");
    expect(nomeDoMes("abc")).toBe("abc");
  });

  /** `"2026-"` tem mês 0, que o `Date.UTC` remapeia para dezembro do ano anterior. */
  it("mês zero NÃO vira dezembro do ano anterior", () => {
    expect(nomeDoMes("2026-")).toBe("2026-");
    expect(nomeDoMes("2026-0")).toBe("2026-0");
    expect(nomeDoMes("2026-00")).not.toMatch(/dezembro/i);
  });

  it("mês 13 NÃO transborda para janeiro do ano seguinte", () => {
    expect(nomeDoMes("2026-13")).toBe("2026-13");
    expect(nomeDoMes("2026-13")).not.toMatch(/janeiro/i);
  });

  /**
   * A classe do B174, agora na exibição: `Date.UTC` remapeia ano de dois
   * dígitos, e "0000-01" saía como "Janeiro de 1900".
   */
  it("ano de dois dígitos não é remapeado — a régua do B174, na exibição", () => {
    expect(nomeDoMes("0000-01")).toBe("0000-01");
    expect(nomeDoMes("0050-03")).toBe("0050-03");
    expect(nomeDoMes("0099-12")).not.toMatch(/1999/);
  });
});

describe("money", () => {
  /**
   * ⚠️ O ESPAÇO DEPOIS DE "R$" É NÃO SEPARÁVEL (U+00A0), e não o comum.
   *
   * Quem o põe é o `Intl.NumberFormat`, de propósito: é o que impede o
   * navegador de quebrar a linha entre o símbolo e o número. Comparar com
   * espaço comum reprova sem defeito nenhum — foi o que a primeira versão
   * desta trava fez.
   *
   * ⚠️ E o ESCAPE no regex não é preciosismo: colar o caractere de verdade
   * aqui acende o `no-irregular-whitespace` do ESLint, que reprova o lint com
   * `--max-warnings 0` — e foi o que a segunda versão fez. Caractere invisível
   * em código-fonte é armadilha duas vezes: para o lint e para quem edita.
   */
  const semNbsp = (s: string) => s.replace(/\u00A0/g, " ");

  it("formata centavos em reais", () => {
    expect(semNbsp(money(85))).toBe("R$ 0,85");
    expect(semNbsp(money(4_000_000))).toBe("R$ 40.000,00");
    expect(semNbsp(money(0))).toBe("R$ 0,00");
  });
});
