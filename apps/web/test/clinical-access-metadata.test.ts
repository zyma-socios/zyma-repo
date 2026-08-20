import { describe, expect, it } from "vitest";
import {
  AI_QUOTA_DRAFT_FAILURE,
  DRAFT_FAILURE_BY_CLASS,
  DRAFT_GENERIC_FAILURE,
  IMPORT_ENQUEUE_FAILURE,
  IMPORT_EXTRACTION_FAILURE,
  IMPORT_REENQUEUE_FAILURE,
  safeDraftFailureMessage,
  safeImportExtractionError,
} from "@repo/contracts";
import { ASRError, LLMError, QueueError, StorageError, draftFailureMessage } from "@repo/core";

/**
 * ☠️ O CAMPO DE ERRO NÃO CARREGA PACIENTE — B373, sprint 4 da SPEC-PRE-PENTEST.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ESTE ARQUIVO GUARDA, E POR QUE ELE PRECISA EXISTIR
 *
 * `apps/web/lib/clinical-access.ts` separa metadado de conteúdo clínico, e o
 * docblock do `DRAFT_METADATA` afirma que "nada aqui revela saúde do paciente".
 * Essa frase ERA FALSA: `errorMessage` recebia `error.message` do worker, e o
 * adapter do Gemini punha ali o corpo do 400 — que ecoa o ditado enviado.
 *
 * Um comentário corrigido não conserta nada: ele volta a mentir no dia em que
 * alguém mudar o código embaixo. Este arquivo é o que faz a frase ser
 * verificável.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * AS DUAS PONTAS, E POR QUE AS DUAS SÃO NECESSÁRIAS
 *
 *   • ESCRITA (`draftFailureMessage`) — o worker só grava constante, escolhida
 *     pela CLASSE do erro. Resolve o futuro.
 *   • LEITURA (`safeDraftFailureMessage`) — allowlist no caminho de saída.
 *     Resolve o PASSADO: linha gravada antes do conserto pode ter o corpo do
 *     provedor dentro, e apagá-la (o P7) é ato manual do dono, que pode não ter
 *     acontecido ainda e pode falhar em um dos dois bancos.
 *
 * ⚠️ Sem a segunda, o critério 6 do sprint é impossível de cumprir: uma fixture
 * com prosa clínica na coluna sairia inteira para quem não pode lê-la.
 */

