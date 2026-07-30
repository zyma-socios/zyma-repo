import { describe, expect, it } from "vitest";
import {
  CLINICAL_EXPORT_OMISSIONS,
  CLINICAL_EXPORT_SCHEMA_VERSION,
  type ClinicalExport,
} from "@repo/contracts";
import { toFhirBundle, type FhirResource } from "./bundle";

/**
 * Épico 27 — o serializador FHIR.
 *
 * O risco de um serializador é gerar estrutura errada **em silêncio**: nada
 * quebra, o arquivo sai, e só o consumidor do outro lado descobre. Por isso o
 * teste olha a forma do recurso, não só se a função retorna algo.
 */

function registro(over: Partial<ClinicalExport> = {}): ClinicalExport {
  return {
    schemaVersion: CLINICAL_EXPORT_SCHEMA_VERSION,
    exportedAt: "2026-07-22T10:00:00.000Z",
    clinic: { id: "org_1", name: "Clínica São João" },
    practitioners: [
      { resourceType: "Practitioner", id: "usr_1", name: "Dra. Ana", crm: "CRM/SP 123456" },
    ],
    patient: {
      resourceType: "Patient",
      id: "pat_1",
      name: "José Antônio",
      birthDate: "1980-03-14T00:00:00.000Z",
      phone: "11988887777",
      cpf: "12345678901",
      sex: "M",
      createdAt: "2026-01-01T00:00:00.000Z",
    },
    encounters: [
      {
        resourceType: "Encounter",
        id: "apt_1",
        startsAt: "2026-07-20T13:00:00.000Z",
        durationMin: 30,
        type: "CONSULTA",
        status: "CONCLUIDO",
        practitionerId: "usr_1",
        notes: null,
      },
    ],
    notes: [
      {
        resourceType: "ClinicalNote",
        id: "ent_1",
        signedAt: "2026-07-20T13:40:00.000Z",
        icpSignedAt: null,
        practitionerId: "usr_1",
        practitionerName: "Dra. Ana",
        contentHash: "abc123",
        content: { queixaPrincipal: "Cefaleia com PA < 120", conduta: "Repouso" },
        addenda: [
          {
            id: "add_1",
            text: "Onde se lê 10mg, leia-se 100mg. Correção de digitação.",
            createdAt: "2026-07-21T09:15:00.000Z",
            practitionerId: "usr_1",
            practitionerName: "Dra. Ana",
          },
        ],
      },
    ],
    documents: [
      {
        resourceType: "DocumentReference",
        id: "doc_1",
        kind: "ATESTADO",
        title: "Atestado de José",
        createdAt: "2026-07-20T14:00:00.000Z",
        signatureStatus: "NAO_ASSINADO",
        signedAt: null,
        file: "pacientes/jose-pat_1/documentos/atestado-doc_1.pdf",
      },
    ],
    importedRecords: [],
    consents: [
      {
        resourceType: "Consent",
        id: "con_1",
        termVersion: "2026-01",
        givenAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    omissions: CLINICAL_EXPORT_OMISSIONS,
    ...over,
  };
}

/** Fixture com dois registros importados: um de fotos (2 páginas) e um PDF. */
function comImportados(): ClinicalExport {
  return registro({
    importedRecords: [
      {
        resourceType: "ImportedRecord",
        id: "imp_1",
        origem: "importado",
        title: "Prontuário antigo Dr. Silva",
        sourceDate: "2019-05-02T00:00:00.000Z",
        pageCount: 2,
        mimeType: "image/jpeg",
        files: [
          {
            path: "pacientes/jose-pat_1/importados/prontuario-antigo-dr-silva-imp_1/pagina-01.jpg",
            contentType: "image/jpeg",
          },
          {
            path: "pacientes/jose-pat_1/importados/prontuario-antigo-dr-silva-imp_1/pagina-02.jpg",
            contentType: "image/jpeg",
          },
        ],
        extraction: { queixaPrincipal: "Dor lombar crônica" },
      },
      {
        resourceType: "ImportedRecord",
        id: "imp_2",
        origem: "importado",
        title: "Exame laboratorial",
        sourceDate: null,
        pageCount: 3,
        mimeType: "application/pdf",
        files: [
          {
            path: "pacientes/jose-pat_1/importados/exame-laboratorial-imp_2.pdf",
            contentType: "application/pdf",
          },
        ],
        extraction: null,
      },
    ],
  });
}

const achar = (b: ReturnType<typeof toFhirBundle>, tipo: string): FhirResource | undefined =>
  b.entry.find((e) => e.resource.resourceType === tipo)?.resource;

describe("toFhirBundle — forma do Bundle", () => {
  it("é um Bundle collection com timestamp do export", () => {
    const b = toFhirBundle(registro());
    expect(b.resourceType).toBe("Bundle");
    expect(b.type).toBe("collection");
    expect(b.timestamp).toBe("2026-07-22T10:00:00.000Z");
  });

  it("traz os seis tipos de recurso que o épico exige", () => {
    const tipos = new Set(toFhirBundle(registro()).entry.map((e) => e.resource.resourceType));
    for (const esperado of [
      "Organization",
      "Patient",
      "Practitioner",
      "Encounter",
      "Composition",
      "DocumentReference",
      "Consent",
    ]) {
      expect(tipos).toContain(esperado);
    }
  });

  it("todo fullUrl casa com o recurso, e toda referência aponta para recurso existente", () => {
    /*
     * Referência quebrada é o defeito clássico de bundle: o arquivo é válido
     * como JSON, o consumidor abre, e metade dos links não resolve.
     *
     * ⚠️ A fixture usa `usr_2` como médico da consulta e `usr_1` como autor da
     * nota, DE PROPÓSITO. Antes os dois eram `usr_1` e este teste passava à
     * toa — a revisão de segurança do Épico 27 apontou que ele verificava uma
     * invariante que a própria fixture tornava impossível de violar. Com ids
     * distintos, ele só passa se o motor incluir os DOIS profissionais.
     */
    const b = toFhirBundle(
      registro({
        practitioners: [
          { resourceType: "Practitioner", id: "usr_1", name: "Dra. Ana", crm: "CRM/SP 123456" },
          { resourceType: "Practitioner", id: "usr_2", name: "Dr. Bruno", crm: null },
        ],
        encounters: [{ ...registro().encounters[0]!, practitionerId: "usr_2" }],
      }),
    );
    const existentes = new Set(b.entry.map((e) => `${e.resource.resourceType}/${e.resource.id}`));
    for (const entrada of b.entry) {
      expect(entrada.fullUrl).toBe(`${entrada.resource.resourceType}/${entrada.resource.id}`);
    }
    const referencias: string[] = [];
    JSON.stringify(b, (chave, valor) => {
      if (chave === "reference" && typeof valor === "string") referencias.push(valor);
      return valor;
    });
    expect(referencias.length).toBeGreaterThan(0);
    for (const ref of referencias) expect(existentes).toContain(ref);
  });
});

describe("mapeamento de campos", () => {
  it("Patient leva CPF com o OID nacional e sexo no value set do FHIR", () => {
    const p = achar(toFhirBundle(registro()), "Patient")!;
    const ids = p.identifier as { system: string; value: string }[];
    expect(ids.find((i) => i.system === "urn:oid:2.16.840.1.113883.13.237")?.value).toBe(
      "12345678901",
    );
    expect(p.gender).toBe("male");
    // birthDate no FHIR é data, não instante.
    expect(p.birthDate).toBe("1980-03-14");
  });

  it("sexo desconhecido não vira chute", () => {
    const b = toFhirBundle(registro({ patient: { ...registro().patient, sex: null } }));
    expect(achar(b, "Patient")!.gender).toBe("unknown");
  });

  it("Practitioner carrega o CRM", () => {
    const pr = achar(toFhirBundle(registro()), "Practitioner")!;
    expect((pr.identifier as { value: string }[])[0]!.value).toBe("CRM/SP 123456");
  });

  it("Practitioner sem CRM não inventa identificador", () => {
    const b = toFhirBundle(
      registro({
        practitioners: [
          { resourceType: "Practitioner", id: "usr_1", name: "Dr. Sem CRM", crm: null },
        ],
      }),
    );
    expect(achar(b, "Practitioner")!.identifier).toEqual([]);
  });

  it("Encounter traduz o status e calcula o fim pela duração", () => {
    const e = achar(toFhirBundle(registro()), "Encounter")!;
    expect(e.status).toBe("finished");
    expect((e.period as { end: string }).end).toBe("2026-07-20T13:30:00.000Z");
  });

  it("status desconhecido vira `unknown`, não um vizinho errado", () => {
    const b = toFhirBundle(
      registro({ encounters: [{ ...registro().encounters[0]!, status: "COISA_NOVA" }] }),
    );
    expect(achar(b, "Encounter")!.status).toBe("unknown");
  });

  it("Composition é `final` — rascunho não entra no export", () => {
    expect(achar(toFhirBundle(registro()), "Composition")!.status).toBe("final");
  });

  it("o ADENDO entra na Composition, com data e autor (Épico 30)", () => {
    /*
     * DoD do Épico 30: o adendo entra na exportação. Uma nota exportada sem os
     * adendos afirma algo que o médico já corrigiu — e no FHIR isso é pior,
     * porque o Bundle é o formato que outro sistema lê sem humano no meio.
     *
     * O adendo é SEÇÃO da mesma Composition, não recurso separado: é
     * retificação daquela nota e só se lê junto dela. O conteúdo original
     * continua nas seções anteriores, intocado.
     */
    const c = achar(toFhirBundle(registro()), "Composition")!;
    const secoes = c.section as { title: string; text: { div: string } }[];
    const adendo = secoes.find((s) => s.title.startsWith("Adendo"));

    expect(adendo).toBeDefined();
    expect(adendo!.title).toContain("2026-07-21");
    expect(adendo!.title).toContain("Dra. Ana");
    expect(adendo!.text.div).toContain("leia-se 100mg");

    // E vem DEPOIS do conteúdo aprovado, não no lugar dele: as seções do
    // original continuam lá e o adendo é o último bloco.
    const originais = secoes.filter((s) => !s.title.startsWith("Adendo"));
    expect(originais.length).toBe(2); // queixaPrincipal + conduta
    expect(secoes.indexOf(adendo!)).toBe(originais.length);
    expect(originais.some((s) => s.text.div.includes("Repouso"))).toBe(true);
  });

  it("o hash de integridade viaja como extensão declarada", () => {
    const c = achar(toFhirBundle(registro()), "Composition")!;
    const ext = c.extension as { url: string; valueString: string }[];
    expect(ext[0]!.valueString).toBe("sha-256:abc123");
  });

  it("o Narrative escapa `<` — senão o consumidor rejeita o recurso inteiro", () => {
    /*
     * "PA < 120" é texto clínico normal, e um "<" cru quebra o XHTML do
     * Narrative. Consumidor FHIR não ignora o campo: rejeita o recurso.
     */
    const c = achar(toFhirBundle(registro()), "Composition")!;
    const secoes = c.section as { title: string; text: { div: string } }[];
    const queixa = secoes.find((s) => s.title === "Queixa Principal")!;
    expect(queixa.text.div).toContain("PA &lt; 120");
    expect(queixa.text.div).not.toContain("PA < 120");
  });

  it("DocumentReference aponta o caminho DENTRO do pacote, não uma URL que expira", () => {
    const d = achar(toFhirBundle(registro()), "DocumentReference")!;
    const anexo = (d.content as { attachment: { url: string; contentType: string } }[])[0]!;
    // O caminho é o do ARQUIVO DENTRO DO ZIP, com o sufixo do id na pasta —
    // o motor e o empacotador derivam a pasta do mesmo jeito desde a correção
    // do Épico 27. Antes divergiam e este link não resolvia.
    expect(anexo.attachment.url).toBe("pacientes/jose-pat_1/documentos/atestado-doc_1.pdf");
    expect(anexo.attachment.contentType).toBe("application/pdf");
    expect(anexo.attachment.url.startsWith("http")).toBe(false);
  });
});

describe("registro importado — feature 2.4 (D40/D41/D42)", () => {
  const IMPORTADOS = new Set(["imp_1", "imp_2"]);

  it("2 importados viram 2 DocumentReference — e NENHUM vira Composition", () => {
    const b = toFhirBundle(comImportados());
    const recursosImportados = b.entry
      .map((e) => e.resource)
      .filter((r) => IMPORTADOS.has(r.id));

    expect(recursosImportados).toHaveLength(2);
    for (const r of recursosImportados) {
      // O núcleo da feature: papel escaneado é referência a documento, não nota
      // assinada. Composition afirmaria uma autoria/aprovação que não houve.
      expect(r.resourceType).toBe("DocumentReference");
    }
    // Blindagem: nenhuma Composition do bundle carrega id de importado.
    const composicoes = b.entry
      .map((e) => e.resource)
      .filter((r) => r.resourceType === "Composition");
    for (const c of composicoes) expect(IMPORTADOS.has(c.id)).toBe(false);
  });

  it("o anexo aponta o arquivo ORIGINAL dentro do pacote — um por página, sem URL que expira", () => {
    const b = toFhirBundle(comImportados());
    const imp1 = b.entry.find((e) => e.resource.id === "imp_1")!.resource;
    const content = imp1.content as { attachment: { url: string; contentType: string } }[];

    // Conjunto de fotos: uma attachment por página.
    expect(content).toHaveLength(2);
    expect(content[0]!.attachment.url).toBe(
      "pacientes/jose-pat_1/importados/prontuario-antigo-dr-silva-imp_1/pagina-01.jpg",
    );
    expect(content[0]!.attachment.contentType).toBe("image/jpeg");
    for (const c of content) expect(c.attachment.url.startsWith("http")).toBe(false);

    // PDF: um único arquivo, mesmo com pageCount interno maior.
    const imp2 = b.entry.find((e) => e.resource.id === "imp_2")!.resource;
    const contentPdf = imp2.content as { attachment: { url: string; contentType: string } }[];
    expect(contentPdf).toHaveLength(1);
    expect(contentPdf[0]!.attachment.url).toBe(
      "pacientes/jose-pat_1/importados/exame-laboratorial-imp_2.pdf",
    );
    expect(contentPdf[0]!.attachment.contentType).toBe("application/pdf");
  });

  it("a extração da IA NÃO vaza para o FHIR — o mapeamento é a referência ao arquivo", () => {
    // Texto de IA não revisado não se veste de conteúdo FHIR. Ele viaja no
    // registro.json e no PDF, marcado como auxiliar — não aqui.
    const texto = JSON.stringify(toFhirBundle(comImportados()));
    expect(texto).not.toContain("Dor lombar");
  });

  it("com importados, o bundle segue válido: toda referência resolve", () => {
    const b = toFhirBundle(comImportados());
    const existentes = new Set(b.entry.map((e) => `${e.resource.resourceType}/${e.resource.id}`));
    for (const entrada of b.entry) {
      expect(entrada.fullUrl).toBe(`${entrada.resource.resourceType}/${entrada.resource.id}`);
    }
    const referencias: string[] = [];
    JSON.stringify(b, (chave, valor) => {
      if (chave === "reference" && typeof valor === "string") referencias.push(valor);
      return valor;
    });
    for (const ref of referencias) expect(existentes).toContain(ref);
  });

  it("sem importados, nenhum recurso extra aparece", () => {
    const b = toFhirBundle(registro());
    // Só o DocumentReference do documento EMITIDO (doc_1) existe.
    const docs = b.entry.map((e) => e.resource).filter((r) => r.resourceType === "DocumentReference");
    expect(docs).toHaveLength(1);
    expect(docs[0]!.id).toBe("doc_1");
  });
});

describe("o que NÃO pode aparecer", () => {
  it("nenhum código de terminologia inventado", () => {
    /*
     * A Zyma não tem campo de CID. Preencher `coding` com código chutado
     * seria inventar diagnóstico — `text` sem `coding` é válido em FHIR e é a
     * resposta honesta.
     */
    const b = toFhirBundle(registro());
    const codigos: unknown[] = [];
    JSON.stringify(b, (chave, valor) => {
      if (chave === "coding") codigos.push(valor);
      return valor;
    });
    // ZERO. Todo CodeableConcept que geramos tem só `text`.
    expect(codigos).toHaveLength(0);

    /*
     * A única coisa codificada no bundle inteiro é o `Encounter.class`, que em
     * R4 é um `Coding` direto (não um CodeableConcept) e vale "ambulatorial" —
     * valor fixo do próprio FHIR, que não descreve condição de ninguém.
     */
    const encontro = achar(b, "Encounter")!;
    expect(JSON.stringify(encontro.class)).toContain("v3-ActCode");
  });

  it("nenhuma menção a RNDS, SUS ou DATASUS no bundle", () => {
    // FHIR bem formado não é RNDS. A promessa não pode vazar nem no dado.
    const texto = JSON.stringify(toFhirBundle(registro())).toLowerCase();
    for (const proibido of ["rnds", "datasus", "conecte", "sus"]) {
      expect(texto).not.toContain(proibido);
    }
  });

  it("não carrega transcrição nem rascunho — a decisão do Épico 23 sobrevive", () => {
    const texto = JSON.stringify(toFhirBundle(registro())).toLowerCase();
    expect(texto).not.toContain("transcri");
    expect(texto).not.toContain("rascunho");
  });
});
