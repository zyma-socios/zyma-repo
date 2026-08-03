import { describe, expect, it } from "vitest";
import {
  detectImportedMime,
  FinalizeImportedRecordSchema,
  GetImportedRecordUrlSchema,
  IMPORTED_RECORD_BADGE_TEXT,
  ImportJobSchema,
  MAX_IMPORTED_FILE_BYTES,
  PresignImportedUploadSchema,
  UploadImportedRecordMetaSchema,
  verifyImportedFile,
} from "./imported-record";

describe("IMPORTED_RECORD_BADGE_TEXT — texto único da badge de origem (D41)", () => {
  it("é o texto exato acordado e não pode virar vazio num refactor", () => {
    expect(IMPORTED_RECORD_BADGE_TEXT).toBe("Importado — não passou pela aprovação da Zyma");
    expect(IMPORTED_RECORD_BADGE_TEXT.length).toBeGreaterThan(0);
  });
});

describe("ImportJobSchema — payload do worker de extração (2.2)", () => {
  it("aceita o payload mínimo (só IDs) — o worker relê o resto do registro", () => {
    const parsed = ImportJobSchema.safeParse({ tenantId: "t1", importedRecordId: "rec1" });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.lote).toBeUndefined();
  });

  it("aceita `lote` opcional (reservado à migração em lote do Sprint 3)", () => {
    const parsed = ImportJobSchema.safeParse({
      tenantId: "t1",
      importedRecordId: "rec1",
      lote: 2,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.lote).toBe(2);
  });

  it("NÃO carrega lista de chaves — o worker lê fileKey/pageCount/mimeType do registro", () => {
    // Chaves extras são descartadas na borda (z.object faz strip): o payload é
    // deliberadamente só IDs, para não duplicar a verdade do storage (drift).
    const parsed = ImportJobSchema.parse({
      tenantId: "t1",
      importedRecordId: "rec1",
      fileKeys: ["imported/t1/p1/rec1/0"],
    } as unknown);
    expect(parsed).not.toHaveProperty("fileKeys");
  });

  it("recusa tenantId ou importedRecordId vazios", () => {
    expect(ImportJobSchema.safeParse({ tenantId: "", importedRecordId: "rec1" }).success).toBe(false);
    expect(ImportJobSchema.safeParse({ tenantId: "t1", importedRecordId: "" }).success).toBe(false);
    expect(ImportJobSchema.safeParse({ importedRecordId: "rec1" }).success).toBe(false);
  });

  it("recusa `lote` negativo ou fracionário", () => {
    expect(
      ImportJobSchema.safeParse({ tenantId: "t1", importedRecordId: "r", lote: -1 }).success,
    ).toBe(false);
    expect(
      ImportJobSchema.safeParse({ tenantId: "t1", importedRecordId: "r", lote: 1.5 }).success,
    ).toBe(false);
  });
});

/** Monta um buffer com uma assinatura em offset 0 e enche o resto. */
function withSignature(...sig: number[]): Uint8Array {
  const b = new Uint8Array(64);
  b.set(sig, 0);
  return b;
}

