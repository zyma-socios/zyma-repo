import { describe, expect, it } from "vitest";
import type { AnamneseQuestion } from "@repo/contracts";
import { composeAnamnese, mergeIntoStructured } from "./anamnese";

const q = (p: Partial<AnamneseQuestion> & { id: string }): AnamneseQuestion => ({
  label: "Pergunta",
  type: "TEXTO",
  target: "queixaPrincipal",
  ...p,
});

describe("composeAnamnese", () => {
  it("monta 'Pergunta: resposta' no campo alvo", () => {
    const r = composeAnamnese(
      [q({ id: "a", label: "O que trouxe você hoje?", target: "queixaPrincipal" })],
      { a: "Dor de cabeça há 3 dias" },
    );
    expect(r.fields.queixaPrincipal).toBe("O que trouxe você hoje?: Dor de cabeça há 3 dias");
    expect(r.answered).toBe(1);
  });

  it("resposta vazia ou só espaço NÃO vira linha", () => {
    /*
     * "Tem alergia: " no prontuário é pior que campo ausente — parece que foi
     * perguntado e a resposta era nada.
     */
    const r = composeAnamnese(
      [q({ id: "a" }), q({ id: "b", target: "antecedentes" })],
      { a: "   ", b: "" },
    );
    expect(r.fields).toEqual({});
    expect(r.answered).toBe(0);
  });

  it("várias perguntas no mesmo campo viram linhas na ordem do modelo", () => {
    const r = composeAnamnese(
      [
        q({ id: "1", label: "Há quanto tempo?", target: "historiaDoencaAtual" }),
        q({ id: "2", label: "Piorou?", target: "historiaDoencaAtual" }),
      ],
      { "2": "Piorou", "1": "3 dias" },
    );
    // A ordem é a das PERGUNTAS, não a das respostas.
    expect(r.fields.historiaDoencaAtual).toBe("Há quanto tempo?: 3 dias\nPiorou?: Piorou");
  });

  it("campo de lista recebe um item por resposta, SEM o rótulo", () => {
    // O rótulo faz sentido num parágrafo; numa lista com marcador, não.
    const r = composeAnamnese(
      [
        q({ id: "m", label: "Usa medicação contínua?", target: "medicacoesEmUso" }),
        q({ id: "al", label: "Tem alergia?", target: "alergias" }),
      ],
      { m: "Losartana 50mg", al: "Dipirona" },
    );
    expect(r.fields.medicacoesEmUso).toEqual(["Losartana 50mg"]);
    expect(r.fields.alergias).toEqual(["Dipirona"]);
  });

  it("unidade entra junto do valor", () => {
    const r = composeAnamnese(
      [q({ id: "p", label: "Peso", type: "NUMERO", unit: "kg", target: "sinaisVitais" })],
      { p: "78" },
    );
    expect(r.fields.sinaisVitais).toBe("Peso: 78 kg");
  });

  it("pergunta sem resposta e resposta sem pergunta são ignoradas", () => {
    // O modelo pode ter sido editado entre abrir o formulário e enviar.
    const r = composeAnamnese([q({ id: "existe" })], {
      fantasma: "resposta de pergunta que não existe mais",
    });
    expect(r.fields).toEqual({});
    expect(r.answered).toBe(0);
  });
});

describe("mergeIntoStructured — acrescenta, nunca sobrescreve", () => {
  it("texto existente é preservado e o novo entra embaixo", () => {
    const out = mergeIntoStructured(
      { queixaPrincipal: "Já escrito pelo médico" },
      { queixaPrincipal: "Pergunta: resposta" },
    );
    expect(out.queixaPrincipal).toBe("Já escrito pelo médico\nPergunta: resposta");
  });

  it("campo vazio recebe só o novo, sem quebra de linha sobrando", () => {
    const out = mergeIntoStructured({ queixaPrincipal: "  " }, { queixaPrincipal: "X" });
    expect(out.queixaPrincipal).toBe("X");
  });

  it("lista concatena sem duplicar item idêntico", () => {
    // Reaplicar a anamnese não pode dobrar a lista de medicações.
    const out = mergeIntoStructured(
      { medicacoesEmUso: ["Losartana 50mg"] },
      { medicacoesEmUso: ["Losartana 50mg", "AAS 100mg"] },
    );
    expect(out.medicacoesEmUso).toEqual(["Losartana 50mg", "AAS 100mg"]);
  });

  it("campos que a anamnese não toca ficam intactos", () => {
    const out = mergeIntoStructured(
      { conduta: "Repouso", prescricoes: ["Dipirona"] },
      { queixaPrincipal: "Dor" },
    );
    expect(out.conduta).toBe("Repouso");
    expect(out.prescricoes).toEqual(["Dipirona"]);
  });

  it("não muta o objeto original", () => {
    const original = { queixaPrincipal: "A" };
    mergeIntoStructured(original, { queixaPrincipal: "B" });
    expect(original.queixaPrincipal).toBe("A");
  });
});
