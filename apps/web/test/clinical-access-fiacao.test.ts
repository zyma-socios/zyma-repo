import { describe, expect, it, vi } from "vitest";
import {
  DRAFT_GENERIC_FAILURE,
  IMPORT_ENQUEUE_FAILURE,
  IMPORT_EXTRACTION_FAILURE,
} from "@repo/contracts";

vi.mock("server-only", () => ({}));

const { CLINICAL_ACCESS_METADATA_ONLY, clinicalAccessFor, readDraft, readImportedRecord } =
  await import("@/lib/clinical-access");

/**
 * ☠️ A FIAÇÃO DO SANEAMENTO — não a função pura, a CHAMADA dela.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE ARQUIVO EXISTE, E POR QUE ELE NASCEU DEPOIS
 *
 * Achado **A** da 1ª rodada do `evaluator` no sprint 4 da `SPEC-PRE-PENTEST`.
 *
 * O sprint travou `safeDraftFailureMessage` e `safeImportExtractionError` com
 * fartura — mas exercendo as funções PURAS, importadas de `@repo/contracts`.
 * Nenhum teste tocava o lugar onde elas são CHAMADAS: as duas linhas de
 * `splitDraft`/`splitImported` em `apps/web/lib/clinical-access.ts`.
 *
 * O `evaluator` removeu essas linhas e **a árvore inteira ficou verde**: 552
 * testes, `lint`, `check-types`, `check-clinical-access.mjs` e
 * `check-provider-error-body.mjs`, todos exit 0. Um `grep` por
 * `draftSelect|importedSelect|splitDraft|splitImported` em todo `*.test.ts`
 * devolvia **zero**.
 *
 * Ou seja: o observável do **criterion 6** — *"`draftSelect(access)` e
 * `importedSelect(access)` com `canReadContent: false`, sobre uma fixture cujo
 * campo de erro contém prosa clínica, devolvem payload que não contém essa
 * prosa"* — nunca era executado. O sprint provava a peça e não a montagem.
 *
 * ⚠️ E a mudança que derruba isso é BANAL: alguém "simplifica" um spread de
 * três linhas que o próprio sprint acabou de escrever. O docblock do
 * `DRAFT_METADATA` até convida, ao explicar que a escrita já foi consertada —
 * o que faz a leitura parecer redundante. Ela não é: a escrita cobre o futuro,
 * a leitura cobre a linha LEGADA, que a SPEC diz existir e cuja limpeza (P7) é
 * ato manual do dono e pode não ter acontecido.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * A BANCADA
 *
 * `db` é um dublê que devolve a linha CRUA, como o Prisma devolveria de uma
 * base com registro antigo. O que se assere é o que sai do leitor público —
 * `readDraft`/`readImportedRecord` —, que é por onde o app inteiro passa
 * (`scripts/check-clinical-access.mjs` falha o build se alguém ler direto).
 */

/** O corpo real que a API do Google devolve quando ecoa o payload enviado. */
const LINHA_LEGADA =
  'Gemini HTTP 400: {"error":{"message":"Invalid JSON payload received. Unknown name \\"x\\" at contents[0].parts[0].text: \\"a paciente Maria Silva, CPF 123.456.789-00, dor torácica há 3 dias\\""}}';

function dbComRascunho(errorMessage: string | null) {
  return {
    prontuarioDraft: {
      findUnique: vi.fn(async () => ({
        id: "d1",
        tenantId: "t1",
        appointmentId: "a1",
        state: "FALHOU",
        templateId: null,
        errorMessage,
        createdAt: new Date("2026-08-18T12:00:00Z"),
        updatedAt: new Date("2026-08-18T12:00:00Z"),
      })),
    },
  } as never;
}

