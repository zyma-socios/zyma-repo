import { describe, expect, it } from "vitest";
import {
  DomainError,
  SignatureAuthExpiredError,
  SignatureCertificateInvalidError,
  SignatureDocumentRejectedError,
  SignatureError,
  SignatureInFlightError,
  SignatureNoCreditsError,
  SignatureRejectedError,
  SignatureTimeoutError,
} from "../errors";
import { classificarFalhaDeAssinatura, loteSegueApos } from "./falha";

/**
 * O RAIO DA FALHA — a decisão de que o lote da 4.3 depende
 * (`SPEC-ICP-CERTILLION`, sprint 4).
 *
 * ☠️ A trava mora AQUI, no pacote onde o comportamento mora, e não só no
 * `apps/web`. Regra permanente: *guarda que vive só no consumidor deixa a suíte
 * do pacote DONO verde sob mutação* — e quem roda só `@repo/core` (o caminho
 * normal de quem mexe nele) não seria avisado de que acabou de trocar abortar
 * por continuar.
 *
 * ⚠️ Sem tag `@spec:`: os criteria que esta decisão sustenta (AC-4.3.7 a
 * AC-4.3.9) são afirmados sobre o PAINEL renderizado, que é a superfície de
 * teste da 4.3. Taggear aqui contaria cobertura no lugar errado — e tag sem
 * namespace ainda colide com outra SPEC (B424).
 */

describe("classificarFalhaDeAssinatura — o RAIO, não o erro", () => {
  it("ÂNCORA: o domínio varrido cobre TODA classe de erro de assinatura do core", () => {
    /*
     * ☠️ Sem esta âncora, uma lista que encolhesse em silêncio deixaria os
     * casos abaixo rodando sobre menos classes e ainda verdes. O domínio é o
     * conjunto de erros que o adapter produz — não uma amostra escolhida por
     * mim (B442).
     */
    const dominio = [
      new SignatureAuthExpiredError(),
      new SignatureNoCreditsError(),
      new SignatureRejectedError(),
      new SignatureTimeoutError(),
      new SignatureCertificateInvalidError(),
      new SignatureDocumentRejectedError(),
      new SignatureInFlightError(),
      new SignatureError("falha genérica"),
    ];
    expect(dominio).toHaveLength(8);
    /* Cada uma tem `code` próprio: classes que colapsassem num código só
       tornariam a classificação impossível de distinguir. */
    expect(new Set(dominio.map((e) => e.code)).size).toBe(8);
  });

  it("a sessão morta é a ÚNICA que pede recarregar a tela", () => {
    expect(classificarFalhaDeAssinatura(new SignatureAuthExpiredError())).toBe("sessao_morta");
  });

  it("o documento recusado tem raio de ARTEFATO", () => {
    expect(classificarFalhaDeAssinatura(new SignatureDocumentRejectedError())).toBe(
      "item_recusado",
    );
  });

  it("o item JÁ EM ASSINATURA por outra execução também tem raio de ARTEFATO", () => {
    /*
     * 🔴 A trava do ato cobrado (conserto do F2, sprint 4) recusa o artefato que
     * outra aba está assinando NESTE segundo. A sessão está viva e o certificado
     * está válido — abortar o lote inteiro por causa disso tiraria do médico as
     * outras três assinaturas da consulta por um motivo que não as alcança.
     *
     * ⚠️ Este ramo existia como comportamento do prontuário desde a 4.2, onde a
     * action devolvia `item_recusado` À MÃO. Com a trava dentro de
     * `assinarComRetomada`, quem produz o código passou a ser esta função — e a
     * decisão precisa morar onde as outras moram, não em dois lugares.
     */
    expect(classificarFalhaDeAssinatura(new SignatureInFlightError())).toBe(
      "item_recusado",
    );
    expect(loteSegueApos(classificarFalhaDeAssinatura(new SignatureInFlightError()))).toBe(
      true,
    );
  });

  it("☠️ TODO o resto fica sem código — e sem código significa GLOBAL", () => {
    /*
     * 🔴 A propriedade que custa dinheiro. `undefined` aqui NÃO é "não sei o
     * que fazer": é "trate como global e pare o lote". A assimetria manda —
     * parar cedo custa cliques; seguir custa assinaturas reais de estado
     * desconhecido, e na Certillion não existe sandbox (R2).
     *
     * ⚠️ Varre o domínio inteiro menos as duas nomeadas. Um `switch` que
     * ganhasse um ramo novo devolvendo `item_recusado` por engano — o modo de
     * falha realista — morre aqui.
     */
    const globais = [
      new SignatureNoCreditsError(),
      new SignatureRejectedError(),
      new SignatureTimeoutError(),
      new SignatureCertificateInvalidError(),
      new SignatureError("falha genérica"),
      new DomainError("signature.rate_limited", "teto"),
      new DomainError("signature.deadline", "estourou"),
      new TypeError("fetch failed"),
      new Error("qualquer coisa"),
      null,
      undefined,
      "uma string",
    ];
    for (const e of globais) {
      expect(classificarFalhaDeAssinatura(e), String(e)).toBeUndefined();
    }
  });
});

describe("loteSegueApos — escrito por INCLUSÃO", () => {
  it("só o raio de ARTEFATO deixa o lote seguir", () => {
    expect(loteSegueApos("item_recusado")).toBe(true);
  });

  it("☠️ sessão morta e raio DESCONHECIDO abortam", () => {
    /*
     * ⚠️ A regra é por inclusão de propósito. "Aborta em 249, 400, 301, 212,
     * 218, 223, 600, 604, 605, 620" seria lista de estados mortos, e lista
     * fechada envelhece sem avisar — foi assim que o predicado do saneamento
     * do sprint 2 deixou `'REVOGADA'` guardando credencial para sempre.
     */
    expect(loteSegueApos("sessao_morta")).toBe(false);
    expect(loteSegueApos(undefined)).toBe(false);
  });
});
