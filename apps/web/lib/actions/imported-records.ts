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
  ReprocessImportedRecordSchema,
  UpdateImportedRecordExtractionSchema,
  UploadImportedRecordMetaSchema,
  type ImportedRecordMime,
} from "@repo/contracts";
import { StorageConfigError } from "@repo/core";
import { requireAppContext } from "@/lib/app-context";
import { getImportsQuota } from "@/lib/ai-quota";
import { buildQueue, buildStorage } from "@/lib/scribe-services";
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
 * - Sprint 2 (2.2): o registro nasce `PENDENTE` e a extração por IA é
 *   ENFILEIRADA aqui, DEPOIS de o gate de franquia `ai_imports` ter passado
 *   (recusar cedo, antes de subir arquivo e gastar chamada). O worker
 *   (/api/worker/import) leva de PENDENTE a PRONTA|FALHOU.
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

  // GATE de franquia ai_imports (2.2), ANTES de subir arquivo e enfileirar:
  // recusar cedo com mensagem de upgrade é melhor que gastar S3 e a chamada de
  // IA para falhar depois. Leitura por ANTECIPAÇÃO — o débito de verdade é
  // atômico no worker (consumeAiImport). Default do plano é `unlimited`, então
  // isto só barra quando um override baixou o teto (ou o mês estourou).
  if ((await getImportsQuota(ctx.tenantId)).exhausted) {
    return {
      ok: false,
      error:
        "Franquia de importações por IA esgotada neste mês. Amplie o plano para importar mais registros.",
    };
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
          // Sprint 2 (2.2): nasce PENDENTE e a extração é enfileirada logo abaixo,
          // após o commit. Setado EXPLICITAMENTE (não confia no default do banco,
          // que é PENDENTE mas divergia da action no Sprint 1 — A-2 do QA).
          extractionState: "PENDENTE",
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

  // Enfileira a extração DEPOIS do commit (o worker precisa achar a linha). Se o
  // enqueue falhar (QStash fora/config), o arquivo está salvo e a linha existe —
  // marca FALHOU com aviso e o médico reprocessa (reprocessImportedRecord). O
  // upload em si teve sucesso, então devolve ok: a extração é assíncrona.
  try {
    await buildQueue().enqueueImportExtractionJob({
      tenantId: ctx.tenantId,
      importedRecordId: recordId,
    });
  } catch (e) {
    console.error("[imported-records] falha ao enfileirar extração:", e);
    await withTenant(ctx.tenantId, (tx) =>
      tx.importedRecord.update({
        where: { id: recordId },
        data: {
          extractionState: "FALHOU",
          extractionError: "Não foi possível iniciar a extração. Use 'reprocessar'.",
        },
      }),
    ).catch(() => undefined);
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
      select: { fileKey: true, pageCount: true, mimeType: true, patientId: true },
    }),
  );
  if (!record) return { ok: false, error: "Registro não encontrado." };
  // Nº de OBJETOS no storage ≠ pageCount para PDF: um PDF é UM objeto
  // (`${fileKey}0`) com `pageCount` páginas INTERNAS; fotos são 1 objeto/página.
  // Sem isto, `pageIndex` 1..N-1 de um PDF presignaria uma chave inexistente.
  const objectCount = record.mimeType === "application/pdf" ? 1 : record.pageCount;
  if (pageIndex >= objectCount) return { ok: false, error: "Página inexistente." };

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

/**
 * EDIÇÃO da extração pelo médico (2.2/2.3). A extração é um índice editável, não
 * um registro assinado (D40): editável para SEMPRE, sem janela de 30 min e SEM
 * exigir autoria (qualquer profissional com `prontuario:create` corrige). Cada
 * salvamento gera AuditLog `imported_record.extraction_edited` na mesma
 * transação. `last-write-wins` é aceitável — os dois salvamentos ficam na trilha.
 *
 * A ESCRITA de `extraction` NÃO passa por clinical-access.ts (o guard cobre só
 * LEITURA de conteúdo); o metadado do estado é lido com `select` explícito, sem
 * o campo `extraction`.
 */
