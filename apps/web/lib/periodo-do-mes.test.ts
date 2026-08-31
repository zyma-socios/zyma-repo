// @vitest-environment node
import { describe, expect, it } from "vitest";
import { mesInteiro, nomeDoMes, ultimoDiaDoMes } from "./periodo-do-mes";

/**
 * O RECORTE DE MÊS DO BOTÃO DO FINANCEIRO (Sprint 6).
 *
 * ☠️ O QUE ESTE ARQUIVO PROTEGE É UMA DISCORDÂNCIA SILENCIOSA. Se `mesInteiro`
 * devolver um mês para um intervalo que não é aquele mês, a assistente explica
 * uma janela e o cartão ao lado mostra outra, com as duas frases verdadeiras
 * separadamente. Ninguém vê erro nenhum.
 *
 * ⚠️ OS ESPERADOS NÃO SAEM DA MESMA CONTA QUE O CÓDIGO FAZ. Os dias finais
 * abaixo estão escritos à mão a partir do calendário, não derivados de `Date`
 * — fixture que reusa a suposição do código concorda com o defeito.
 */

describe("mesInteiro", () => {
  it("o mês fechado devolve `YYYY-MM`", () => {
    expect(mesInteiro("2026-08-01", "2026-08-31")).toBe("2026-08");
    expect(mesInteiro("2026-04-01", "2026-04-30")).toBe("2026-04");
  });

  it("☠️ fevereiro comum termina em 28 e o bissexto em 29", () => {
    /* 2026 não é bissexto; 2024 é. Um `28` fixo aprovaria o ano errado, e um
       `29` fixo reprovaria o ano certo. */
    expect(mesInteiro("2026-02-01", "2026-02-28")).toBe("2026-02");
    expect(mesInteiro("2026-02-01", "2026-02-29")).toBeNull();
    expect(mesInteiro("2024-02-01", "2024-02-29")).toBe("2024-02");
    expect(mesInteiro("2024-02-01", "2024-02-28")).toBeNull();
  });

  it("☠️ 2000 é bissexto e 1900 não é — a regra dos séculos", () => {
    expect(ultimoDiaDoMes(2000, 2)).toBe(29);
    expect(ultimoDiaDoMes(1900, 2)).toBe(28);
    expect(ultimoDiaDoMes(2100, 2)).toBe(28);
  });

  it("☠️ intervalo que ATRAVESSA a virada é `null` — o caso que o helper existe para pegar", () => {
    /*
     * O atalho `deISO.slice(0, 7)` devolveria "2026-07" aqui, e a assistente
     * explicaria julho INTEIRO enquanto o cartão mostra 15/07 a 15/08.
     */
    expect(mesInteiro("2026-07-15", "2026-08-15")).toBeNull();
    expect(mesInteiro("2026-07-01", "2026-08-31")).toBeNull();
  });

  it("mês PARCIAL também é `null`, mesmo sem atravessar nada", () => {
    expect(mesInteiro("2026-08-01", "2026-08-15")).toBeNull();
    expect(mesInteiro("2026-08-05", "2026-08-31")).toBeNull();
    /* Um dia só: o caso em que "começa e termina no mesmo mês" é verdade e
       mesmo assim não é o mês. */
    expect(mesInteiro("2026-08-10", "2026-08-10")).toBeNull();
  });

  it("entrada malformada é `null`, nunca uma exceção", () => {
    /* Vem de `searchParams` no fim das contas: o que chega aqui pode ser
       qualquer coisa que alguém digitou na URL. */
    for (const [de, ate] of [
      ["", ""],
      ["2026-08", "2026-08"],
      ["2026-13-01", "2026-13-31"],
      ["2026-08-00", "2026-08-31"],
      ["2026-08-01", "2026-08-32"],
      ["ontem", "hoje"],
    ]) {
      expect(mesInteiro(de as string, ate as string), `${de}..${ate}`).toBeNull();
    }
  });
});

describe("nomeDoMes", () => {
  it("devolve o mês por extenso, em minúscula, para caber na frase", () => {
    expect(nomeDoMes("2026-08")).toBe("agosto");
    expect(nomeDoMes("2026-01")).toBe("janeiro");
    expect(nomeDoMes("2026-12")).toBe("dezembro");
  });

  it("☠️ março leva cedilha — o rótulo vai para leitor de tela", () => {
    expect(nomeDoMes("2026-03")).toBe("março");
  });

  it("mês fora da faixa devolve a entrada, sem quebrar o rótulo", () => {
    expect(nomeDoMes("2026-99")).toBe("2026-99");
  });
});
