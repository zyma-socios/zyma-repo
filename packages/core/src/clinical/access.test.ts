import { describe, expect, it } from "vitest";
import {
  CLINICAL_ACCESS_METADATA_ONLY,
  clinicalAccessFromRole,
  clinicalAccessGrantedBy,
  clinicalFieldsPresent,
  splitClinical,
} from "./access";

/**
 * Testes POR SUPERFÍCIE da regra de `docs/REGRA-ACESSO-DADO-CLINICO.md`.
 *
 * A pergunta que cada um responde é a mesma que a revisão faria olhando o
 * payload no DevTools: *sobrou conteúdo clínico aqui?*
 */

/** O que o servidor montaria para a ficha do paciente / revisão. */
const METADADO = {
  id: "draft_1",
  appointmentId: "appt_1",
  state: "APROVADO",
  updatedAt: new Date("2026-07-24T10:00:00Z"),
};

const CONTEUDO = {
  transcript: "Paciente relata dor de cabeça há três dias.",
  structured: {
    queixaPrincipal: "Cefaleia",
    hipotesesDiagnosticas: ["Enxaqueca"],
    conduta: "Repouso",
  },
  editedFields: ["conduta"],
};

describe("quem pode ler conteúdo clínico", () => {
  it("MEDICO recebe o conteúdo", () => {
    expect(clinicalAccessFromRole("MEDICO").canReadContent).toBe(true);
  });

  it("SECRETARIA NÃO recebe — é o vazamento do Épico 14", () => {
    expect(clinicalAccessFromRole("SECRETARIA").canReadContent).toBe(false);
  });

  it("ADMIN puro NÃO recebe — gestor não lê prontuário (decisão de 21/07)", () => {
    expect(clinicalAccessFromRole("ADMIN").canReadContent).toBe(false);
  });

  it("ADMIN,MEDICO recebe: quem acumula os papéis atende", () => {
    expect(clinicalAccessFromRole("ADMIN,MEDICO").canReadContent).toBe(true);
  });

  it("papel desconhecido ou vazio é NEGADO (fail-closed)", () => {
    // A resposta para "não sei quem é" tem que ser não. Um `if (papel && ...)`
    // devolveria acesso aqui — foi o bug fail-open do Épico 30.
    for (const papel of ["", "  ", "VISITANTE", "medico"]) {
      expect(clinicalAccessFromRole(papel).canReadContent).toBe(false);
    }
  });
});

describe("payload por superfície", () => {
  it("com read_content: o conteúdo chega inteiro", () => {
    const payload = splitClinical(METADADO, CONTEUDO, clinicalAccessFromRole("MEDICO"));
    expect(payload.content).not.toBeNull();
    expect(payload.content?.transcript).toContain("dor de cabeça");
    expect(payload.id).toBe("draft_1");
  });

  it("só com read_metadata: metadado sim, conteúdo NENHUM no payload", () => {
    /*
     * O teste que importa: não basta a tela esconder. Se o campo veio no
     * payload, vazou — o DevTools mostra. Por isso a asserção varre o objeto
     * INTEIRO, incluindo o que estiver aninhado.
     */
    const payload = splitClinical(
      METADADO,
      CONTEUDO,
      clinicalAccessFromRole("SECRETARIA"),
    );

    expect(payload.content).toBeNull();
    expect(clinicalFieldsPresent(payload)).toEqual([]);

    // E o metadado continua chegando — a tela não fica quebrada, fica sem o
    // que aquele papel não pode ver.
    expect(payload.id).toBe("draft_1");
    expect(payload.state).toBe("APROVADO");
    expect(payload.appointmentId).toBe("appt_1");
  });

  it("o varredor acha campo clínico ANINHADO — senão o teste passaria à toa", () => {
    // Se `clinicalFieldsPresent` só olhasse o primeiro nível, o teste acima
    // passaria mesmo com `structured` escondido dentro de outro objeto.
    expect(clinicalFieldsPresent({ a: { b: { queixaPrincipal: "Cefaleia" } } })).toEqual([
      "queixaPrincipal",
    ]);
    expect(clinicalFieldsPresent({ lista: [{ transcript: "x" }] })).toEqual(["transcript"]);
  });

  it("campo clínico com valor null não conta como vazamento", () => {
    // `content: null` é justamente o estado NEGADO. Contá-lo como presença
    // faria o teste acusar o comportamento correto.
    expect(clinicalFieldsPresent({ content: null, structured: null })).toEqual([]);
  });
});

describe("concessão por gate próprio", () => {
  it("libera e registra o motivo", () => {
    const a = clinicalAccessGrantedBy("link do paciente: token + 2º fator");
    expect(a.canReadContent).toBe(true);
    expect(a.reason).toMatch(/token/);
  });

  it("metadata-only é sempre negado, qualquer que seja o papel", () => {
    expect(CLINICAL_ACCESS_METADATA_ONLY.canReadContent).toBe(false);
    const payload = splitClinical(METADADO, CONTEUDO, CLINICAL_ACCESS_METADATA_ONLY);
    expect(clinicalFieldsPresent(payload)).toEqual([]);
  });
});