export async function updateImportedRecordExtraction(
  input: unknown,
): Promise<ActionResult> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "prontuario", "create")) {
    return { ok: false, error: "Somente profissionais de saúde editam a extração." };
  }
  if (!rateLimit(`imported-edit:${ctx.tenantId}:${ctx.userId}`, { max: 30, windowMs: 60_000 })) {
    return { ok: false, error: "Muitas edições em sequência. Aguarde um instante." };
  }

  const parsed = UpdateImportedRecordExtractionSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados da extração inválidos." };
  }
  const { importedRecordId, extraction } = parsed.data;

  const record = await withTenant(ctx.tenantId, (tx) =>
    tx.importedRecord.findUnique({
      where: { id: importedRecordId },
      select: { extractionState: true, patientId: true },
    }),
  );
  if (!record) return { ok: false, error: "Registro não encontrado." };
  // Em EXTRAINDO o worker ainda está escrevendo `extraction` — salvar por cima
  // seria corrida com o pipeline. 422: esperar o worker (api_spec).
  if (record.extractionState === "EXTRAINDO") {
    return { ok: false, error: "A extração ainda está em processamento. Aguarde concluir." };
  }

  await withTenant(ctx.tenantId, async (tx) => {
    await tx.importedRecord.update({
      where: { id: importedRecordId },
      data: { extraction },
    });
    await tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "imported_record.extraction_edited",
        metadata: { importedRecordId, patientId: record.patientId },
      },
    });
  });

  revalidatePath(`/pacientes/${record.patientId}`);
  return { ok: true };
}

/**
 * REPROCESSAR a extração (2.2/2.3). Um registro FALHOU (ou PRONTA, se o médico
 * quiser refazer) volta a PENDENTE e é re-enfileirado. Passa pelo mesmo gate de
 * franquia do upload (não sair reprocessando de graça) — o débito de verdade é
 * idempotente por `importedRecordId` no worker, então reprocessar o MESMO
 * registro não cobra de novo.
 */
export async function reprocessImportedRecord(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "prontuario", "create")) {
    return { ok: false, error: "Somente profissionais de saúde reprocessam a extração." };
  }
  if (!rateLimit(`imported-reprocess:${ctx.tenantId}:${ctx.userId}`, { max: 10, windowMs: 60_000 })) {
    return { ok: false, error: "Muitos reprocessamentos em sequência. Aguarde um minuto." };
  }
  if ((await getImportsQuota(ctx.tenantId)).exhausted) {
    return {
      ok: false,
      error: "Franquia de importações por IA esgotada neste mês. Amplie o plano para reprocessar.",
    };
  }

  const parsed = ReprocessImportedRecordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Requisição inválida." };
  const { importedRecordId } = parsed.data;

  const record = await withTenant(ctx.tenantId, (tx) =>
    tx.importedRecord.findUnique({
      where: { id: importedRecordId },
      select: { extractionState: true, patientId: true },
    }),
  );
  if (!record) return { ok: false, error: "Registro não encontrado." };
  // Já em processamento (PENDENTE/EXTRAINDO): não re-enfileirar por cima.
  if (record.extractionState === "PENDENTE" || record.extractionState === "EXTRAINDO") {
    return { ok: false, error: "A extração já está em processamento." };
  }

  await withTenant(ctx.tenantId, (tx) =>
    tx.importedRecord.update({
      where: { id: importedRecordId },
      data: { extractionState: "PENDENTE", extractionError: null },
    }),
  );

  try {
    await buildQueue().enqueueImportExtractionJob({
      tenantId: ctx.tenantId,
      importedRecordId,
    });
  } catch (e) {
    console.error("[imported-records] falha ao re-enfileirar extração:", e);
    await withTenant(ctx.tenantId, (tx) =>
      tx.importedRecord.update({
        where: { id: importedRecordId },
        data: {
          extractionState: "FALHOU",
          extractionError: "Não foi possível iniciar a extração. Tente novamente.",
        },
      }),
    ).catch(() => undefined);
    return { ok: false, error: "Não foi possível iniciar o reprocessamento. Tente novamente." };
  }

  revalidatePath(`/pacientes/${record.patientId}`);
  return { ok: true };
}
