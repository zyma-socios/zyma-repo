// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * O MANIFESTO DE EXPORTAÇÃO DECLARA QUAL ADAPTER ASSINOU — D63.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE A TRAVA É SOBRE O OBJETO EMITIDO, e não sobre o schema
 *
 * Achado **C1'** do gate `testar-sistema:features`, 4ª rodada: a mutação `P13`
 * — trocar a leitura da coluna por um `"certillion"` fixo — **sobrevivia**. O
 * caso que eu tinha conferia que o CONTRATO aceita o campo e que a string
 * `signatureAdapter:` aparece no arquivo. Nenhuma das duas coisas vê o VALOR.
 *
 * 🔴 E o estrago dessa mutação é o pior da SPEC inteira: o manifesto passaria a
 * afirmar `"certillion"` sobre o acervo INTEIRO do beta — assinado por mock —
 * num arquivo que o paciente **leva embora** e que o Épico 27 vai ler como
 * FHIR. Ao contrário das outras superfícies, esta não omite um aviso: ela
 * declara um fato falso a um consumidor automático.
 *
 * ⚠️ É a mesma correção que o `041da43` aplicou ao share: quando o defeito é
 * "o valor certo não chega", a asserção tem de ser sobre o VALOR.
 */

const TENANT = "org_1";

/** Uma linha do banco com o adapter que o teste quiser. */
function linhaDeDocumento(adapter: string | null) {
  return {
    id: "doc_1",
    patientId: "pac_1",
    kind: "RECEITA",
    title: "Receita",
    createdAt: new Date("2026-08-20T10:00:00Z"),
    pdfKey: "orig.pdf",
    signedPdfKey: "assinado.pdf",
    signatureStatus: "ASSINADO",
    signedAt: new Date("2026-08-20T10:05:00Z"),
    signatureAdapter: adapter,
  };
}

function linhaDeNota(adapter: string | null) {
  return {
    id: "ent_1",
    draftId: "dr_1",
    content: { queixa: "x" },
    contentHash: "abc",
    approvedBy: "user_1",
    signedAt: new Date("2026-08-20T10:00:00Z"),
    icpSignedAt: new Date("2026-08-20T10:05:00Z"),
    signatureAdapter: adapter,
    addenda: [],
  };
}

/** Monta o `buildPatientRecord` com UM documento e UMA nota. */
async function manifestoCom(adapter: string | null) {
  vi.doMock("@repo/db", () => ({
    withTenant: async (_t: string, fn: (tx: unknown) => unknown) =>
      fn({
        patient: {
          findUnique: async () => ({
            id: "pac_1",
            name: "Maria Silva",
            birthDate: new Date("1990-01-01"),
            phone: null,
            email: null,
            notes: null,
            stage: "ATIVO",
            createdAt: new Date(),
          }),
        },
        appointment: { findMany: async () => [] },
        document: { findMany: async () => [linhaDeDocumento(adapter)] },
        consent: { findMany: async () => [] },
        prontuarioDraft: { findMany: async () => [{ id: "dr_1" }] },
        prontuarioEntry: { findMany: async () => [linhaDeNota(adapter)] },
        importedRecord: { findMany: async () => [] },
      }),
    prisma: { user: { findMany: async () => [{ id: "user_1", name: "Dra. Ana", crm: "CRM/SP 1" }] } },
  }));

  const { buildPatientRecord } = await import("@/lib/clinical-export");
  const r = await buildPatientRecord(TENANT, "Clínica", "pac_1");
  return r!.json;
}

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

describe("o manifesto diz QUAL adapter assinou, lendo a coluna", () => {
  it("🔴 acervo de mock sai marcado como `mock` @spec:AC-2.2.3", async () => {
    /*
     * A trava da `P13`. Um `"certillion"` fixo no lugar da leitura passaria em
     * qualquer teste de schema ou de `grep` — e só reprova aqui.
     */
    const json = await manifestoCom("mock");
    expect(json.documents[0]!.signatureAdapter).toBe("mock");
    expect(json.notes[0]!.signatureAdapter).toBe("mock");
  });

  it("acervo da Certillion sai como `certillion` — a contraprova @spec:AC-2.2.3", async () => {
    /* Sem esta, "sai como mock" passaria num código que grava `"mock"` fixo —
       o mesmo defeito na direção oposta, e igualmente durável. */
    const json = await manifestoCom("certillion");
    expect(json.documents[0]!.signatureAdapter).toBe("certillion");
    expect(json.notes[0]!.signatureAdapter).toBe("certillion");
  });

  it("🔴 documento anterior à migration sai `null`, nunca inventado @spec:AC-2.2.3", async () => {
    /*
     * `null` significa "não sabemos", e é assim que o consumidor tem de lê-lo.
     * Inventar `"certillion"` aqui é o cenário do C1' na sua forma mais
     * provável: o acervo do beta declarado como assinado de verdade.
     */
    const json = await manifestoCom(null);
    expect(json.documents[0]!.signatureAdapter).toBeNull();
    expect(json.notes[0]!.signatureAdapter).toBeNull();
  });

  it("o manifesto continua na versão /1 — campo opcional não sobe contrato", async () => {
    /*
     * A regra de evolução (D63) virou texto na constante; este caso a guarda.
     * Subir a versão por campo aditivo quebraria consumidor que casa a versão
     * exata — e o Épico 27 ainda vai ler isto.
     */
    const json = await manifestoCom("mock");
    expect(json.schemaVersion).toBe("zyma-clinical-export/1");
  });
});
