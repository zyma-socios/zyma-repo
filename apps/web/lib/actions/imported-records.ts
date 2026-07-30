"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { PDFDocument } from "pdf-lib";
import { withTenant } from "@repo/db";
import {
  can,
  detectImportedMime,
  GetImportedRecordUrlSchema,
  MAX_IMPORTED_FILE_BYTES,
  MAX_IMPORTED_FILES,
  MAX_IMPORTED_PDF_PAGES,
  UploadImportedRecordMetaSchema,
  type ImportedRecordMime,
} from "@repo/contracts";
import { StorageConfigError } from "@repo/core";
import { requireAppContext } from "@/lib/app-context";
import { buildStorage } from "@/lib/scribe-services";
import { rateLimit } from "@/lib/rate-limit";

type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

/**
 * ANEXO DE PRONTUÁRIO FÍSICO (SPEC-WEB-SITE Sprint 1). Espelha o padrão de
 * uploadFinanceAttachment (allowlist, teto, storage → linha + AuditLog), com a
 * barra mais alta que dado de saúde exige: validação por MAGIC BYTES (não pelo
 * header do cliente) e a linha só nasce DEPOIS do storage ter sucesso.
 *
 * Decisões desta feature:
 * - Um registro é UM conjunto de fotos OU um único PDF — o modelo tem um só
 *   `mimeType`. Multi-página vive sob o PREFIXO `fileKey` (D40 preserva cada
 *   arquivo ORIGINAL byte-a-byte, sem re-encodar as fotos num PDF).
 * - Nasce `SEM_EXTRACAO`: o Sprint 1 não tem pipeline de IA. O Sprint 2 troca
 *   para PENDENTE e enfileira a extração.
 * - A chave da página é `{fileKey}{índice}` (sem extensão): o nome do arquivo
 *   do cliente NUNCA entra na chave, então o vetor de path traversal via nome
 *   (que a financeiro.ts sanitiza) aqui nem existe.
 */
export async function uploadImportedRecord(formData: FormData): Promise<
  ActionResult<{ importedRecordId: string; pageCount: number }>
