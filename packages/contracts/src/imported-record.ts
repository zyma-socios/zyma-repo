import { z } from "zod";
import { StructuredProntuarioSchema } from "./prontuario";

/**
 * Contratos do REGISTRO CLÍNICO IMPORTADO (SPEC-WEB-SITE Sprint 1, D40/D42).
 *
 * Aqui mora a definição de "arquivo válido" que o servidor cobra na borda: a
 * allowlist de mime, os tetos e — o núcleo de segurança — o detector de mime
 * POR MAGIC BYTES. O header enviado pelo navegador é palpite do cliente; só o
 * conteúdo prova o que o arquivo é (upload de dado de saúde → o piso de
 * verificar-seguranca sobe a full). Pure e sem dep: roda no unit test.
 */

/**
 * Texto ÚNICO da badge de origem (D41). As QUATRO superfícies — ficha do
 * paciente, visualizador, PDF do pacote e exportação clínica — referenciam
 * ESTA constante para nunca divergirem. Mora em contracts (domínio) e não no
 * componente React justamente para ser a fonte única, testável sem DOM.
 */
export const IMPORTED_RECORD_BADGE_TEXT =
  "Importado — não passou pela aprovação da Zyma";

/** Estados de extração — espelha o enum ImportedRecordState do Prisma. */
export const ImportedRecordStateSchema = z.enum([
  "PENDENTE",
  "EXTRAINDO",
  "PRONTA",
  "FALHOU",
  "SEM_EXTRACAO",
]);
export type ImportedRecordState = z.infer<typeof ImportedRecordStateSchema>;

/**
 * Tipos aceitos no anexo de prontuário físico: foto de celular (JPEG/PNG/WEBP/
 * HEIC/HEIF) ou PDF escaneado. HEIC entra porque é o default do iPhone — o
 * navegador não renderiza nativo, então a UI oferece download (lição da 1.3).
 */
export const IMPORTED_RECORD_MIME_ALLOWLIST = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
] as const;
export type ImportedRecordMime = (typeof IMPORTED_RECORD_MIME_ALLOWLIST)[number];

/** Teto por arquivo — rejeitado por `file.size` ANTES de ler o corpo. */
export const MAX_IMPORTED_FILE_BYTES = 15 * 1024 * 1024; // 15 MB
/** Teto de arquivos por chamada (é o registro de UM paciente, não o acervo). */
export const MAX_IMPORTED_FILES = 20;
/** Teto de páginas internas de um PDF (mesmo espírito do teto de arquivos). */
export const MAX_IMPORTED_PDF_PAGES = 20;

/** Extensão canônica de cada mime — só para rótulo/nome amigável, não para a chave. */
export const IMPORTED_MIME_EXTENSION: Record<ImportedRecordMime, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
};

/**
 * Metadados do upload. Os ARQUIVOS vêm no FormData e são validados por magic
 * bytes (não por este schema) — Zod cobre só os campos escalares.
 */
export const UploadImportedRecordMetaSchema = z.object({
  patientId: z.string().min(1),
  title: z.string().trim().min(1, "Dê um título ao registro.").max(200),
  /**
   * Data ESCRITA NO PAPEL (não é o createdAt). Opcional; o formulário pode
   * mandar "" → null. Nunca no futuro: papel não se escreve amanhã.
   */
  sourceDate: z
    .string()
    .nullish()
    .transform((v) => (typeof v === "string" && v.trim() ? new Date(v.trim()) : null))
    .refine(
      (d) => d === null || (!Number.isNaN(d.getTime()) && d.getTime() <= Date.now()),
      "A data do documento é inválida ou está no futuro.",
    ),
});
export type UploadImportedRecordMeta = z.infer<typeof UploadImportedRecordMetaSchema>;

/** Entrada da geração de signed URL — página opcional (0-based) do registro. */
export const GetImportedRecordUrlSchema = z.object({
  importedRecordId: z.string().min(1),
  pageIndex: z.number().int().min(0).optional(),
});
export type GetImportedRecordUrlInput = z.infer<typeof GetImportedRecordUrlSchema>;

