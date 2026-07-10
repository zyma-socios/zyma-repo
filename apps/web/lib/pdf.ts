import "server-only";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { DOCUMENT_KIND_LABEL, type DocumentKind } from "@repo/contracts";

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
