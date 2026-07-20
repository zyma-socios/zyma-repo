import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import {
  CANONICAL_FIELDS,
  DOCUMENT_KIND_LABEL,
  type CanonicalFieldKey,
  type DocumentKind,
  type StructuredProntuario,
  type TemplateSection,
} from "@repo/contracts";

/**
 * Documentos médicos em PDF (CFM 2.381/2024) via pdf-lib — leve, sem runtime
 * de browser. Layout A4 sóbrio: cabeçalho da clínica, dados do paciente,
 * corpo e rodapé de emissão eletrônica com linha de autoria do médico.
 */
export async function renderDocumentPdf(input: {
  kind: DocumentKind;
  clinicName: string;
  doctorName: string;
  doctorCrm?: string | null;
  patientName: string;
  body: string;
  issuedAt: Date;
}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]); // A4
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const green = rgb(0, 0.41, 0.28); // #006948
  const text = rgb(0.09, 0.11, 0.1);
  const muted = rgb(0.36, 0.42, 0.39);
  const margin = 56;
  const width = page.getWidth() - margin * 2;
  let y = page.getHeight() - margin;

  const write = (
    str: string,
    opts: { size?: number; font?: typeof font; color?: ReturnType<typeof rgb>; gap?: number } = {},
  ) => {
    const size = opts.size ?? 11;
    const f = opts.font ?? font;
    // Quebra de linha simples por largura.
    for (const paragraph of str.split("\n")) {
      let line = "";
      const words = paragraph.split(" ");
      const flush = () => {
        if (!line) return;
        page.drawText(line, { x: margin, y, size, font: f, color: opts.color ?? text });
        y -= size + 4;
        line = "";
      };
      for (const w of words) {
        const candidate = line ? `${line} ${w}` : w;
        if (f.widthOfTextAtSize(candidate, size) > width) flush();
        line = line ? `${line} ${w}` : w;
      }
      flush();
    }
    y -= opts.gap ?? 4;
  };

  // Cabeçalho
  write("Zyma", { size: 20, font: bold, color: green, gap: 0 });
  write(input.clinicName, { size: 10, color: muted, gap: 10 });
  page.drawLine({
    start: { x: margin, y: y + 4 },
    end: { x: margin + width, y: y + 4 },
    thickness: 1,
    color: green,
  });
  y -= 18;

  write(DOCUMENT_KIND_LABEL[input.kind].toUpperCase(), { size: 15, font: bold, gap: 10 });
  write(`Paciente: ${input.patientName}`, { size: 11, gap: 0 });
  write(
    `Emitido em ${input.issuedAt.toLocaleDateString("pt-BR")} às ${input.issuedAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`,
    { size: 9, color: muted, gap: 16 },
  );

  write(input.body, { size: 11, gap: 40 });

  // Assinatura
  const sigY = Math.min(y, 160);
  page.drawLine({
    start: { x: margin + width / 4, y: sigY },
    end: { x: margin + (width * 3) / 4, y: sigY },
    thickness: 0.8,
    color: text,
  });
  page.drawText(
    `${input.doctorName}${input.doctorCrm ? ` — CRM ${input.doctorCrm}` : ""}`,
    { x: margin + width / 4, y: sigY - 14, size: 10, font: bold, color: text },
  );
  page.drawText(
    "Documento emitido eletronicamente pela Zyma, conforme Resolução CFM nº 2.381/2024.",
    { x: margin, y: 64, size: 8, font, color: muted },
  );

  return pdf.save();
}

/**
 * Recibo de honorários (Épico 6) — NÃO é NFS-e (aviso explícito no rodapé).
 * Visual dos documentos: cabeçalho Zyma/clínica, nº curto, paciente,
 * descrição, valor, método e emissor.
 */
export async function renderReceiptPdf(input: {
  clinicName: string;
  receiptNumber: string;
  patientName: string;
  description: string;
  amountCents: number;
  methodLabel: string | null;
  paidAt: Date;
  issuerName: string;
  issuerCrm?: string | null;
}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]); // A4
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const green = rgb(0, 0.41, 0.28);
  const text = rgb(0.09, 0.11, 0.1);
  const muted = rgb(0.36, 0.42, 0.39);
  const margin = 56;
  const width = page.getWidth() - margin * 2;
  let y = page.getHeight() - margin;

  const line = (str: string, size = 11, f = font, color = text, gap = 6) => {
    page.drawText(str, { x: margin, y, size, font: f, color });
    y -= size + gap;
  };

  line("Zyma", 20, bold, green, 0);
  line(input.clinicName, 10, font, muted, 12);
  page.drawLine({
    start: { x: margin, y: y + 4 },
    end: { x: margin + width, y: y + 4 },
    thickness: 1,
    color: green,
  });
  y -= 20;

  line(`RECIBO Nº ${input.receiptNumber}`, 15, bold, text, 14);
  line(`Paciente: ${input.patientName}`, 11, font, text, 4);
  line(`Referente a: ${input.description}`, 11, font, text, 4);
  line(
    `Data do pagamento: ${input.paidAt.toLocaleDateString("pt-BR")}${input.methodLabel ? ` · Forma: ${input.methodLabel}` : ""}`,
    11,
    font,
    text,
    16,
  );

  const amount = (input.amountCents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
  line(`Valor recebido: ${amount}`, 14, bold, green, 40);

  const sigY = Math.min(y, 200);
  page.drawLine({
    start: { x: margin + width / 4, y: sigY },
    end: { x: margin + (width * 3) / 4, y: sigY },
    thickness: 0.8,
    color: text,
  });
  page.drawText(
    `${input.issuerName}${input.issuerCrm ? ` — CRM ${input.issuerCrm}` : ""}`,
    { x: margin + width / 4, y: sigY - 14, size: 10, font: bold, color: text },
  );

  page.drawText(
    "Recibo simples de honorários emitido pela Zyma. Este recibo NÃO substitui a Nota Fiscal de Serviços (NFS-e).",
    { x: margin, y: 64, size: 8, font, color: muted },
  );

  return pdf.save();
}