const PDF = withSignature(0x25, 0x50, 0x44, 0x46, 0x2d); // "%PDF-"
const PNG = withSignature(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const JPEG = withSignature(0xff, 0xd8, 0xff, 0xe0);

function riffWebp(): Uint8Array {
  const b = new Uint8Array(64);
  b.set([0x52, 0x49, 0x46, 0x46], 0); // "RIFF"
  b.set([0x57, 0x45, 0x42, 0x50], 8); // "WEBP"
  return b;
}

function heifWith(brand: string): Uint8Array {
  const b = new Uint8Array(64);
  b.set([0x00, 0x00, 0x00, 0x18], 0); // box size
  b.set([0x66, 0x74, 0x79, 0x70], 4); // "ftyp"
  for (let i = 0; i < 4; i++) b[8 + i] = brand.charCodeAt(i);
  return b;
}

describe("detectImportedMime — a verdade é o conteúdo, não o header", () => {
  it("reconhece os formatos da allowlist pelos magic bytes", () => {
    expect(detectImportedMime(PDF)).toBe("application/pdf");
    expect(detectImportedMime(PNG)).toBe("image/png");
    expect(detectImportedMime(JPEG)).toBe("image/jpeg");
    expect(detectImportedMime(riffWebp())).toBe("image/webp");
    expect(detectImportedMime(heifWith("heic"))).toBe("image/heic");
    expect(detectImportedMime(heifWith("mif1"))).toBe("image/heif");
  });

  it("executável disfarçado de imagem → null (base do 422)", () => {
    // Header MZ de executável Windows — o cliente jurou que era PNG.
    const fakeExe = withSignature(0x4d, 0x5a, 0x90, 0x00);
    expect(detectImportedMime(fakeExe)).toBeNull();
  });

  it("ZIP renomeado para .pdf → null (magic bytes PK pegam)", () => {
    const fakeZip = withSignature(0x50, 0x4b, 0x03, 0x04);
    expect(detectImportedMime(fakeZip)).toBeNull();
  });

  it("RIFF que não é WEBP (ex.: WAV) → null", () => {
    const b = new Uint8Array(64);
    b.set([0x52, 0x49, 0x46, 0x46], 0); // "RIFF"
    b.set([0x57, 0x41, 0x56, 0x45], 8); // "WAVE"
    expect(detectImportedMime(b)).toBeNull();
  });
});

describe("verifyImportedFile — veredito por bytes", () => {
  it("arquivo válido devolve o mime detectado", () => {
    expect(verifyImportedFile(JPEG)).toEqual({ ok: true, mime: "image/jpeg" });
  });

  it("arquivo vazio é recusado", () => {
    expect(verifyImportedFile(new Uint8Array(0))).toEqual({ ok: false, reason: "empty" });
  });

  it("acima do teto de 15 MB é recusado antes de olhar o conteúdo", () => {
    const tooBig = new Uint8Array(MAX_IMPORTED_FILE_BYTES + 1);
    tooBig.set([0xff, 0xd8, 0xff], 0); // até com magic bytes válidos: barra por tamanho
    expect(verifyImportedFile(tooBig)).toEqual({ ok: false, reason: "too_large" });
  });

  it("conteúdo fora da allowlist → unsupported_content", () => {
    const fakeExe = withSignature(0x4d, 0x5a, 0x90, 0x00);
    expect(verifyImportedFile(fakeExe)).toEqual({ ok: false, reason: "unsupported_content" });
  });
});

describe("UploadImportedRecordMetaSchema", () => {
  it("aceita metadados válidos e normaliza sourceDate vazio para null", () => {
    const r = UploadImportedRecordMetaSchema.parse({
      patientId: "pat_1",
      title: "  Receita antiga  ",
      sourceDate: "",
    });
    expect(r.title).toBe("Receita antiga");
    expect(r.sourceDate).toBeNull();
  });

  it("coage sourceDate ISO para Date", () => {
    const r = UploadImportedRecordMetaSchema.parse({
      patientId: "pat_1",
      title: "Exame",
      sourceDate: "2020-03-10",
    });
    expect(r.sourceDate).toBeInstanceOf(Date);
  });

  it("recusa título vazio", () => {
    const r = UploadImportedRecordMetaSchema.safeParse({ patientId: "pat_1", title: "   " });
    expect(r.success).toBe(false);
  });

  it("recusa sourceDate no futuro", () => {
    const r = UploadImportedRecordMetaSchema.safeParse({
      patientId: "pat_1",
      title: "Exame",
      sourceDate: "2999-01-01",
    });
    expect(r.success).toBe(false);
  });
});

describe("GetImportedRecordUrlSchema", () => {
  it("aceita id sozinho (página default) e id + página", () => {
    expect(GetImportedRecordUrlSchema.parse({ importedRecordId: "rec_1" }).pageIndex).toBeUndefined();
    expect(GetImportedRecordUrlSchema.parse({ importedRecordId: "rec_1", pageIndex: 2 }).pageIndex).toBe(2);
  });

  it("recusa página negativa", () => {
    expect(GetImportedRecordUrlSchema.safeParse({ importedRecordId: "rec_1", pageIndex: -1 }).success).toBe(
      false,
    );
  });
});

describe("PresignImportedUploadSchema (B34 — upload presignado)", () => {
  it("aceita 1-20 arquivos com mime e tamanho", () => {
    const r = PresignImportedUploadSchema.safeParse({
      patientId: "pat_1",
      files: [{ mimeType: "image/jpeg", size: 3_000_000 }],
    });
    expect(r.success).toBe(true);
  });

  it("aceita mime vazio (HEIC do iPhone) — a verdade é o finalize, não o header", () => {
    const r = PresignImportedUploadSchema.safeParse({
      patientId: "pat_1",
      files: [{ mimeType: "", size: 3_000_000 }],
    });
    expect(r.success).toBe(true);
  });

  it("recusa lista vazia, acima de 20, ou tamanho não-positivo", () => {
    expect(PresignImportedUploadSchema.safeParse({ patientId: "p", files: [] }).success).toBe(false);
    expect(
      PresignImportedUploadSchema.safeParse({
        patientId: "p",
        files: Array.from({ length: 21 }, () => ({ mimeType: "image/png", size: 1 })),
      }).success,
    ).toBe(false);
    expect(
      PresignImportedUploadSchema.safeParse({ patientId: "p", files: [{ mimeType: "image/png", size: 0 }] })
        .success,
    ).toBe(false);
  });
});

describe("FinalizeImportedRecordSchema (B34)", () => {
  it("aceita entrada válida", () => {
    const r = FinalizeImportedRecordSchema.safeParse({
      patientId: "pat_1",
      title: "Receita",
      recordId: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
      fileCount: 3,
    });
    expect(r.success).toBe(true);
  });

  it("recusa recordId fora do charset seguro (anti path-traversal)", () => {
    for (const bad of ["../outro-tenant", "a/b", "x y", "rec/../x"]) {
      expect(
        FinalizeImportedRecordSchema.safeParse({
          patientId: "p",
          title: "t",
          recordId: bad,
          fileCount: 1,
        }).success,
      ).toBe(false);
    }
  });

  it("recusa fileCount 0 ou acima de 20, e título vazio", () => {
    const base = { patientId: "p", recordId: "rec1" };
    expect(FinalizeImportedRecordSchema.safeParse({ ...base, title: "t", fileCount: 0 }).success).toBe(false);
    expect(FinalizeImportedRecordSchema.safeParse({ ...base, title: "t", fileCount: 21 }).success).toBe(false);
    expect(FinalizeImportedRecordSchema.safeParse({ ...base, title: "  ", fileCount: 1 }).success).toBe(false);
  });
});
