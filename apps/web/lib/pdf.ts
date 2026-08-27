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
import { formatClinicDate, formatClinicTime } from "@/lib/date-format";
import {
  drawVerificationFooter,
  prepararTextoParaPdf,
  quebrarParaLargura,
} from "@/lib/pdf-medical";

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
  /**
   * UF do CRM. Texto NOSSO (`user.crmUf`), não do certificado — nasce nula para
   * toda a base existente e, sem ela, imprime-se só o CRM (AC-3.2.4).
   */
  doctorCrmUf?: string | null;
  patientName: string;
  body: string;
  issuedAt: Date;
  /**
   * Protocolo público de verificação (sprint 3 da SPEC-ICP-CERTILLION).
   *
   * 🔴 OBRIGATÓRIO e gerado ANTES desta chamada: o rodapé e o QR entram no PDF
   * de ORIGEM, porque depois de assinado ele é imutável (invariante 6). Quem
   * gera e grava na linha é `lib/actions/documents.ts`.
   */
  verificationProtocol: string;
}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const green = rgb(0, 0.41, 0.28); // #006948
  const text = rgb(0.09, 0.11, 0.1);
  const muted = rgb(0.36, 0.42, 0.39);
  const margin = 56;

  /*
   * ☠️ O PISO DO CORPO, e ele nasceu de um DEFEITO MEDIDO.
   *
   * Antes deste piso o gerador desenhava numa página só, sem limite inferior. Os
   * gates `testar-sistema:falhas` (F1) e `testar-sistema:features` mediram, cada
   * um por seu lado, o mesmo estrago: a partir de ~38 linhas de corpo o texto
   * entrava no retângulo do QR (`x 475..539 · y 28..92`) e, a 40 linhas, três
   * linhas de 11pt cruzavam 59 dos 64 pontos dele — contra correção de erro "L".
   * As MESMAS três linhas encobriam as três linhas do rodapé ICP, então os dois
   * caminhos de conferência morriam juntos. Acima de 45 linhas, conteúdo CLÍNICO
   * saía da página.
   *
   * 🔴 E era silencioso: o teste de orçamento mede BYTES, e texto sobreposto não
   * pesa nada — o "pior caso" de 40 itens passava com 3,8 KB de 85 KB.
   * Permanente, ainda por cima: sem backfill (D56) e sem reescrever PDF assinado
   * (invariante 6).
   *
   * 180 é conservador de propósito: é o piso da ÚLTIMA página (onde moram
   * assinatura em ~160, linha CFM em 104 e o bloco ICP em 28..92), aplicado a
   * TODAS. Perde-se ~8 linhas por página de continuação, e em troca não existe
   * ordem de eventos em que o corpo alcance o QR. ⛔ Não baixe este número sem
   * medir o content stream do PDF gerado — foi exatamente assim que o defeito
   * passou por três gates verdes.
   */
  const LIMITE_DO_CORPO = 180;
  const A4: [number, number] = [595.28, 841.89];

  const paginas: PDFPage[] = [];
  const novaPagina = (): PDFPage => {
    const nova = pdf.addPage(A4);
    paginas.push(nova);
    return nova;
  };

  let page = novaPagina();
  const width = page.getWidth() - margin * 2;
  let y = page.getHeight() - margin;

  /** Abre página nova e reimprime o cabeçalho magro de continuação. */
  const quebrarPagina = () => {
    page = novaPagina();
    y = page.getHeight() - margin;
    // Página solta precisa se identificar: tipo, paciente e que é continuação.
    /*
     * ⚠️ Também quebrado — achado T3. Era `drawText` cru: `patientName` no teto
     * do Zod (200 chars) ia a x=1663 numa página de 595, em TODA folha de
     * continuação. O limiar medido é 57 a 86 caracteres conforme as letras.
     */
    for (const linha of quebrarParaLargura(
      `${DOCUMENT_KIND_LABEL[input.kind].toUpperCase()} — continuação · ${input.patientName}`,
      font,
      9,
      page.getWidth() - margin * 2,
    )) {
      page.drawText(linha, { x: margin, y, size: 9, font, color: muted });
      y -= 13;
    }
    y -= 9;
  };

  const write = (
    str: string,
    opts: { size?: number; font?: typeof font; color?: ReturnType<typeof rgb>; gap?: number } = {},
  ) => {
    const size = opts.size ?? 11;
    const f = opts.font ?? font;
    // ✅ UMA função decide como texto vira linhas — ver `quebrarParaLargura`.
    for (const linha of quebrarParaLargura(str, f, size, width)) {
      if (y < LIMITE_DO_CORPO) quebrarPagina();
      if (linha) page.drawText(linha, { x: margin, y, size, font: f, color: opts.color ?? text });
      y -= size + 4;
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
  write(prepararTextoParaPdf(`Paciente: ${input.patientName}`), { size: 11, gap: 0 });
  write(
    `Emitido em ${formatClinicDate(input.issuedAt)} às ${formatClinicTime(input.issuedAt)}`,
    { size: 9, color: muted, gap: 16 },
  );

  /*
   * ⚠️ SANEADO antes de desenhar (G2). CRLF e NBSP são normalizados AQUI, no
   * gerador, e não na action: é ele que não consegue representá-los, e travar no
   * consumidor deixaria qualquer outro chamador livre para quebrar de novo.
   */
  write(prepararTextoParaPdf(input.body), { size: 11, gap: 40 });

  // Assinatura — sempre na ÚLTIMA página, sempre acima do bloco ICP.
  const sigY = Math.max(Math.min(y, 160), 132);
  page.drawLine({
    start: { x: margin + width / 4, y: sigY },
    end: { x: margin + (width * 3) / 4, y: sigY },
    thickness: 0.8,
    color: text,
  });
  // CRM e UF são texto NOSSO (`user.crm`, `user.crmUf`) — não vêm do certificado.
  // Sem `crm` não se imprime nada; com `crm` e sem `crmUf`, imprime-se só o CRM.
  const registro = input.doctorCrm
    ? `, CRM ${input.doctorCrm}${input.doctorCrmUf ? `/${input.doctorCrmUf}` : ""}`
    : "";
  /*
   * ☠️ ERA `drawText` CRU — achado T2 🔴, e este sprint tinha PIORADO a situação.
   *
   * Acima de ~60 caracteres de nome o CRM saía do papel, medido pelo gate: nome
   * de 70 chars perdia "56/SP"; de 80, perdia " CRM 123456/SP" inteiro. E foi
   * este sprint que encurtou a folga ao acrescentar o `/UF` — três caracteres a
   * mais numa linha que nunca quebrou.
   *
   * 🔴 O que sumia era a IDENTIFICAÇÃO LEGAL DO PRESCRITOR, em silêncio (nome
   * truncado parece nome), no PDF de origem, imutável depois de assinado e sem
   * backfill pela D56. O cadastro aceita 120 caracteres e o signup não tem
   * `.max()` nenhum — não é entrada adversarial, é nome brasileiro comprido.
   *
   * ⚠️ A largura útil aqui é METADE da página (a linha vai de ¼ a ¾), então
   * quebra antes que no corpo.
   */
  const linhasDoMedico = quebrarParaLargura(
    `${input.doctorName}${registro}`,
    bold,
    10,
    width / 2,
  );
  linhasDoMedico.forEach((linha, indice) => {
    page.drawText(linha, {
      x: margin + width / 4,
      y: sigY - 14 - indice * 12,
      size: 10,
      font: bold,
      color: text,
    });
  });
  page.drawText(
    "Documento emitido eletronicamente pela Zyma, conforme Resolução CFM nº 2.381/2024.",
    { x: margin, y: 104, size: 8, font, color: muted },
  );

  /*
   * Numeração e protocolo em TODAS as páginas.
   *
   * A página de continuação não leva QR (ele é um só, na última), mas leva o
   * protocolo em texto — senão uma folha solta de uma receita de 3 páginas não
   * teria como ser conferida nem como se ligar às irmãs.
   */
  const total = paginas.length;
  paginas.forEach((pag, indice) => {
    if (indice < total - 1) {
      pag.drawText(`Protocolo: ${input.verificationProtocol}`, {
        x: margin,
        y: 40,
        size: 7.5,
        font,
        color: muted,
      });
    }
    /*
     * ⚠️ NÃO alinhar à direita. O canto inferior direito é do QR
     * (`x 475,28..539,28 · y 28..92`) e um rótulo ancorado na margem direita
     * termina exatamente em 539,28, ou seja, DENTRO dele. Eu escrevi assim na
     * primeira versão desta paginação — seria o F1 de novo, em escala menor e
     * igualmente invisível para um teste que mede bytes.
     *
     * A faixa segura no rodapé vai de `margin` a ~463 (onde o texto ICP
     * quebra). O rótulo fica a 320 da margem, bem à esquerda do QR.
     */
    pag.drawText(`Página ${indice + 1} de ${total}`, {
      x: margin + 320,
      y: 40,
      size: 7.5,
      font,
      color: muted,
    });
  });

  // Rodapé ICP-Brasil: texto legal, URL de verificação, protocolo e QR.
  // Sempre na ÚLTIMA página, que é onde a assinatura fecha o documento.
  await drawVerificationFooter(page, {
    pdf,
    font,
    protocolo: input.verificationProtocol,
    margin,
  });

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
    `Data do pagamento: ${formatClinicDate(input.paidAt)}${input.methodLabel ? ` · Forma: ${input.methodLabel}` : ""}`,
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
    `${input.issuerName}${input.issuerCrm ? `, CRM ${input.issuerCrm}` : ""}`,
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
    /*
     * ☠️ ESTE LAÇO ERA UMA CÓPIA DA VERSÃO ANTIGA DO OUTRO `write` — achado T1 🔴.
     *
     * Ele PAGINA (o `newPage()` está aqui), mas não quebrava dentro da palavra e
     * não saneava. Num PDF que é o INSUMO DA ASSINATURA ICP e que a CFM manda
     * guardar 20 anos. Medido pelo gate: `conduta = "A".repeat(4000)` desenhava
     * 3.923 de 4.000 caracteres fora do papel; CRLF e `μ` derrubavam a emissão.
     *
     * ⛔ E é MAIS permanente que o caso da receita: `signature.ts` grava este PDF
     * no storage e comita o `pdfKey` ANTES de assinar, num bloco idempotente —
     * falhou a assinatura, o artefato truncado FICA e é reaproveitado. Os campos
     * do prontuário não têm `.max()` nenhum, então a perda era ilimitada.
     *
     * ✅ Agora chama a MESMA `quebrarParaLargura` do outro gerador. Duas cópias
     * do mesmo laço foi exatamente como o defeito sobreviveu a três consertos.
     */
    for (const linha of quebrarParaLargura(str, f, size, width - indent)) {
      if (y < bottomLimit) newPage();
      if (linha) {
        page.drawText(linha, {
          x: margin + indent,
          y,
          size,
          font: f,
          color: opts.color ?? text,
        });
      }
      y -= size + 4;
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
    `Aprovado em ${formatClinicDate(input.approvedAt)} às ${formatClinicTime(input.approvedAt)}`,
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
      `Aprovado por ${input.authorName}${input.authorCrm ? `, CRM ${input.authorCrm}` : ""} em ${formatClinicDate(input.approvedAt)}`,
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
    /*
     * ☠️ AFIRMAVA CONFORMIDADE COM A NORMA QUE EXIGE A ASSINATURA QUE O
     * DOCUMENTO AINDA NÃO TEM — achado R2, decidido pelo dono como **D69**.
     *
     * A regra de negócio do próprio projeto (`docs/overnight/02-regras-de-negocio.md`)
     * diz: *"Prontuário sem papel: CFM 1.821/2007 + SBIS NGS2 ⇒ exige ICP-Brasil"*.
     * A 1.821/2007 não governa um ato que aconteceu — a condição de conformidade
     * dela É a assinatura. E este PDF é gerado e persistido ANTES de assinar.
     *
     * ⚠️ Diferente da linha da receita (CFM 2.381/2024), que o dono MANTEVE
     * porque aquela norma governa a EMISSÃO, e a emissão de fato aconteceu.
     *
     * ✅ Mesma saída da D68: para de afirmar, passa a apontar.
     */
    for (const [n, linha] of quebrarParaLargura(
      `Registro eletrônico Zyma · página ${i + 1} de ${total} · a conformidade com a ` +
        `Resolução CFM nº 1.821/2007 depende da assinatura digital ICP-Brasil`,
      font,
      7,
      p.getWidth() - margin * 2,
    ).entries()) {
      p.drawText(linha, { x: margin, y: 46 - n * 9, size: 7, font, color: muted });
    }
  });

  return pdf.save();
}
