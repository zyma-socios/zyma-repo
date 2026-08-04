import { describe, expect, it } from "vitest";
import { escapeLikeWildcards } from "@/lib/like-escape";

/**
 * Regressão de um bug que só aparece contra o banco: o `contains` do Prisma
 * vira `ILIKE '%' || $1 || '%'` e não escapa curinga. Medido no banco de dev
 * com 27 clínicas: `?q=%` devolvia 27, `?q=_` devolvia 27, e `a%b` devolvia 6
 * linhas em que a sequência `a%b` não existe.
 */
describe("escapeLikeWildcards", () => {
  it("neutraliza os dois curingas do LIKE", () => {
    expect(escapeLikeWildcards("%")).toBe("\\%");
    expect(escapeLikeWildcards("_")).toBe("\\_");
    expect(escapeLikeWildcards("a%b_c")).toBe("a\\%b\\_c");
  });

  it("escapa a barra invertida ANTES dos curingas", () => {
    // Se a ordem invertesse, escaparíamos as barras que a própria função
    // acabou de inserir e o padrão sairia errado.
    expect(escapeLikeWildcards("\\")).toBe("\\\\");
    expect(escapeLikeWildcards("\\%")).toBe("\\\\\\%");
  });

  it("não mexe em termo comum", () => {
    expect(escapeLikeWildcards("Clínica Aurora")).toBe("Clínica Aurora");
    expect(escapeLikeWildcards("00.000.000/0001-00")).toBe("00.000.000/0001-00");
    // Aspas e ponto-e-vírgula não são especiais aqui: o valor vai por
    // parâmetro ligado, não por concatenação de SQL.
    expect(escapeLikeWildcards("'; DROP TABLE --")).toBe("'; DROP TABLE --");
  });
});
