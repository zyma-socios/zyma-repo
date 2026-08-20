import { NextResponse, type NextRequest } from "next/server";
import { Receiver } from "@upstash/qstash";
import {
  hasDemoMarker,
  ImportJobSchema,
  type LLMImage,
  type StructuredProntuario,
} from "@repo/contracts";
import { IMPORT_EXTRACTION_FAILURE } from "@repo/contracts";
import { mergeStructuredProntuarios, type LLMPort } from "@repo/core";
import { withTenant } from "@repo/db";
import { consumeAiImport } from "@/lib/ai-quota";
import { contextoDeConsumo } from "@/lib/ai-usage";
import { buildLLM, buildStorage, internalWorkerSecret } from "@/lib/scribe-services";
import { captureIssue, log } from "@/lib/observability";

export const maxDuration = 300; // OCR + estruturação por visão de N páginas pode demorar

/**
 * Worker de EXTRAÇÃO do prontuário importado (SPEC-WEB-SITE Sprint 2, feature
 * 2.2). Consome o job do QStash, lê o(s) arquivo(s) do storage, chama o
 * provedor de visão (LLMPort variante `imagem`, D43) e grava a `extraction` no
 * `ImportedRecord`, levando o estado de PENDENTE a PRONTA (ou FALHOU).
 *
 * Espelha o worker do scribe, com UMA DIFERENÇA DELIBERADA: o worker do scribe
 * APAGA o áudio no `finally` (route.ts:148-163) porque áudio é efêmero por
 * desenho. AQUI o arquivo é a VERDADE (D40) — a extração é só índice editável —
 * então o worker NÃO apaga nada, nem em sucesso, nem em falha. Ver o comentário
 * no fim do POST.
 *
 * Confiança: assinatura QStash (produção) OU segredo interno de dev — o
 * `tenantId` do payload só é usado depois dessa validação.
 */
async function isTrusted(req: NextRequest, rawBody: string): Promise<boolean> {
  const signature = req.headers.get("upstash-signature");
  if (signature && process.env.QSTASH_CURRENT_SIGNING_KEY) {
    const receiver = new Receiver({
      currentSigningKey: process.env.QSTASH_CURRENT_SIGNING_KEY,
      nextSigningKey: process.env.QSTASH_NEXT_SIGNING_KEY ?? "",
    });
    try {
      // `url` amarra a assinatura a ESTE endpoint (senão uma mensagem assinada
      // para outro endpoint da mesma conta QStash poderia ser reapresentada
      // aqui). Usa a MESMA constante do publisher (scribe-services.ts), não
      // `req.url`: atrás de proxy/CDN as duas divergem e todo job cairia em 401.
      const expectedUrl = `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/api/worker/import`;
      return await receiver.verify({ signature, body: rawBody, url: expectedUrl });
    } catch {
      return false;
    }
  }
  // Fallback dev (DirectQueueAdapter) — NUNCA aceito em produção.
  if (process.env.NODE_ENV !== "production") {
    return req.headers.get("x-zyma-internal") === internalWorkerSecret();
  }
  return false;
}

/** Teto de páginas por chamada de visão — o LLMPort aceita no máx. 10; 5 dá folga. */
const BATCH_SIZE = 5;

/** Lê UMA página do storage e devolve base64 + mime, para montar o request. */
async function readPageMedia(
  storage: ReturnType<typeof buildStorage>,
  fileKey: string,
  index: number,
  mimeType: string,
): Promise<LLMImage> {
  const bytes = await storage.readObject(`${fileKey}${index}`);
  if (!bytes) {
    // Arquivo sumiu do storage entre o upload e a extração: falha legível, não
    // um base64 vazio que o modelo "alucinaria" para preencher.
    throw new Error(`Arquivo ausente no armazenamento (página ${index}).`);
  }
  return { data: Buffer.from(bytes).toString("base64"), mimeType };
}

/**
 * Uma chamada de visão com RETRY 1x (2.2): erro transitório do provedor não
 * derruba o job na primeira tentativa. A idempotência da franquia (chave
 * `importedRecordId`) garante que a reentrega do QStash após um 500 não debita
 * de novo, então retentar é seguro.
 */
async function structureWithRetry(
  llm: LLMPort,
  images: LLMImage[],
): Promise<StructuredProntuario> {
  try {
    return await llm.structure({ kind: "imagem", images });
  } catch (first) {
    log.scribe.warn("extração por imagem falhou; tentando 1x", {
      erro: first instanceof Error ? first.message : String(first),
    });
    return await llm.structure({ kind: "imagem", images });
  }
}

