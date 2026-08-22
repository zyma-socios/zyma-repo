import { describe, expect, it } from "vitest";
import { ehContextoEstourado } from "./contexto-estourado";

/**
 * A classificação do `P6` (Sprint 4). O que estes casos seguram:
 *
 * 1. as frases REAIS dos dois provedores são reconhecidas;
 * 2. um 400 que NÃO é de contexto continua não sendo — porque classificar
 *    errado faria a queda automática (D128) desistir de um provedor que estava
 *    só com um schema errado;
 * 3. nada aqui guarda ou devolve o texto examinado.
 */

describe("ehContextoEstourado — as frases que os provedores mandam", () => {
  it("@spec:P6 reconhece o 400 de contexto da Anthropic", () => {
    expect(
      ehContextoEstourado("prompt is too long: 250000 tokens > 200000 maximum"),
    ).toBe(true);
  });

  it("@spec:P6 reconhece o 400 de contexto do Gemini", () => {
    // A frase medida no gate do sprint 1, que virou o P6.
    expect(
      ehContextoEstourado(
        "The input token count (1048577) exceeds the maximum number of tokens allowed (1048576).",
      ),
    ).toBe(true);
  });

  it("@spec:P6 reconhece as variantes de 'context length/window'", () => {
    expect(ehContextoEstourado("This model's maximum context length is 8192 tokens")).toBe(
      false,
    ); // só o teto declarado, sem dizer que estourou
    expect(ehContextoEstourado("context length exceeded for this request")).toBe(true);
    expect(ehContextoEstourado("request is larger than the context window")).toBe(true);
  });
});

describe("ehContextoEstourado — o que NÃO pode ser classificado", () => {
  /*
   * ☠️ ESTE BLOCO É O QUE VALE. Um teste que só provasse os positivos estaria
   * satisfeito por `() => true`, e um classificador que responde sempre `true`
   * é pior que nenhum: ele faria a D128 tratar todo 400 como "não adianta
   * tentar", desistindo de provedor que estava só com um campo errado.
   */
  it("@spec:P6 um 400 de schema NÃO é contexto estourado", () => {
    expect(
      ehContextoEstourado(
        "Invalid JSON payload received. Unknown name \"tolls\" at 'tools[0]': Cannot find field.",
      ),
    ).toBe(false);
  });

  it("@spec:P6 teto de SAÍDA não é teto de entrada", () => {
    // `max_tokens` estourado é outra coisa, e retentar com menos saída resolve.
    expect(ehContextoEstourado("max_tokens: 8192 > 4096, which is the maximum")).toBe(false);
  });

  it("@spec:P6 excesso de CHAMADAS não é excesso de contexto", () => {
    // Isto é `rate_limited`, e ele TEM de ser retentado — a classificação
    // oposta faria o produto desistir de uma falha que passa sozinha.
    expect(ehContextoEstourado("You exceeded your current quota, please check your plan")).toBe(
      false,
    );
    expect(ehContextoEstourado("Number of requests exceeds the limit")).toBe(false);
  });

  it("@spec:P6 imagem grande demais não é contexto estourado", () => {
    expect(ehContextoEstourado("Image exceeds the maximum size of 5 MB")).toBe(false);
  });

  it("@spec:P6 ausente, vazio e nulo são `false`, não exceção", () => {
    // O tradutor de erro chama isto no caminho de FALHA. Estourar aqui trocaria
    // um erro de provedor por um erro nosso, no pior momento possível.
    expect(ehContextoEstourado(null)).toBe(false);
    expect(ehContextoEstourado(undefined)).toBe(false);
    expect(ehContextoEstourado("")).toBe(false);
  });

  it("@spec:P6 uma frase com o nome de um paciente não vira positivo por acaso", () => {
    // Guarda contra padrão frouxo: o corpo do erro do Google ECOA o payload, e
    // o payload carrega nome. Se o padrão casasse texto livre, todo 400 de
    // schema com dado de paciente dentro viraria "contexto estourado".
    expect(
      ehContextoEstourado(
        "Invalid value at 'contents[0].parts[0].text': Maria Aparecida da Silva, CPF 000",
      ),
    ).toBe(false);
  });
});
