"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { withTenant } from "@repo/db";
import {
  can,
  FinalizeImportedRecordSchema,
  GetImportedRecordUrlSchema,
  MAX_IMPORTED_FILE_BYTES,
  MAX_IMPORTED_PDF_PAGES,
  PresignImportedUploadSchema,
  ReprocessImportedRecordSchema,
  UpdateImportedRecordExtractionSchema,
  IMPORT_ENQUEUE_FAILURE,
  IMPORT_REENQUEUE_FAILURE,
} from "@repo/contracts";
import { finalizeImportedUpload, StorageConfigError, type FinalizeImportedResult } from "@repo/core";
import { requireAppContext } from "@/lib/app-context";
import { getImportsQuota, registerAiImportRetry, MAX_IMPORT_REPROCESS } from "@/lib/ai-quota";
import { buildQueue, buildStorage } from "@/lib/scribe-services";
import { rateLimit } from "@/lib/rate-limit";

type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

/**
 * ANEXO DE PRONTUÁRIO FÍSICO — upload por URL PRESIGNADA (B34).
 *
 * O arquivo NÃO trafega pela server action: a Vercel limita o corpo de action a
 * 1 MB por default (`next.config.ts` não sobrescreve), e uma foto A4 de celular
 * tem 2-5 MB — o contrato declara 15 MB, número que o transporte por action
 * nunca deixou honrar. Espelha o scribe (áudio), que resolveu o mesmo problema:
 *   1. `presignImportedUpload` valida papel/rate-limit/franquia/paciente/tetos e
 *      devolve N URLs PUT presignadas para `tmp-imported/`.
 *   2. o cliente sobe os arquivos DIRETO ao S3 (bypassa a Vercel).
 *   3. `finalizeImportedRecord` lê os bytes DE VOLTA (magic bytes por range,
 *      pageCount do PDF), move `tmp-imported/`→`imported/` e cria a linha.
 *
 * Invariantes preservadas: validação por MAGIC BYTES no SERVIDOR (o cliente
 * nunca é fonte de verdade — a lógica testável vive em `finalizeImportedUpload`
 * de @repo/core), homogeneidade (fotos OU 1 PDF), D40 (arquivo original
 * byte-a-byte), o guard F4, a badge de D41 e o rate limit por tenant.
 */
export async function presignImportedUpload(input: unknown): Promise<
  ActionResult<{ recordId: string; uploads: { index: number; url: string; contentType: string }[] }>