/**
 * Entrada da edição da extração pelo médico (2.3/2.2). `extraction` é validada
 * contra o schema dos 13 campos canônicos — chave fora dele é DESCARTADA na
 * borda (z.object faz strip), então não se grava campo fantasma. Editável para
 * SEMPRE, sem janela de 30 min: NÃO é registro médico-legal assinado (D40).
 */
export const UpdateImportedRecordExtractionSchema = z.object({
  importedRecordId: z.string().min(1),
  extraction: StructuredProntuarioSchema,
});
export type UpdateImportedRecordExtractionInput = z.infer<
  typeof UpdateImportedRecordExtractionSchema
>;

/** Entrada do reprocessamento — um registro FALHOU (ou PRONTA) volta à fila. */
export const ReprocessImportedRecordSchema = z.object({
  importedRecordId: z.string().min(1),
});
export type ReprocessImportedRecordInput = z.infer<typeof ReprocessImportedRecordSchema>;

/* ── Detecção de mime por MAGIC BYTES ─────────────────────────────────────
 *
 * Núcleo de segurança do upload: o servidor NÃO confia no `file.type` (header
 * do cliente). Um .exe renomeado para .png, ou um .zip renomeado para .pdf,
 * têm header mentiroso e assinatura de bytes verdadeira — só a assinatura vale.
 */

function matchesAscii(bytes: Uint8Array, offset: number, ascii: string): boolean {
  for (let i = 0; i < ascii.length; i++) {
    if (bytes[offset + i] !== ascii.charCodeAt(i)) return false;
  }
  return true;
}

function matchesBytes(bytes: Uint8Array, offset: number, signature: readonly number[]): boolean {
  for (let i = 0; i < signature.length; i++) {
    if (bytes[offset + i] !== signature[i]) return false;
  }
  return true;
}

/** Brands ISO-BMFF (o "ftyp" em offset 4) que identificam HEIC/HEIF. */
const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs"]);
const HEIF_BRANDS = new Set(["mif1", "msf1", "heif"]);

/**
 * Detecta o mime REAL pelos primeiros bytes. Devolve um mime da allowlist ou
 * `null` quando o conteúdo não é um formato aceito (a base do 422).
 */
