import { describe, expect, it } from "vitest";
import type { StructuredProntuario } from "@repo/contracts";
import { mergeStructuredProntuarios } from "./merge-extraction";

/**
 * Concatenação das extrações por lote (SPEC-WEB-SITE 2.2). Um registro com mais
 * de 5 páginas roda em lotes; cada lote devolve um StructuredProntuario parcial
 * e a extração final é a junção.
 */
describe("mergeStructuredProntuarios", () => {
  it("lote único (PDF ou ≤5 imagens): devolve a própria extração", () => {
    const one: StructuredProntuario = { queixaPrincipal: "cefaleia" };
    expect(mergeStructuredProntuarios([one])).toEqual(one);
  });

  it("lista vazia devolve extração vazia válida", () => {
    expect(mergeStructuredProntuarios([])).toEqual({});
  });

  it("une campos de texto com linha em branco, preservando a ordem dos lotes", () => {
    const merged = mergeStructuredProntuarios([
      { queixaPrincipal: "Página 1: dor" },
      { queixaPrincipal: "Página 2: continuação" },
    ]);
    expect(merged.queixaPrincipal).toBe("Página 1: dor\n\nPágina 2: continuação");
  });

  it("concatena os campos de lista de todos os lotes", () => {
    const merged = mergeStructuredProntuarios([
      { prescricoes: ["Paracetamol 750mg"], alergias: ["Dipirona"] },
      { prescricoes: ["Losartana 50mg"], alergias: [] },
    ]);
    expect(merged.prescricoes).toEqual(["Paracetamol 750mg", "Losartana 50mg"]);
    expect(merged.alergias).toEqual(["Dipirona"]);
  });

  it("ignora campos ausentes/vazios em vez de gravar string vazia", () => {
    const merged = mergeStructuredProntuarios([
      { queixaPrincipal: "dor", conduta: "" },
      { historiaDoencaAtual: "3 dias" },
    ]);
    expect(merged.queixaPrincipal).toBe("dor");
    expect(merged.historiaDoencaAtual).toBe("3 dias");
    // `conduta: ""` não vira campo — nada a juntar.
    expect(merged).not.toHaveProperty("conduta");
  });

  it("descarta chave fantasma na borda (valida contra o schema dos 13 campos)", () => {
    const merged = mergeStructuredProntuarios([
      { queixaPrincipal: "dor" } as StructuredProntuario,
      { campoInexistente: "x" } as unknown as StructuredProntuario,
    ]);
    expect(merged).not.toHaveProperty("campoInexistente");
    expect(merged.queixaPrincipal).toBe("dor");
  });
});
