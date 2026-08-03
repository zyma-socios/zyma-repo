import { PDFDocument } from "pdf-lib";
import {
  detectImportedMime,
  MAX_IMPORTED_PDF_PAGES,
  type ImportedRecordMime,
} from "@repo/contracts";
import type { StoragePort } from "../ports/storage";

/**
 * FINALIZE do upload presignado de registro importado (B34) — a parte que valida
 * os bytes DE VOLTA do storage e move `tmp-imported/` → `imported/`.
 *
 * Vive aqui, em @repo/core, e recebe o `StoragePort` por PARÂMETRO, de propósito:
 * assim a lógica de segurança ("recusa mime mentiroso e APAGA o objeto", "PDF
 * acima de 20 páginas", "objeto ausente") é testável com um storage falso, sem
 * S3 nem runner em apps/web (mesmo padrão do sprint 1 com a constante de D41). A
 * action em apps/web só faz o que depende do banco (criar a linha + AuditLog +
 * enfileirar) DEPOIS de esta função devolver `ok`.
 *
 * O cliente NUNCA é fonte de verdade: o mime é o `detectImportedMime` sobre os
 * bytes reais, e o Content-Type do objeto final é o DETECTADO (não o declarado).
 */

export type FinalizeImportedInput = {
  tenantId: string;
  patientId: string;
  /** Token de capacidade gerado no servidor no presign (imprevisível). */
  recordId: string;
  fileCount: number;
};

export type FinalizeImportedResult =
  | { ok: true; mimeType: ImportedRecordMime; pageCount: number; fileKey: string }
  | {
      ok: false;
      reason: "missing" | "unsupported_content" | "mixed" | "pdf_unreadable" | "pdf_too_many_pages" | "storage";
      /** Nº de páginas quando `pdf_too_many_pages` — para a mensagem ao usuário. */
      pdfPages?: number;
    };

/** S3 aguenta muitos requests; um teto evita rajada de 60 chamadas seriais. */
const CONCURRENCY = 6;

/** map com concorrência limitada, preservando a ordem dos resultados. */
async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let cursor = 0;
  async function worker(): Promise<void> {
    while (cursor < items.length) {
      const i = cursor++;
      out[i] = await fn(items[i]!, i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export async function finalizeImportedUpload(
  storage: StoragePort,
  input: FinalizeImportedInput,
): Promise<FinalizeImportedResult> {
  const { tenantId, patientId, recordId, fileCount } = input;
  const tmpKey = (i: number) => `tmp-imported/${tenantId}/${patientId}/${recordId}/${i}`;
  const finalKey = (i: number) => `imported/${tenantId}/${patientId}/${recordId}/${i}`;
  const indices = Array.from({ length: fileCount }, (_, i) => i);
  const cleanupTmp = () =>
    mapLimit(indices, CONCURRENCY, (i) => storage.deleteObject(tmpKey(i)).catch(() => undefined));

  // 1) MAGIC BYTES lidos de volta do S3 (só ~32 bytes por objeto, em paralelo).
  const heads = await mapLimit(indices, CONCURRENCY, (i) => storage.readRange(tmpKey(i), 0, 31));
  const mimes: ImportedRecordMime[] = [];
  for (const head of heads) {
    if (!head) {
      // Objeto não subiu (abandono / PUT falhou): recusa e limpa o que houver.
      await cleanupTmp();
      return { ok: false, reason: "missing" };
    }
    const mime = detectImportedMime(head);
    if (!mime) {
      // Ex.: header image/png assinado mas magic bytes de executável → recusado
      // e o objeto é APAGADO do S3 (nunca vira linha).
      await cleanupTmp();
      return { ok: false, reason: "unsupported_content" };
    }
    mimes.push(mime);
  }

  const hasPdf = mimes.some((m) => m === "application/pdf");
  if (hasPdf && fileCount > 1) {
    await cleanupTmp();
    return { ok: false, reason: "mixed" };
  }

  let pageCount = fileCount;
  const recordMime = mimes[0]!;
  if (hasPdf) {
    const bytes = await storage.readObject(tmpKey(0));
    if (!bytes) {
      await cleanupTmp();
      return { ok: false, reason: "missing" };
    }
    try {
      pageCount = (await PDFDocument.load(bytes, { updateMetadata: false })).getPageCount();
    } catch {
      await cleanupTmp();
      return { ok: false, reason: "pdf_unreadable" };
    }
    if (pageCount > MAX_IMPORTED_PDF_PAGES) {
      await cleanupTmp();
      return { ok: false, reason: "pdf_too_many_pages", pdfPages: pageCount };
    }
  }

  // 2) MOVE tmp → imported/, gravando o Content-Type DETECTADO (amendment 1).
  const copied: number[] = [];
  try {
    await mapLimit(indices, CONCURRENCY, async (i) => {
      await storage.copyObject(tmpKey(i), finalKey(i), mimes[i]!);
      copied.push(i);
    });
  } catch {
    await mapLimit(copied, CONCURRENCY, (i) =>
      storage.deleteObject(finalKey(i)).catch(() => undefined),
    );
    await cleanupTmp();
    return { ok: false, reason: "storage" };
  }
  await cleanupTmp();

  return {
    ok: true,
    mimeType: recordMime,
    pageCount,
    fileKey: `imported/${tenantId}/${patientId}/${recordId}/`,
  };
}