export function detectImportedMime(bytes: Uint8Array): ImportedRecordMime | null {
  // PDF: "%PDF-"
  if (matchesAscii(bytes, 0, "%PDF-")) return "application/pdf";
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (matchesBytes(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  // JPEG: FF D8 FF
  if (matchesBytes(bytes, 0, [0xff, 0xd8, 0xff])) return "image/jpeg";
  // WEBP: "RIFF"????"WEBP"
  if (matchesAscii(bytes, 0, "RIFF") && matchesAscii(bytes, 8, "WEBP")) return "image/webp";
  // HEIC/HEIF: caixa ISO-BMFF com "ftyp" em offset 4 e brand em 8..12.
  if (matchesAscii(bytes, 4, "ftyp")) {
    const brand = String.fromCharCode(
      bytes[8] ?? 0,
      bytes[9] ?? 0,
      bytes[10] ?? 0,
      bytes[11] ?? 0,
    );
    if (HEIC_BRANDS.has(brand)) return "image/heic";
    if (HEIF_BRANDS.has(brand)) return "image/heif";
  }
  return null;
}

export type ImportedFileVerdict =
  | { ok: true; mime: ImportedRecordMime }
  | { ok: false; reason: "empty" | "too_large" | "unsupported_content" };

/**
 * Veredito completo de um arquivo pelos BYTES. O teto de tamanho também é
 * checado por `file.size` na action ANTES de ler o corpo; aqui fica a defesa
 * em profundidade (e o que o unit test consegue exercer sem inflar memória).
 */
export function verifyImportedFile(bytes: Uint8Array): ImportedFileVerdict {
  if (bytes.byteLength === 0) return { ok: false, reason: "empty" };
  if (bytes.byteLength > MAX_IMPORTED_FILE_BYTES) return { ok: false, reason: "too_large" };
  const mime = detectImportedMime(bytes);
  if (!mime) return { ok: false, reason: "unsupported_content" };
  return { ok: true, mime };
}

/** Um registro é OU um conjunto de imagens OU um único PDF (mimeType único). */
export function isImageMime(mime: ImportedRecordMime): boolean {
  return mime !== "application/pdf";
}

/* ── Upload por URL presignada (B34) ───────────────────────────────────────
 *
 * O upload NÃO passa pela server action: a Vercel limita o corpo de action a
 * 1 MB por default e uma foto A4 de celular tem 2-5 MB (o transporte nunca
 * deixou honrar MAX_IMPORTED_FILE_BYTES=15MB). Espelha o scribe: o cliente sobe
 * DIRETO ao S3 por PUT presignado (prefixo `tmp-imported/`), e a action
 * `finalizeImportedRecord` valida os bytes de volta e cria a linha.
 */
export const PresignImportedUploadSchema = z.object({
  patientId: z.string().min(1),
  files: z
    .array(
      z.object({
        /** mime DECLARADO pelo cliente — só o rótulo do objeto tmp; a verdade é o
         *  `detectImportedMime` sobre os bytes no finalize. Pode vir vazio (HEIC
         *  do iPhone), então NÃO é gateado aqui. */
        mimeType: z.string(),
        /** Tamanho real do arquivo, assinado no `ContentLength` do PUT — o S3
         *  recusa corpo de outro tamanho. Validado <= MAX_IMPORTED_FILE_BYTES na
         *  action ANTES de presignar. */
        size: z.number().int().positive(),
      }),
    )
    .min(1)
    .max(MAX_IMPORTED_FILES),
});
export type PresignImportedUploadInput = z.infer<typeof PresignImportedUploadSchema>;

/**
 * Finalize do upload presignado: valida os objetos em `tmp-imported/` e cria a
 * linha.
 *
 * `recordId` é um TOKEN DE CAPACIDADE gerado NO SERVIDOR no presign (randomUUID,
 * imprevisível). Não há amarração explícita entre quem presignou e quem
 * finaliza — a segurança vem de o id ser INADIVINHÁVEL + o `create` com id como
 * PK barrar replay. NÃO trocar por sequencial. O charset restrito também protege
 * a chave do storage contra path traversal (mesmo cuidado do scribe).
 */
export const FinalizeImportedRecordSchema = UploadImportedRecordMetaSchema.extend({
  recordId: z.string().regex(/^[A-Za-z0-9-]+$/, "Registro inválido."),
  fileCount: z.number().int().min(1).max(MAX_IMPORTED_FILES),
});
export type FinalizeImportedRecordInput = z.infer<typeof FinalizeImportedRecordSchema>;

/* ── Job de extração por IA (Sprint 2, feature 2.2) ────────────────────────
 *
 * Payload do job de extração na fila do QStash. Espelha
 * `ClinicalExportJobPayloadSchema` (clinical-export.ts): SÓ IDs. O worker relê
 * `fileKey`, `mimeType` e `pageCount` do próprio `ImportedRecord` sob RLS
 * (correcoes_apos_sprint_1) — passar a lista de chaves no payload duplicaria a
 * verdade e abriria espaço para drift. O `tenantId` viaja apenas para abrir o
 * contexto RLS no worker; o registro precisa existir DENTRO dele, então uma
 * mensagem forjada não alcança dado de outro tenant.
 */
export const ImportJobSchema = z.object({
  tenantId: z.string().min(1),
  importedRecordId: z.string().min(1),
  /**
   * Reservado (Sprint 3, migração em lote): quando um registro muito grande for
   * fatiado em VÁRIOS jobs — um por lote de páginas — este índice diz qual lote
   * este job processa. Hoje o worker extrai o registro INTEIRO numa única
   * invocação, com batching interno de 5 páginas por chamada de LLM, então o
   * campo é opcional e ainda não altera o comportamento.
   */
  lote: z.number().int().min(0).optional(),
});
export type ImportJob = z.infer<typeof ImportJobSchema>;