/**
 * PDF do prontuário APROVADO (Épico 5) — insumo da assinatura ICP. Multi-
 * página (A4) com cabeçalho da clínica, paciente, seções do template na ordem
 * (labels de CANONICAL_FIELDS; listas viram bullets) e rodapé de integridade:
 * hash sha-256 + autoria "Aprovado por {médico} — {CRM} em {data}".
 */
export async function renderProntuarioPdf(input: {
  clinicName: string;
  patientName: string;
  content: StructuredProntuario;
  sections: TemplateSection[];
  contentHash: string | null;
  authorName: string;
  authorCrm?: string | null;
  approvedAt: Date;
}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const green = rgb(0, 0.41, 0.28);
  const text = rgb(0.09, 0.11, 0.1);
  const muted = rgb(0.36, 0.42, 0.39);
  const margin = 56;
  const pageSize: [number, number] = [595.28, 841.89]; // A4
  const bottomLimit = 96; // reserva do rodapé

  let page: PDFPage = pdf.addPage(pageSize);
  const width = page.getWidth() - margin * 2;
  let y = page.getHeight() - margin;

  const newPage = () => {
    page = pdf.addPage(pageSize);
    y = page.getHeight() - margin;
  };

  const write = (
    str: string,
    opts: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; gap?: number; indent?: number } = {},
  ) => {
    const size = opts.size ?? 10.5;
    const f = opts.font ?? font;
    const indent = opts.indent ?? 0;
    for (const paragraph of str.split("\n")) {
      let line = "";
      const words = paragraph.split(" ");
      const flush = () => {
        if (!line) return;
        if (y < bottomLimit) newPage();
        page.drawText(line, {
          x: margin + indent,
          y,
          size,
          font: f,
          color: opts.color ?? text,
        });
        y -= size + 4;
        line = "";
      };
      for (const w of words) {
        const candidate = line ? `${line} ${w}` : w;
        if (f.widthOfTextAtSize(candidate, size) > width - indent) flush();
        line = line ? `${line} ${w}` : w;
      }
      flush();
    }
    y -= opts.gap ?? 2;
  };

  // Cabeçalho (1ª página)
  write("Zyma", { size: 20, font: bold, color: green, gap: 0 });
  write(input.clinicName, { size: 10, color: muted, gap: 8 });
  page.drawLine({
    start: { x: margin, y: y + 4 },
    end: { x: margin + width, y: y + 4 },
    thickness: 1,
    color: green,
  });
  y -= 16;

  write("PRONTUÁRIO MÉDICO", { size: 15, font: bold, gap: 8 });
  write(`Paciente: ${input.patientName}`, { size: 11, gap: 0 });
  write(
    `Aprovado em ${input.approvedAt.toLocaleDateString("pt-BR")} às ${input.approvedAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`,
    { size: 9, color: muted, gap: 14 },
  );

  // Seções do template, na ordem — campo vazio não imprime.
  const value = (key: CanonicalFieldKey): string[] | string | undefined =>
    input.content[key] as string[] | string | undefined;

  for (const section of input.sections) {
    const filled = section.keys.filter((k) => {
      const v = value(k);
      return Array.isArray(v) ? v.length > 0 : !!v?.trim();
    });
    if (filled.length === 0) continue;

    if (y < bottomLimit + 40) newPage();
    write(section.label.toUpperCase(), { size: 11, font: bold, color: green, gap: 4 });

    for (const key of filled) {
      const meta = CANONICAL_FIELDS[key];
      const v = value(key)!;
      write(meta.label, { size: 9.5, font: bold, gap: 0 });
      if (Array.isArray(v)) {
        for (const item of v) write(`• ${item}`, { indent: 10, gap: 0 });
        y -= 4;
      } else {
        write(v, { gap: 4 });
      }
    }
    y -= 6;
  }

  // Rodapé de integridade em TODAS as páginas (numeração + hash + autoria).
  const pages = pdf.getPages();
  const total = pages.length;
  pages.forEach((p, i) => {
    p.drawLine({
      start: { x: margin, y: 84 },
      end: { x: p.getWidth() - margin, y: 84 },
      thickness: 0.6,
      color: muted,
    });
    p.drawText(
      `Aprovado por ${input.authorName}${input.authorCrm ? ` — CRM ${input.authorCrm}` : ""} em ${input.approvedAt.toLocaleDateString("pt-BR")}`,
      { x: margin, y: 70, size: 8.5, font: bold, color: text },
    );
    if (input.contentHash) {
      p.drawText(`Integridade (sha-256): ${input.contentHash}`, {
        x: margin,
        y: 58,
        size: 7,
        font,
        color: muted,
      });
    }
    p.drawText(
      `Registro eletrônico Zyma · Resolução CFM nº 1.821/2007 · página ${i + 1} de ${total}`,
      { x: margin, y: 46, size: 7.5, font, color: muted },
    );
  });

  return pdf.save();
}
