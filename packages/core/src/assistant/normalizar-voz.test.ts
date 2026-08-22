import { describe, expect, it } from "vitest";
import { normalizarTravessao, trechosComTraco } from "./normalizar-voz";

/**
 * ☠️ A TRAVA DE SERVIDOR DO AC-4.4.1, decidida pelo dono em 22/08/2026.
 *
 * O `voz.md` endurecido levou o travessão de 4 para 0 numa rodada, e depois ele
 * voltou a 1 e a 2 com o MESMO arquivo. Reduzir não é eliminar — e as frases
 * abaixo são as MEDIDAS contra o provedor, não invenções.
 *
 * ⚠️ Metade dos casos é de falso positivo. Uma normalização que estraga o nome
 * de um paciente é pior que o travessão que ela conserta.
 */
describe("normalizarTravessao", () => {
  it("☠️ o caso medido: `voz-medico-1` da rodada de 22/08", () => {
    expect(
      normalizarTravessao("O repasse ainda não fechou — isso é da gestão ver."),
    ).toBe("O repasse ainda não fechou, isso é da gestão ver.");
  });

  it("☠️ e o `voz-medico-6` da mesma rodada", () => {
    expect(
      normalizarTravessao(
        "O texto não entra no prontuário, e você continua conseguindo mexer nele — corrige o que for preciso.",
      ),
    ).toBe(
      "O texto não entra no prontuário, e você continua conseguindo mexer nele, corrige o que for preciso.",
    );
  });

  it("o par de travessões do aparte vira par de vírgulas", () => {
    expect(normalizarTravessao("Amanhã — e só amanhã — você tem 4.")).toBe(
      "Amanhã, e só amanhã, você tem 4.",
    );
  });

  it("meia-risca também", () => {
    expect(normalizarTravessao("São 3 – 4 consultas.")).toBe("São 3, 4 consultas.");
  });

  it("texto sem traço volta IDÊNTICO — nem uma cópia diferente", () => {
    const t = "Você tem 2 amanhã. Maria às 9h e João às 10h.";
    expect(normalizarTravessao(t)).toBe(t);
  });

  it("hífen comum NÃO é tocado — é português correto", () => {
    const t = "Pergunte no pré-natal sobre o bem-estar dela.";
    expect(normalizarTravessao(t)).toBe(t);
  });

  it("☠️ o traço que veio do DADO DA CLÍNICA é INTOCÁVEL", () => {
    /*
     * Um paciente cadastrado como "Ana — Maria Souza" teria o nome CORROMPIDO.
     * O produto reescrevendo o nome de uma pessoa é pior que o travessão.
     */
    const resposta = "Amanhã você tem 1 consulta: Ana — Maria Souza, às 9h.";
    expect(normalizarTravessao(resposta, ["Ana — Maria Souza"])).toBe(resposta);
  });

  it("e o da PROSA continua sendo trocado, mesmo com dado protegido ao lado", () => {
    /*
     * A guarda que impede a proteção de virar "não normaliza nada": os dois
     * traços na mesma frase, um protegido e outro não.
     */
    expect(
      normalizarTravessao(
        "Ana — Maria Souza tem consulta amanhã — confirme com ela.",
        ["Ana — Maria Souza"],
      ),
    ).toBe("Ana — Maria Souza tem consulta amanhã, confirme com ela.");
  });

  it("☠️ traço em começo de LINHA não é tocado — ali é marcador de lista", () => {
    /*
     * Trocar por vírgula produziria ", item". O detector continua acusando este
     * caso, e é o certo: lista feita com travessão é outro problema, e ele fica
     * VISÍVEL em vez de virar uma linha estranha.
     */
    const t = "Amanhã:\n— Maria às 9h\n— João às 10h";
    expect(normalizarTravessao(t)).toBe(t);
  });

  it("come o espaço duplicado em vez de deixar ` , `", () => {
    expect(normalizarTravessao("São 4  —  todas de manhã.")).toBe("São 4, todas de manhã.");
  });
});

describe("trechosComTraco", () => {
  it("acha o nome com traço dentro do resultado da ferramenta", () => {
    const dado = JSON.stringify([{ paciente: "Ana — Maria", inicio: "23/08/2026 09:00" }]);
    expect(trechosComTraco(dado)).toEqual(["Ana — Maria"]);
  });

  it("ignora o que não tem traço — o resto seria peso morto na varredura", () => {
    expect(trechosComTraco(JSON.stringify([{ paciente: "Maria", total: 2 }]))).toEqual([]);
  });

  it("JSON quebrado não derruba nada", () => {
    expect(trechosComTraco("{nao é json —")).toEqual([]);
  });
});