> {
  const ctx = await requireAppContext();
  // Anexar prontuário é ato clínico — SECRETARIA não pode (matriz §3.1).
  if (!can(ctx.memberRole, "prontuario", "create")) {
    return { ok: false, error: "Somente profissionais de saúde anexam registros ao prontuário." };
  }

  // Piso por tenant+usuário (o `429` do api_spec). Upload de arquivo clínico é
  // caro (20×15 MB por chamada; S3 free tier), então um insider autenticado ou
  // uma sessão roubada não pode enfileirar em laço. O teto final por LOTE de
  // migração é decisão P11 (Sprint 3); este é só o freio de abuso.
  if (!rateLimit(`imported-upload:${ctx.tenantId}:${ctx.userId}`, { max: 10, windowMs: 60_000 })) {
    return { ok: false, error: "Muitos envios em sequência. Aguarde um minuto e tente de novo." };
  }

  const parsed = UploadImportedRecordMetaSchema.safeParse({
    patientId: formData.get("patientId"),
    title: formData.get("title"),
    sourceDate: formData.get("sourceDate"),
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados do registro inválidos." };
  }
  const { patientId, title, sourceDate } = parsed.data;

  const files = formData.getAll("files").filter((f): f is File => f instanceof File);
  if (files.length === 0) return { ok: false, error: "Anexe ao menos um arquivo." };
  if (files.length > MAX_IMPORTED_FILES) {
    return { ok: false, error: `Máximo de ${MAX_IMPORTED_FILES} arquivos por registro.` };
  }

  // Validação por arquivo. Tamanho vem de `file.size` (metadado) — rejeita ANTES
  // de ler o corpo. O mime vem dos primeiros bytes, não do header do cliente.
  const heads: { file: File; mime: ImportedRecordMime }[] = [];
  for (const file of files) {
    if (file.size === 0) return { ok: false, error: "Um dos arquivos está vazio." };
    if (file.size > MAX_IMPORTED_FILE_BYTES) {
      return { ok: false, error: "Cada arquivo deve ter no máximo 15 MB. Reduza e tente de novo." };
    }
    const head = new Uint8Array(await file.slice(0, 32).arrayBuffer());
    const mime = detectImportedMime(head);
    if (!mime) {
      return {
        ok: false,
        error: "O conteúdo de um arquivo não corresponde a um formato aceito (PDF ou foto).",
      };
    }
    heads.push({ file, mime });
  }
  const firstHead = heads[0];
  if (!firstHead) return { ok: false, error: "Anexe ao menos um arquivo." };

  // Um registro é homogêneo: OU só imagens, OU um único PDF (mimeType único).
  const hasPdf = heads.some((h) => h.mime === "application/pdf");
  if (hasPdf && heads.length > 1) {
    return {
      ok: false,
      error: "Um registro é um conjunto de fotos OU um único PDF — não os dois na mesma chamada.",
    };
  }

  let pageCount = heads.length;
  const recordMime = firstHead.mime;

  // PDF único: conta as páginas internas (o teto de 20 é do paciente, não do
  // acervo da clínica) e reaproveita os bytes já lidos para o upload.
  let pdfBytes: Uint8Array | null = null;
  if (hasPdf) {
    pdfBytes = new Uint8Array(await firstHead.file.arrayBuffer());
    try {
      const doc = await PDFDocument.load(pdfBytes, { updateMetadata: false });
      pageCount = doc.getPageCount();
    } catch {
      return { ok: false, error: "Não foi possível ler o PDF (pode estar protegido ou corrompido)." };
    }
    if (pageCount > MAX_IMPORTED_PDF_PAGES) {
      return {
        ok: false,
        error: `O PDF tem ${pageCount} páginas — o limite por registro é ${MAX_IMPORTED_PDF_PAGES}.`,
      };
    }
  }

  const recordId = randomUUID();
  const fileKey = `imported/${ctx.tenantId}/${patientId}/${recordId}/`;

  // O paciente tem que existir NESTE tenant (RLS torna cross-tenant invisível →
  // 404 sem revelar existência). Confere antes de subir arquivo à toa.
  const patient = await withTenant(ctx.tenantId, (tx) =>
    tx.patient.findUnique({ where: { id: patientId }, select: { id: true } }),
  );
  if (!patient) return { ok: false, error: "Paciente não encontrado." };

  // Storage primeiro; a linha só nasce se TODAS as páginas subirem. Órfãos de
  // uma falha parcial são apagados (best-effort) para não deixar lixo no S3.
  let storage: ReturnType<typeof buildStorage>;
  try {
    storage = buildStorage();
  } catch (e) {
    if (e instanceof StorageConfigError) {
      return { ok: false, error: "Armazenamento de arquivos não configurado. Avise o suporte." };
    }
    return { ok: false, error: "Falha ao preparar o envio do arquivo." };
  }

  const uploadedKeys: string[] = [];
  try {
    for (const [i, head] of heads.entries()) {
      const bytes =
        i === 0 && pdfBytes ? pdfBytes : new Uint8Array(await head.file.arrayBuffer());
      const key = `${fileKey}${i}`;
      await storage.putObject({ key, contentType: head.mime }, bytes);
      uploadedKeys.push(key);
    }
  } catch {
    await Promise.all(uploadedKeys.map((k) => storage.deleteObject(k).catch(() => undefined)));
    return { ok: false, error: "Falha ao enviar o arquivo. Tente novamente." };
  }

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      await tx.importedRecord.create({
        data: {
          id: recordId,
          tenantId: ctx.tenantId,
          patientId,
          title,
          fileKey,
          mimeType: recordMime,
          pageCount,
          sourceDate,
          uploadedBy: ctx.userId,
          // Sprint 1 não extrai (sem IA). Sprint 2 nasce PENDENTE e enfileira.
          extractionState: "SEM_EXTRACAO",
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "imported_record.uploaded",
          metadata: { importedRecordId: recordId, patientId, pageCount, mimeType: recordMime },
        },
      });
    });
  } catch {
    // A linha não nasceu: apaga os arquivos para não deixar órfão no S3.
    await Promise.all(uploadedKeys.map((k) => storage.deleteObject(k).catch(() => undefined)));
    return { ok: false, error: "Não foi possível salvar o registro. Tente novamente." };
  }

  revalidatePath(`/pacientes/${patientId}`);
  return { ok: true, data: { importedRecordId: recordId, pageCount } };
}

/**
 * Signed URL curta (900s) de UMA página do registro. Conteúdo clínico:
 * `prontuario:read_content` + AuditLog em toda emissão (espelha getDocumentUrl).
 */
export async function getImportedRecordUrl(
  input: unknown,
): Promise<ActionResult<{ url: string; expiresIn: number }>> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "prontuario", "read_content")) {
    return { ok: false, error: "Você não tem acesso ao conteúdo clínico deste paciente." };
  }
  const parsed = GetImportedRecordUrlSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Requisição inválida." };
  const { importedRecordId, pageIndex = 0 } = parsed.data;

  const record = await withTenant(ctx.tenantId, (tx) =>
    tx.importedRecord.findUnique({
      where: { id: importedRecordId },
      select: { fileKey: true, pageCount: true, patientId: true },
    }),
  );
  if (!record) return { ok: false, error: "Registro não encontrado." };
  if (pageIndex >= record.pageCount) return { ok: false, error: "Página inexistente." };

  let url: string;
  let expiresIn: number;
  try {
    const signed = await buildStorage().getDownloadUrl(`${record.fileKey}${pageIndex}`, 900);
    url = signed.url;
    expiresIn = signed.expiresIn;
  } catch (e) {
    if (e instanceof StorageConfigError) {
      return { ok: false, error: "Armazenamento de arquivos não configurado. Avise o suporte." };
    }
    return { ok: false, error: "Não foi possível gerar o link do arquivo." };
  }

  await withTenant(ctx.tenantId, (tx) =>
    tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "imported_record.downloaded",
        metadata: { importedRecordId, patientId: record.patientId, pageIndex },
      },
    }),
  );

  return { ok: true, data: { url, expiresIn } };
}