function dbComImportado(extractionError: string | null) {
  return {
    importedRecord: {
      findFirst: vi.fn(async () => ({
        id: "imp1",
        tenantId: "t1",
        patientId: "p1",
        title: "Laudo",
        fileKey: "importados/t1/laudo.pdf",
        mimeType: "application/pdf",
        pageCount: 1,
        sourceDate: null,
        uploadedBy: "u1",
        extractionState: "FALHOU",
        extractionError,
        extractedAt: null,
        createdAt: new Date("2026-08-18T12:00:00Z"),
        updatedAt: new Date("2026-08-18T12:00:00Z"),
      })),
    },
  } as never;
}

describe("a fiação do saneamento roda no leitor público", () => {
  it("papel SEM canReadContent não recebe a prosa clínica da linha legada @spec:AC-4.6", async () => {
    const acesso = CLINICAL_ACCESS_METADATA_ONLY;
    expect(acesso.canReadContent, "a bancada precisa do papel sem conteúdo").toBe(false);

    const draft = await readDraft(dbComRascunho(LINHA_LEGADA), acesso, "d1");

    expect(draft).not.toBeNull();
    expect(draft!.errorMessage).toBe(DRAFT_GENERIC_FAILURE);
    const serializado = JSON.stringify(draft);
    expect(serializado).not.toContain("Maria Silva");
    expect(serializado).not.toContain("123.456.789-00");
    expect(serializado).not.toContain("dor torácica");
    expect(serializado).not.toContain("contents[0]");
  });

  it("papel COM canReadContent também não recebe — a garantia não é por papel @spec:AC-4.6", async () => {
    /*
     * ⚠️ Sanear só para quem não pode ler conteúdo seria pensar que o campo é
     * "conteúdo autorizado" para o médico. Não é: é texto de origem NÃO
     * CONTROLADA, e o médico não tem por que ler o corpo de um 400 do Google.
     */
    const medico = clinicalAccessFor({ memberRole: "MEDICO" } as never);
    expect(medico.canReadContent, "o papel escolhido não lê conteúdo").toBe(true);

    const draft = await readDraft(dbComRascunho(LINHA_LEGADA), medico, "d1");

    expect(draft!.errorMessage).toBe(DRAFT_GENERIC_FAILURE);
    expect(JSON.stringify(draft)).not.toContain("Maria Silva");
  });

  it("`extractionError` legado também é saneado pelo leitor @spec:AC-4.6", async () => {
    const registro = await readImportedRecord(
      dbComImportado("Gemini HTTP 400: laudo de Maria Silva, ressonância de crânio"),
      CLINICAL_ACCESS_METADATA_ONLY,
      { id: "imp1" },
    );

    expect(registro!.extractionError).toBe(IMPORT_EXTRACTION_FAILURE);
    expect(JSON.stringify(registro)).not.toContain("Maria Silva");
    expect(JSON.stringify(registro)).not.toContain("ressonância");
  });

  /**
   * ☠️ TRAVA DO DETECTOR. Sem estes dois, os casos acima passariam com um leitor
   * que devolvesse a constante genérica para TUDO — e ninguém veria que a
   * distinção morreu junto com o vazamento.
   */
  it("a fiação DISCRIMINA: mensagem legítima atravessa intacta @spec:AC-4.6", async () => {
    const registro = await readImportedRecord(
      dbComImportado(IMPORT_ENQUEUE_FAILURE),
      CLINICAL_ACCESS_METADATA_ONLY,
      { id: "imp1" },
    );
    // Esta diz ao usuário o que fazer ("use 'reprocessar'") — achatá-la é o
    // achado 🟡 do gate de segurança deste mesmo sprint.
    expect(registro!.extractionError).toBe(IMPORT_ENQUEUE_FAILURE);
  });

  it("campo nulo continua nulo — ausência de erro não vira erro @spec:AC-4.6", async () => {
    const draft = await readDraft(dbComRascunho(null), CLINICAL_ACCESS_METADATA_ONLY, "d1");
    expect(draft!.errorMessage).toBeNull();

    const registro = await readImportedRecord(
      dbComImportado(null),
      CLINICAL_ACCESS_METADATA_ONLY,
      { id: "imp1" },
    );
    expect(registro!.extractionError).toBeNull();
  });
});
