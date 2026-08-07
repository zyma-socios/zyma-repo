import { describe, expect, it } from "vitest";
import {
  buildSearchKey,
  normalizeText,
  onlyDigits,
  searchTermVariants,
} from "../src/search-key";

/**
 * A régua de normalização da busca (D58, sprint 7, feature 7.1).
 *
 * Sem banco e sem `RUN_DB_TESTS`: o módulo é puro justamente para que a regra
 * que decide se "clinica" acha "Clínica" possa ser lida e executada em um
 * segundo. O B48 existiu porque essa regra morava implícita num `ILIKE`.
 */
describe("normalizeText", () => {
  it("tira acento de todas as formas que aparecem em nome de clínica", () => {
    expect(normalizeText("Clínica")).toBe("clinica");
    expect(normalizeText("Açucena")).toBe("acucena");
    expect(normalizeText("Órion")).toBe("orion");
    expect(normalizeText("Ilha Verde")).toBe("ilha verde");
    expect(normalizeText("São Lucas")).toBe("sao lucas");
    expect(normalizeText("Coração")).toBe("coracao");
    expect(normalizeText("Ipê")).toBe("ipe");
  });

  it("colapsa espaço para o cadastro torto casar com a busca certa", () => {
    // "Clínica  Aurora" com dois espaços é erro de digitação no cadastro, e
    // quem busca digita um espaço só.
    expect(normalizeText("Clínica  Aurora")).toBe("clinica aurora");
    expect(normalizeText("  Aurora  ")).toBe("aurora");
    expect(normalizeText("Aurora\tSaúde")).toBe("aurora saude");
  });

  it("é idempotente — normalizar duas vezes dá o mesmo", () => {
    const uma = normalizeText("Clínica São José");
    expect(normalizeText(uma)).toBe(uma);
  });
});

describe("onlyDigits", () => {
  it("reduz o CNPJ à forma que a chave guarda", () => {
    expect(onlyDigits("11.222.333/0001-55")).toBe("11222333000155");
    expect(onlyDigits("11222333000155")).toBe("11222333000155");
    expect(onlyDigits("")).toBe("");
  });
});

describe("buildSearchKey", () => {
  it("monta nome, slug e CNPJ com tratamento PRÓPRIO de cada parte", () => {
    expect(
      buildSearchKey({
        name: "Clínica Açucena",
        slug: "qa-clinica-acucena-7",
        cnpj: "10.007.777/0001-17",
      }),
    ).toBe("clinica acucena qa-clinica-acucena-7 10007777000117");
  });

  it("NÃO deixa o filtro de dígitos comer o nome", () => {
    // O erro que a SPEC chama pelo nome: aplicar `onlyDigits` na string inteira
    // apagaria "clinica aurora" e sobraria só o CNPJ — a busca por texto
    // pararia de funcionar por completo, sem nenhum sintoma além de "não acha".
    const chave = buildSearchKey({
      name: "Clínica Aurora",
      slug: "aurora",
      cnpj: "11.222.333/0001-55",
    });
    expect(chave).toContain("clinica aurora");
    expect(chave).toContain("11222333000155");
  });

  it("nome com número sobrevive inteiro", () => {
    expect(buildSearchKey({ name: "Clínica 24h São Paulo", slug: "c24h", cnpj: null })).toBe(
      "clinica 24h sao paulo c24h",
    );
  });

  it("campo nulo some sem deixar 'null' nem espaço duplo", () => {
    const chave = buildSearchKey({ name: "Clínica Sem CNPJ", slug: "sem-cnpj", cnpj: null });
    expect(chave).toBe("clinica sem cnpj sem-cnpj");
    expect(chave).not.toContain("null");
    expect(chave).not.toContain("  ");
  });

  it("todos os campos vazios dá string vazia, não lixo", () => {
    expect(buildSearchKey({})).toBe("");
    expect(buildSearchKey({ name: null, slug: null, cnpj: null })).toBe("");
  });
});

describe("searchTermVariants", () => {
  it("com e sem acento produzem a MESMA comparação — é o B48(a)", () => {
    expect(searchTermVariants("clinica")).toEqual(searchTermVariants("clínica"));
    expect(searchTermVariants("CLÍNICA")).toEqual(["clinica"]);
  });

  it("CNPJ pontuado ganha a variante só-dígitos — é o B48(b)", () => {
    expect(searchTermVariants("11.222.333/0001-55")).toEqual([
      "11.222.333/0001-55",
      "11222333000155",
    ]);
    // Digitado sem pontuação já é a própria chave: uma variante só, sem
    // duplicata inútil na cláusula.
    expect(searchTermVariants("11222333000155")).toEqual(["11222333000155"]);
    // Pedaço de CNPJ também vale — o operador cola o final do documento.
    expect(searchTermVariants("0001-55")).toEqual(["0001-55", "000155"]);
  });

  it("termo com número que NÃO é CNPJ não ganha variante de dígitos", () => {
    // Se ganhasse, buscar "Clínica 24h" passaria a comparar também por "24" e
    // traria toda clínica com 24 em qualquer lugar da chave. Corrigir o CNPJ não
    // pode custar uma busca por nome mais burra.
    expect(searchTermVariants("Clínica 24h")).toEqual(["clinica 24h"]);
    expect(searchTermVariants("unidade 2")).toEqual(["unidade 2"]);
  });

  it("só espaço vira ausência de busca", () => {
    // Virar `contains: ""` seria uma busca que casa com a base inteira.
    expect(searchTermVariants("")).toEqual([]);
    expect(searchTermVariants("   ")).toEqual([]);
    expect(searchTermVariants("\t\n")).toEqual([]);
  });

  it("pontuação sozinha continua sendo busca — e é o que faz `?q=%` dar zero", () => {
    /*
     * A SPEC se contradiz neste ponto e o acceptance criterion venceu: o caso
     * alternativo manda tratar "só pontuação" como ausência de busca, mas o
     * critério manda `?q=%` devolver ZERO. Como `%` é pontuação, as duas regras
     * não cabem juntas — e transformar `%` em ausência de busca devolveria a
     * base inteira, que é o defeito que o sprint 1 corrigiu.
     */
    expect(searchTermVariants("%")).toEqual(["%"]);
    expect(searchTermVariants("...")).toEqual(["..."]);
    expect(searchTermVariants("---")).toEqual(["---"]);
  });

  it("pontuação NÃO é removida do termo — o slug depende do hífen", () => {
    expect(searchTermVariants("qa-clinica-acucena")).toEqual(["qa-clinica-acucena"]);
  });

  it("o curinga do LIKE atravessa intacto — quem escapa é quem compara", () => {
    // A normalização não pode neutralizar `%`/`_` por conta própria: o escape é
    // responsabilidade do `escapeLikeWildcards` no admin, e ter DOIS lugares
    // fazendo a mesma coisa é como um deles para de fazer.
    expect(searchTermVariants("%")).toEqual(["%"]);
    expect(searchTermVariants("a_c")).toEqual(["a_c"]);
  });
});