describe("escrita: o worker só grava constante conhecida", () => {
  it("cada classe de erro vira a constante da sua classe @spec:AC-4.5", () => {
    expect(draftFailureMessage(new ASRError("Deepgram fora do ar"))).toBe(
      DRAFT_FAILURE_BY_CLASS.asr,
    );
    expect(draftFailureMessage(new LLMError("Gemini HTTP 400"))).toBe(DRAFT_FAILURE_BY_CLASS.llm);
    expect(draftFailureMessage(new QueueError("QStash caiu"))).toBe(DRAFT_FAILURE_BY_CLASS.fila);
    expect(draftFailureMessage(new StorageError("S3 recusou"))).toBe(DRAFT_FAILURE_BY_CLASS.fila);
  });

  /**
   * ☠️ O caso que importa: o erro CARREGA o vazamento, e mesmo assim nada dele
   * atravessa. É o formato real que a API do Google devolve.
   */
  it("erro que carrega o corpo do provedor não vaza NADA para a mensagem @spec:AC-4.5", () => {
    const erro = new LLMError(
      'Gemini HTTP 400: {"error":{"message":"Invalid JSON payload received. Unknown name \\"x\\" at contents[0].parts[0].text: \\"a paciente Maria Silva, CPF 123.456.789-00\\""}}',
    );

    const gravado = draftFailureMessage(erro);

    expect(gravado).toBe(DRAFT_FAILURE_BY_CLASS.llm);
    expect(gravado).not.toContain("Maria Silva");
    expect(gravado).not.toContain("123.456.789-00");
    expect(gravado).not.toContain("contents[0]");
  });

  it("erro sem `code` de domínio cai no balde honesto, não no texto dele @spec:AC-4.5", () => {
    // ⚠️ Um `Error` cru não tem classe conhecida. A tentação seria "aproveitar" a
    // mensagem, que é exatamente como o defeito nasceu.
    expect(draftFailureMessage(new Error("qualquer coisa com paciente Maria dentro"))).toBe(
      DRAFT_FAILURE_BY_CLASS.desconhecida,
    );
    expect(draftFailureMessage(null)).toBe(DRAFT_FAILURE_BY_CLASS.desconhecida);
    expect(draftFailureMessage(undefined)).toBe(DRAFT_FAILURE_BY_CLASS.desconhecida);
    expect(draftFailureMessage("uma string solta")).toBe(DRAFT_FAILURE_BY_CLASS.desconhecida);
  });

  it("o catálogo inteiro é fechado — nenhuma classe devolve texto de fora dele @spec:AC-4.5", () => {
    const catalogo = new Set<string>([
      ...Object.values(DRAFT_FAILURE_BY_CLASS),
      AI_QUOTA_DRAFT_FAILURE,
    ]);
    const erros: unknown[] = [
      new ASRError("x"),
      new LLMError("x"),
      new QueueError("x"),
      new StorageError("x"),
      new Error("x"),
      { code: "inventado.failed", message: "x" },
      { code: 42 },
      {},
      "texto",
      null,
    ];
    for (const e of erros) {
      expect(catalogo.has(draftFailureMessage(e)), `escapou: ${JSON.stringify(e)}`).toBe(true);
    }
  });
});

describe("leitura: allowlist cobre a linha gravada ANTES do conserto", () => {
  it("valor conhecido passa intacto — inclusive o da franquia, que a tela compara @spec:AC-4.6", () => {
    // ⚠️ `AI_QUOTA_DRAFT_FAILURE` PRECISA sobreviver: `api/consulta/[id]/stream`
    // deriva `aiQuotaBlocked` comparando com ele. Saneá-lo desligaria a lógica.
    expect(safeDraftFailureMessage(AI_QUOTA_DRAFT_FAILURE)).toBe(AI_QUOTA_DRAFT_FAILURE);
    expect(safeDraftFailureMessage(DRAFT_FAILURE_BY_CLASS.asr)).toBe(DRAFT_FAILURE_BY_CLASS.asr);
    expect(safeDraftFailureMessage(DRAFT_FAILURE_BY_CLASS.llm)).toBe(DRAFT_FAILURE_BY_CLASS.llm);
    expect(safeDraftFailureMessage(DRAFT_GENERIC_FAILURE)).toBe(DRAFT_GENERIC_FAILURE);
  });

  it("linha LEGADA com o corpo do provedor não sai — vira a genérica @spec:AC-4.6", () => {
    const legado =
      'Gemini HTTP 400: {"error":{"message":"...at contents[0].parts[0].text: \\"paciente Maria Silva, dor torácica há 3 dias\\""}}';

    const saida = safeDraftFailureMessage(legado);

    expect(saida).toBe(DRAFT_GENERIC_FAILURE);
    expect(saida).not.toContain("Maria Silva");
    expect(saida).not.toContain("dor torácica");
  });

  it("null continua null — ausência de erro não vira mensagem de erro @spec:AC-4.6", () => {
    expect(safeDraftFailureMessage(null)).toBeNull();
    expect(safeDraftFailureMessage(undefined)).toBeNull();
    expect(safeImportExtractionError(null)).toBeNull();
  });

  it("mensagem de enfileiramento SOBREVIVE — ela diz ao usuário o que fazer @spec:AC-4.6", () => {
    // ☠️ Achado do gate `verificar-seguranca` do sprint 4: a primeira versão
    // desta allowlist achatava QUALQUER valor na genérica, e comia justamente a
    // parte acionável ("use 'reprocessar'"). Trava de segurança que apaga a
    // instrução ao usuário é trava mal feita.
    expect(safeImportExtractionError(IMPORT_ENQUEUE_FAILURE)).toBe(IMPORT_ENQUEUE_FAILURE);
    expect(safeImportExtractionError(IMPORT_REENQUEUE_FAILURE)).toBe(IMPORT_REENQUEUE_FAILURE);
  });

  it("`extractionError` legado também não sai @spec:AC-4.6", () => {
    const legado = "Gemini HTTP 400: paciente Maria Silva, laudo de ressonância";

    const saida = safeImportExtractionError(legado);

    expect(saida).toBe(IMPORT_EXTRACTION_FAILURE);
    expect(saida).not.toContain("Maria Silva");
    expect(saida).not.toContain("ressonância");
  });

  /**
   * ☠️ A TRAVA DO DETECTOR. Sem ela, os casos acima passariam com uma allowlist
   * que devolve a constante genérica para TUDO — inclusive para o valor certo —
   * e ninguém notaria que a distinção morreu.
   */
  it("a allowlist DISCRIMINA: não é 'devolve genérica para tudo' @spec:AC-4.6", () => {
    expect(safeDraftFailureMessage(DRAFT_FAILURE_BY_CLASS.asr)).not.toBe(DRAFT_GENERIC_FAILURE);
    expect(safeDraftFailureMessage("lixo")).toBe(DRAFT_GENERIC_FAILURE);
  });
});

