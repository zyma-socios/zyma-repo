import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import type { PresignedUrl } from "@repo/contracts";
import type { StoragePort } from "../ports/storage";
import { finalizeImportedUpload } from "./finalize";

/**
 * StoragePort falso, em memória — prova a parte de SEGURANÇA do finalize (B34)
 * sem S3: mime mentiroso é recusado E o objeto é apagado, PDF acima de 20
 * páginas é recusado, e objeto ausente é recusado. É o AC que a regressão exige
 * e que "está coberto no detectImportedMime" NÃO cobria (o detectar ≠ o apagar).
 */
class FakeStorage implements StoragePort {
  objects = new Map<string, { bytes: Uint8Array; contentType: string }>();
  deleted: string[] = [];
  copies: { src: string; dest: string; contentType: string }[] = [];

  put(key: string, bytes: Uint8Array, contentType = "application/octet-stream"): void {
    this.objects.set(key, { bytes, contentType });
  }

  async readRange(key: string, start: number, end: number): Promise<Uint8Array | null> {
    const o = this.objects.get(key);
    return o ? o.bytes.subarray(start, end + 1) : null;
  }
  async readObject(key: string): Promise<Uint8Array | null> {
    return this.objects.get(key)?.bytes ?? null;
  }
  async copyObject(srcKey: string, destKey: string, contentType: string): Promise<void> {
    const o = this.objects.get(srcKey);
    if (!o) throw new Error(`copyObject: origem inexistente ${srcKey}`);
    this.objects.set(destKey, { bytes: o.bytes, contentType });
    this.copies.push({ src: srcKey, dest: destKey, contentType });
  }
  async deleteObject(key: string): Promise<void> {
    this.objects.delete(key);
    this.deleted.push(key);
  }
  // Sem os parâmetros de propósito: TypeScript aceita implementação com menos
  // parâmetros que a interface, e assim não sobra variável não usada para o
  // lint (`--max-warnings 0`) reprovar.
  async getUploadUrl(): Promise<PresignedUrl> {
    throw new Error("não usado no finalize");
  }
  async getDownloadUrl(): Promise<PresignedUrl> {
    throw new Error("não usado no finalize");
  }
  async putObject(): Promise<void> {
    throw new Error("não usado no finalize");
  }
}

const JPEG = new Uint8Array(40);
JPEG.set([0xff, 0xd8, 0xff, 0xe0], 0);
const FAKE_EXE = new Uint8Array(40);
FAKE_EXE.set([0x4d, 0x5a, 0x90, 0x00], 0); // header MZ de executável Windows

async function pdfOf(pages: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([200, 200]);
  return doc.save();
}

const INPUT = { tenantId: "t1", patientId: "p1", recordId: "rec-1" };

describe("finalizeImportedUpload (B34) — valida os bytes de volta e move tmp→imported", () => {
  it("fotos válidas: ok, copia com o mime DETECTADO e apaga o tmp", async () => {
    const s = new FakeStorage();
    s.put("tmp-imported/t1/p1/rec-1/0", JPEG);
    s.put("tmp-imported/t1/p1/rec-1/1", JPEG);

    const r = await finalizeImportedUpload(s, { ...INPUT, fileCount: 2 });

    expect(r).toMatchObject({ ok: true, mimeType: "image/jpeg", pageCount: 2 });
    if (r.ok) expect(r.fileKey).toBe("imported/t1/p1/rec-1/");
    // copiou com o Content-Type detectado (não o octet-stream declarado)
    expect(s.copies.map((c) => c.contentType)).toEqual(["image/jpeg", "image/jpeg"]);
    expect(s.objects.has("imported/t1/p1/rec-1/0")).toBe(true);
    // tmp foi limpo
    expect(s.deleted).toContain("tmp-imported/t1/p1/rec-1/0");
    expect(s.objects.has("tmp-imported/t1/p1/rec-1/0")).toBe(false);
  });

  it("executável disfarçado de imagem: RECUSA e APAGA o tmp, sem copiar", async () => {
    const s = new FakeStorage();
    s.put("tmp-imported/t1/p1/rec-1/0", FAKE_EXE);

    const r = await finalizeImportedUpload(s, { ...INPUT, fileCount: 1 });

    expect(r).toEqual({ ok: false, reason: "unsupported_content" });
    expect(s.copies).toHaveLength(0); // nunca vira objeto final
    expect(s.deleted).toContain("tmp-imported/t1/p1/rec-1/0");
    expect(s.objects.size).toBe(0); // apagado
  });

  it("PDF com mais de 20 páginas: recusa com a contagem, sem copiar", async () => {
    const s = new FakeStorage();
    s.put("tmp-imported/t1/p1/rec-1/0", await pdfOf(21));

    const r = await finalizeImportedUpload(s, { ...INPUT, fileCount: 1 });

    expect(r).toEqual({ ok: false, reason: "pdf_too_many_pages", pdfPages: 21 });
    expect(s.copies).toHaveLength(0);
    expect(s.objects.has("tmp-imported/t1/p1/rec-1/0")).toBe(false);
  });

  it("PDF válido: ok com pageCount interno, copiado como application/pdf", async () => {
    const s = new FakeStorage();
    s.put("tmp-imported/t1/p1/rec-1/0", await pdfOf(3));

    const r = await finalizeImportedUpload(s, { ...INPUT, fileCount: 1 });

    expect(r).toMatchObject({ ok: true, mimeType: "application/pdf", pageCount: 3 });
    expect(s.copies[0]?.contentType).toBe("application/pdf");
  });

  it("objeto ausente (upload abandonado): recusa 'missing'", async () => {
    const s = new FakeStorage(); // nada em tmp
    const r = await finalizeImportedUpload(s, { ...INPUT, fileCount: 1 });
    expect(r).toEqual({ ok: false, reason: "missing" });
    expect(s.copies).toHaveLength(0);
  });

  it("mistura de PDF e foto num registro: recusa 'mixed'", async () => {
    const s = new FakeStorage();
    s.put("tmp-imported/t1/p1/rec-1/0", await pdfOf(1));
    s.put("tmp-imported/t1/p1/rec-1/1", JPEG);

    const r = await finalizeImportedUpload(s, { ...INPUT, fileCount: 2 });

    expect(r).toEqual({ ok: false, reason: "mixed" });
    expect(s.copies).toHaveLength(0);
  });
});