> {
  const ctx = await requireAppContext();
  // Anexar prontuário é ato clínico — SECRETARIA não pode (matriz §3.1).
  if (!can(ctx.memberRole, "prontuario", "create")) {
    return { ok: false, error: "Somente profissionais de saúde anexam registros ao prontuário." };
  }
  // Piso por tenant+usuário: insider autenticado ou sessão roubada não presigna
  // em laço. Aqui, ANTES de gerar URLs (é onde o custo começa).
  if (
    !(await rateLimit(`imported-upload:${ctx.tenantId}:${ctx.userId}`, {
      max: 10,
      windowMs: 60_000,
      // "write": presigna URLs e enfileira processamento de IA — sessão
      // roubada não deve continuar em laço só porque o Upstash caiu.
      kind: "write",
    }))
  ) {
    return { ok: false, error: "Muitos envios em sequência. Aguarde um minuto e tente de novo." };
  }
  // GATE de franquia ai_imports (2.2), ANTES de presignar/subir/enfileirar.
  if ((await getImportsQuota(ctx.tenantId)).exhausted) {
    return {
      ok: false,
      error:
        "Franquia de importações por IA esgotada neste mês. Amplie o plano para importar mais registros.",
    };
  }

  const parsed = PresignImportedUploadSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados do upload inválidos." };
  }
  const { patientId, files } = parsed.data;

  // Teto de tamanho ANTES de presignar. O S3 impõe o ContentLength assinado por
  // arquivo (o cliente não sobe mais do que declarou); aqui a gente recusa cedo
  // uma declaração acima de 15 MB.
  if (files.some((f) => f.size > MAX_IMPORTED_FILE_BYTES)) {
    return { ok: false, error: "Cada arquivo deve ter no máximo 15 MB. Reduza e tente de novo." };
  }

  // O paciente tem que existir NESTE tenant (RLS torna cross-tenant invisível →
  // 404 sem revelar existência).
  const patient = await withTenant(ctx.tenantId, (tx) =>
    tx.patient.findUnique({ where: { id: patientId }, select: { id: true } }),
  );
  if (!patient) return { ok: false, error: "Paciente não encontrado." };

  let storage: ReturnType<typeof buildStorage>;
  try {
    storage = buildStorage();
  } catch (e) {
    if (e instanceof StorageConfigError) {
      return { ok: false, error: "Armazenamento de arquivos não configurado. Avise o suporte." };
    }
    return { ok: false, error: "Falha ao preparar o envio do arquivo." };
  }

  // recordId é o TOKEN DE CAPACIDADE do upload: gerado NO SERVIDOR, imprevisível
  // (randomUUID). Não há sessão amarrando presign↔finalize — a segurança vem de
  // o id ser inadivinhável + o create com id como PK barrar replay. NÃO trocar
  // por sequencial (ver FinalizeImportedRecordSchema em @repo/contracts).
  const recordId = randomUUID();
  const uploads = await Promise.all(
    files.map(async (f, index) => {
      // contentType do OBJETO tmp: o declarado (ou octet-stream p/ HEIC sem type).
      // O finalize regrava o mime DETECTADO ao mover para imported/.
      const contentType = f.mimeType || "application/octet-stream";
      const { url } = await storage.getUploadUrl({
        key: `tmp-imported/${ctx.tenantId}/${patientId}/${recordId}/${index}`,
        contentType,
        contentLength: f.size,
      });
      return { index, url, contentType };
    }),
  );
  return { ok: true, data: { recordId, uploads } };
}

/**
 * Finaliza o upload presignado: valida os objetos de `tmp-imported/` LENDO OS
 * BYTES DE VOLTA (o cliente nunca é fonte de verdade), move para `imported/` com
 * o Content-Type detectado, cria a linha + AuditLog e enfileira a extração.
 */
export async function finalizeImportedRecord(input: unknown): Promise<
  ActionResult<{ importedRecordId: string; pageCount: number }>
> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "prontuario", "create")) {
    return { ok: false, error: "Somente profissionais de saúde anexam registros ao prontuário." };
  }
  const parsed = FinalizeImportedRecordSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados do registro inválidos." };
  }
  const { patientId, title, sourceDate, recordId, fileCount } = parsed.data;

  if ((await getImportsQuota(ctx.tenantId)).exhausted) {
    return {
      ok: false,
      error:
        "Franquia de importações por IA esgotada neste mês. Amplie o plano para importar mais registros.",
    };
  }
  const patient = await withTenant(ctx.tenantId, (tx) =>
    tx.patient.findUnique({ where: { id: patientId }, select: { id: true } }),
  );
  if (!patient) return { ok: false, error: "Paciente não encontrado." };

  let storage: ReturnType<typeof buildStorage>;
  try {
    storage = buildStorage();
  } catch (e) {
    if (e instanceof StorageConfigError) {
      return { ok: false, error: "Armazenamento de arquivos não configurado. Avise o suporte." };
    }
    return { ok: false, error: "Falha ao finalizar o envio." };
  }

  // Valida os bytes de volta + move tmp→imported/ (lógica testável em @repo/core).
  const result = await finalizeImportedUpload(storage, {
    tenantId: ctx.tenantId,
    patientId,
    recordId,
    fileCount,
  });
  if (!result.ok) return { ok: false, error: finalizeErrorMessage(result) };

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      await tx.importedRecord.create({
        data: {
          id: recordId,
          tenantId: ctx.tenantId,
          patientId,
          title,
          fileKey: result.fileKey,
          mimeType: result.mimeType,
          pageCount: result.pageCount,
          sourceDate,
          uploadedBy: ctx.userId,
          // Nasce PENDENTE (A-2); a extração é enfileirada após o commit.
          extractionState: "PENDENTE",
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "imported_record.uploaded",
          metadata: {
            importedRecordId: recordId,
            patientId,
            pageCount: result.pageCount,
            mimeType: result.mimeType,
          },
        },
      });
    });
  } catch {
    // A linha não nasceu: apaga os objetos já movidos para imported/ (sem órfão).
    await Promise.all(
      Array.from({ length: fileCount }, (_, i) =>
        storage
          .deleteObject(`imported/${ctx.tenantId}/${patientId}/${recordId}/${i}`)
          .catch(() => undefined),
      ),
    );
    return { ok: false, error: "Não foi possível salvar o registro. Tente novamente." };
  }

  // Enfileira a extração DEPOIS do commit (o worker precisa achar a linha). Se o
  // enqueue falhar (QStash fora/config), o arquivo está salvo e a linha existe —
  // marca FALHOU com aviso e o médico reprocessa. O upload teve sucesso (ok).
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
          extractionError: IMPORT_ENQUEUE_FAILURE,
        },
      }),
    ).catch(() => undefined);
  }

  revalidatePath(`/pacientes/${patientId}`);
  return { ok: true, data: { importedRecordId: recordId, pageCount: result.pageCount } };
}

/** Traduz o motivo de recusa do finalize (core) para a mensagem ao usuário. */
function finalizeErrorMessage(result: Extract<FinalizeImportedResult, { ok: false }>): string {
  switch (result.reason) {
    case "missing":
      return "Não encontramos o arquivo enviado. Tente anexar de novo.";
    case "unsupported_content":
      return "O conteúdo de um arquivo não corresponde a um formato aceito (PDF ou foto).";
    case "mixed":
      return "Um registro é um conjunto de fotos OU um único PDF — não os dois na mesma chamada.";
    case "pdf_unreadable":
      return "Não foi possível ler o PDF (pode estar protegido ou corrompido).";
    case "pdf_too_many_pages":
      return `O PDF tem ${result.pdfPages} páginas — o limite por registro é ${MAX_IMPORTED_PDF_PAGES}.`;
    default:
      return "Falha ao finalizar o envio. Tente novamente.";
  }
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
  if (
    !(await rateLimit(`imported-edit:${ctx.tenantId}:${ctx.userId}`, {
      max: 30,
      windowMs: 60_000,
      // "write": edita a extração clínica do prontuário.
      kind: "write",
    }))
  ) {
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
  if (
    !(await rateLimit(`imported-reprocess:${ctx.tenantId}:${ctx.userId}`, {
      max: 10,
      windowMs: 60_000,
      // "write": reenfileira processamento de IA — mesmo custo do upload.
      kind: "write",
    }))
  ) {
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

  // Teto por REGISTRO (B44): a franquia é idempotente por registro, então não
  // segura reprocessamentos repetidos do mesmo — cada um queima crédito de IA.
  // A reserva é atômica e vem ANTES de virar PENDENTE/enfileirar.
  if (!(await registerAiImportRetry(ctx.tenantId, importedRecordId)).allowed) {
    return {
      ok: false,
      error: `Este registro já foi reprocessado ${MAX_IMPORT_REPROCESS} vezes. Edite a extração à mão ou anexe a foto de novo.`,
    };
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
          extractionError: IMPORT_REENQUEUE_FAILURE,
        },
      }),
    ).catch(() => undefined);
    return { ok: false, error: "Não foi possível iniciar o reprocessamento. Tente novamente." };
  }

  revalidatePath(`/pacientes/${record.patientId}`);
  return { ok: true };
}