/**
 * ☠️ ENTRADA HOSTIL NO CAMINHO DE FALHA — achado do gate `testar-sistema:falhas`
 * do sprint 4, e ele nasceu VERMELHO.
 *
 * `draftFailureClass` é chamada DE DENTRO do `catch` do worker. Ela lia `.code`
 * sem proteção, e um objeto com getter que lança fazia a exceção subir POR CIMA
 * do tratamento de falha: o `failDraft` não acontecia, o rascunho ficava
 * pendurado e a tela girava para sempre — o mesmo sintoma que o `maxDuration`
 * do worker documenta, alcançado por outro caminho.
 *
 * ⚠️ Estes casos parecem exóticos e são: getter que explode, `Proxy` hostil,
 * objeto sem protótipo. O que os torna realistas é a ORIGEM — o erro que chega
 * ali vem de SDK de terceiro, e a forma dele não é nosso contrato.
 */
describe("o caminho de falha aguenta entrada hostil", () => {
  it("nenhuma entrada derruba a classificação — o pior caso é `desconhecida` @spec:AC-4.5", () => {
    const hostis: unknown[] = [
      { get code() { throw new Error("getter explode"); } },
      new Proxy({}, { get() { throw new Error("proxy hostil"); } }),
      Object.create(null),
      Symbol("x"),
      123n,
      [],
      () => {},
    ];
    for (const [i, h] of hostis.entries()) {
      let r: string | undefined;
      expect(() => { r = draftFailureMessage(h); }, `derrubou na entrada hostil #${i}`).not.toThrow();
      expect(typeof r).toBe("string");
    }
  });

  it("valor gigante não passa pela allowlist nem infla a coluna @spec:AC-4.6", () => {
    const gigante = "Gemini HTTP 400: " + "Maria Silva ".repeat(50_000);
    const saida = safeDraftFailureMessage(gigante);
    expect(saida).not.toContain("Maria Silva");
    expect(saida!.length).toBeLessThan(500);
  });

  it("string vazia NÃO é lida como ausência de erro @spec:AC-4.6", () => {
    // ⚠️ "" é falsy: um `if (value)` a trataria como null, e a coluna passaria a
    // dizer "sem erro" para um rascunho que falhou.
    expect(safeDraftFailureMessage("")).not.toBeNull();
    expect(safeImportExtractionError("")).not.toBeNull();
  });
});
