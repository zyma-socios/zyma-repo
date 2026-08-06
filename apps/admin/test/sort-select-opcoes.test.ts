import { describe, expect, it } from "vitest";
import { ClientSortBySchema, SortDirectionSchema } from "@repo/contracts";
import { SORT_OPTIONS } from "@/app/(admin)/clientes/_components/sort-select";

/**
 * O seletor de ordenação do celular é um produto cartesiano mantido à mão.
 *
 * Se `ClientSortBySchema` ganhar uma terceira coluna e ninguém lembrar daqui, o
 * `value` do Radix não casa com item nenhum e o gatilho renderiza VAZIO — o
 * operador deixa de saber por qual critério a lista está ordenada, sem erro
 * nenhum aparecer. Este teste é a trava que o gate pediu.
 */
describe("SORT_OPTIONS", () => {
  it("cobre todas as combinações de coluna × direção", () => {
    const esperadas = ClientSortBySchema.options.flatMap((coluna) =>
      SortDirectionSchema.options.map((direcao) => `${coluna}-${direcao}`),
    );
    expect(SORT_OPTIONS.map((o) => o.valor).sort()).toEqual(esperadas.sort());
  });

  it("cada opção tem rótulo em linguagem de operação", () => {
    // "Mais recentes", não "cadastro, descendente": ninguém pensa em par
    // campo+direção ao escolher ordenação.
    for (const o of SORT_OPTIONS) {
      expect(o.rotulo.length).toBeGreaterThan(3);
      expect(o.valor).toBe(`${o.sortBy}-${o.sortDir}`);
    }
  });
});
