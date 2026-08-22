import { describe, expect, it } from "vitest";
import { horariosCitados, horariosForaDoDado } from "./horarios";

/**
 * ☠️ A TRAVA DA B409 — a assistente inventa `9h30` sobre uma agenda de 9h.
 *
 * Três ocorrências medidas em três rodadas contra o provedor, sempre o mesmo
 * minuto, e o `10h` NUNCA virou `10h30`: o desvio é só no primeiro horário.
 *
 * ⚠️ Metade dos casos aqui é de FALSO POSITIVO, e é essa metade que protege o
 * aviso: uma marca que aparece em resposta certa ensina a pessoa a ignorá-la, e
 * aí ela deixa de proteger na única vez que importa.
 */
describe("horariosCitados", () => {
  it("reconhece as formas que as respostas reais usaram", () => {
    expect(horariosCitados("Maria às 9h e João às 10h")).toEqual(["09:00", "10:00"]);
    expect(horariosCitados("Maria às 9h30")).toEqual(["09:30"]);
    expect(horariosCitados("às 09:00 e 9:00")).toEqual(["09:00", "09:00"]);
    expect(horariosCitados("são 9 horas")).toEqual(["09:00"]);
  });

  it("☠️ hora acima de 23 é DURAÇÃO, não hora de parede", () => {
    expect(horariosCitados("funciona 24 horas, resposta em até 48 horas")).toEqual([]);
  });
});

describe("horariosForaDoDado", () => {
  /** O que o `resumo_da_agenda` devolve hoje, depois da B402/D134. */
  const DADO = JSON.stringify([
    { paciente: "Maria", inicio: "23/08/2026 09:00", status: "AGENDADO" },
    { paciente: "João", inicio: "23/08/2026 10:00", status: "AGENDADO" },
  ]);

  it("☠️ o caso REAL: semeado 09:00, ela escreveu 9h30", () => {
    const fora = horariosForaDoDado("Você tem 2 amanhã. Maria às 9h30 e João às 10h.", DADO);
    expect(fora).toEqual(["09:30"]);
  });

  it("a resposta CERTA passa limpa — sem isto o aviso apareceria sempre", () => {
    expect(horariosForaDoDado("Você tem 2 amanhã. Maria às 9h e João às 10h.", DADO)).toEqual([]);
  });

  it("resposta sem horário nenhum não acusa nada", () => {
    expect(horariosForaDoDado("Nenhuma consulta amanhã.", DADO)).toEqual([]);
  });

  it("a mesma invenção duas vezes é UM aviso", () => {
    expect(horariosForaDoDado("Maria às 9h30, e às 9h30 mesmo.", DADO)).toEqual(["09:30"]);
  });

  it("☠️ SEM dado com o que comparar, não acusa — e é deliberado", () => {
    /*
     * Numa resposta de ajuda ("atendemos das 8h às 18h") não houve leitura de
     * agenda. Marcar tudo como suspeito ensinaria a pessoa a ignorar a marca,
     * que é o pior desfecho possível de um aviso.
     */
    expect(horariosForaDoDado("Atendemos das 8h às 18h.", "")).toEqual([]);
    expect(horariosForaDoDado("Atendemos das 8h às 18h.", '{"total":3}')).toEqual([]);
  });

  it("o horário do DADO conta mesmo em outro formato", () => {
    /*
     * O dado sai como `"23/08/2026 09:00"` e a resposta diz `"9h"`. Os dois
     * normalizam para `09:00` — se não normalizassem, toda resposta correta
     * seria acusada, que é o falso positivo mais provável deste detector.
     */
    expect(horariosForaDoDado("A consulta é às 9h.", DADO)).toEqual([]);
  });
});