/** Marca o registro como FALHOU com um erro legível para a tela de revisão (2.3). */
async function markFailed(
  tenantId: string,
  importedRecordId: string,
  message: string,
): Promise<void> {
  await withTenant(tenantId, (tx) =>
    tx.importedRecord.update({
      where: { id: importedRecordId },
      data: { extractionState: "FALHOU", extractionError: message },
    }),
  );
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  if (!(await isTrusted(req, rawBody))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "invalid_job" }, { status: 400 });
  }
  const parsed = ImportJobSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_job" }, { status: 400 });
  }
  const { tenantId, importedRecordId } = parsed.data;

  // Metadado apenas, com `select` EXPLÍCITO: o worker ESCREVE a extração, não a
  // lê (por isso `extraction` fica de fora — a leitura de conteúdo clínico só
  // sai de lib/clinical-access.ts, e o guard check-clinical-access.mjs cobra o
  // select explícito aqui). RLS torna cross-tenant invisível → 404.
  const record = await withTenant(tenantId, (tx) =>
    tx.importedRecord.findUnique({
      where: { id: importedRecordId },
      select: {
        fileKey: true,
        mimeType: true,
        pageCount: true,
        patientId: true,
        extractionState: true,
      },
    }),
  );
  if (!record) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  /*
   * DÉBITO NO PONTO DE CONSUMO (espelha o worker do scribe:79). Idempotente por
   * `importedRecordId`: o QStash é at-least-once, e a reentrega do MESMO registro
   * NÃO debita duas vezes — inclusive a reentrega após um 500 de falha do LLM,
   * que reusa o débito já feito (reason `already_counted`).
   *
   * O GATE de franquia de verdade é ANTES, nas actions de upload
   * (`presignImportedUpload`/`finalizeImportedRecord`, recusa com mensagem de
   * upgrade sem gastar chamada). Chegar aqui esgotado é
   * ANOMALIA — grita no Sentry e para o job.
   */
  const debit = await consumeAiImport(tenantId, importedRecordId);
  if (!debit.ok) {
    await markFailed(
      tenantId,
      importedRecordId,
      "Franquia de importações por IA esgotada. Fale com o suporte para ampliar o plano.",
    );
    void captureIssue(
      log.scribe,
      "extração importada chegou ao worker com franquia esgotada (o gate é antes de enfileirar)",
      new Error(`franquia ai_imports ${debit.reason}`),
      { tenantId, importedRecordId, reason: debit.reason },
    );
    // 422 conforme o api_spec — não deveria acontecer; o QStash reentrega poucas
    // vezes e desiste (o estado FALHOU persiste para a UI).
    return NextResponse.json({ error: "quota_exhausted" }, { status: 422 });
  }

  // PENDENTE → EXTRAINDO (limpa erro anterior num reprocessamento).
  await withTenant(tenantId, (tx) =>
    tx.importedRecord.update({
      where: { id: importedRecordId },
      data: { extractionState: "EXTRAINDO", extractionError: null },
    }),
  );

  const storage = buildStorage();
  let llm: LLMPort;
  try {
    // Em produção, faltar LLM utilizável é fail-closed (lança) — nunca conteúdo
    // fictício. A mensagem é de CONFIGURAÇÃO; alerta no Sentry, não crash calado.
    //
    // O contexto de consumo (feature 2.3) marca `kind='ai_import'` e
    // `refId=importedRecordId`. ⚠️ CADA chamada de visão vira UMA linha, e este
    // worker faz várias: um lote de 5 páginas por vez, mais o retry do
    // `structureWithRetry`. É assim que tem de ser — a linha é por CHAMADA
    // (D120), e é justamente na importação que o custo por registro se esconde:
    // um prontuário de 20 páginas custa quatro chamadas, não uma.
    llm = buildLLM(
      contextoDeConsumo({ kind: "ai_import", tenantId, refId: importedRecordId }),
    );
  } catch (error) {
    void captureIssue(
      log.scribe,
      "LLM indisponível para extração importada (credencial/config)",
      error,
      { tenantId, importedRecordId },
    );
    await markFailed(
      tenantId,
      importedRecordId,
      "Serviço de IA indisponível no momento. Tente reprocessar mais tarde.",
    );
    return NextResponse.json({ error: "llm_unavailable" }, { status: 500 });
  }

  try {
    let extraction: StructuredProntuario;

    if (record.mimeType === "application/pdf") {
      /*
       * PDF: UM objeto no storage (`${fileKey}0`) com `pageCount` páginas DENTRO
       * dele — o provedor de visão lê o PDF inteiro numa chamada. Tratar PDF como
       * N objetos (`${fileKey}0..N`) é o erro previsível deste sprint
       * (correcoes_apos_sprint_1): os objetos 1..N não existem.
       */
      const media = await readPageMedia(storage, record.fileKey, 0, record.mimeType);
      extraction = await structureWithRetry(llm, [media]);
    } else {
      /*
       * FOTOS: `pageCount` objetos, de `${fileKey}0` a `${fileKey}${pageCount-1}`.
       * Mais de 5 páginas quebra em lotes de 5 (teto do LLMPort) — uma chamada de
       * visão por lote — e a extração final é a CONCATENAÇÃO. O contexto entre
       * páginas do MESMO lote importa, então não se faz 1 chamada por página.
       */
      const parts: StructuredProntuario[] = [];
      for (let start = 0; start < record.pageCount; start += BATCH_SIZE) {
        const end = Math.min(start + BATCH_SIZE, record.pageCount);
        const batch: LLMImage[] = [];
        for (let i = start; i < end; i++) {
          batch.push(await readPageMedia(storage, record.fileKey, i, record.mimeType));
        }
        parts.push(await structureWithRetry(llm, batch));
      }
      extraction = mergeStructuredProntuarios(parts);
    }

    /*
     * INVARIANTE 10 (AGENTS.md): conteúdo de IA em modo demonstração NUNCA vira
     * registro real. O PlaceholderLLMAdapter já LANÇA para imagem (não chega
     * aqui), mas o guard é defesa em profundidade: se um adapter fictício
     * escapar, a extração vira FALHOU, não PRONTA.
     */
    if (hasDemoMarker(extraction)) {
      await markFailed(
        tenantId,
        importedRecordId,
        "Extração indisponível em modo demonstração (sem provedor de IA real configurado).",
      );
      // 200 de propósito: é determinístico (reentrega não muda nada, o adapter
      // continua sendo o fictício). Não reprocessar.
      return NextResponse.json({ ok: false, state: "FALHOU", reason: "demo" });
    }

    // Sucesso: grava a extração + estado + AuditLog na MESMA transação
    // (invariante: toda operação sobre o registro gera trilha no tenant).
    await withTenant(tenantId, async (tx) => {
      await tx.importedRecord.update({
        where: { id: importedRecordId },
        data: {
          extraction,
          extractionState: "PRONTA",
          extractionError: null,
          extractedAt: new Date(),
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId,
          action: "imported_record.extracted",
          metadata: {
            importedRecordId,
            patientId: record.patientId,
            pageCount: record.pageCount,
            mimeType: record.mimeType,
          },
        },
      });
    });

    /*
     * NÃO APAGA O ARQUIVO — diferença deliberada do worker do scribe.
     *
     * O scribe descarta o áudio no `finally` (route.ts:148-163) porque o áudio é
     * meio de produção, efêmero por desenho. Aqui o arquivo importado É o
     * registro médico-legal (D40): a extração é só um índice pesquisável e
     * editável. Apagar o original destruiria a verdade e deixaria a extração —
     * que NÃO é assinada nem tem autoria — como único vestígio. Retenção de 20
     * anos (CFM 1.821/2007) vale para ele. Por isso: sem `deleteObject`.
     */
    return NextResponse.json({ ok: true, state: "PRONTA" });
  } catch (error) {
    // Falha do LLM (ou arquivo ausente): FALHOU + erro legível, arquivo INTACTO,
    // e 500 para o QStash reentregar (a idempotência da franquia evita débito
    // duplo na reentrega). Alerta no Sentry — provedor fora não pode falhar calado.
    void captureIssue(
      log.scribe,
      "extração de prontuário importado falhou",
      error,
      { tenantId, importedRecordId, pageCount: record.pageCount, mimeType: record.mimeType },
    );
    /*
     * ☠️ CONSTANTE, nunca `error.message` (B373, sprint 4 da SPEC-PRE-PENTEST).
     *
     * `extractionError` mora no lado METADADO da fronteira de autorização
     * clínica (`IMPORTED_METADATA`), servido a quem NÃO pode ler conteúdo. E o
     * payload DESTE worker é prontuário importado: ele chama `buildLLM`, logo o
     * mesmo `gemini-llm` cujo 400 ecoava o conteúdo enviado.
     *
     * O diagnóstico está no `captureIssue` acima, que varre por allowlist.
     */
    await markFailed(tenantId, importedRecordId, IMPORT_EXTRACTION_FAILURE);
    return NextResponse.json({ error: "extraction_failed" }, { status: 500 });
  }
}
