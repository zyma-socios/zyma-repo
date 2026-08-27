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
  desenharTexto,
  drawVerificationFooter,
  prepararCamposDeTexto,
  quebrarParaLargura,
  type RotulosDeCampo,
} from "@/lib/pdf-medical";

/**
 * O rótulo de cada campo de texto do documento, em pt-BR e no vocabulário do
 * médico — é o que ele lê no toast quando a emissão recusa um caractere.
 *
 * ⛔ Nada de nome de propriedade aqui ("clinicName"): a mensagem é PRODUTO. Quem
 * a lê está com a receita na tela, não com o código aberto.
 */
const ROTULOS_DO_DOCUMENTO: RotulosDeCampo<ParametrosDoDocumento> = {
  kind: "tipo de documento",
  clinicName: "nome da clínica",
  doctorName: "nome do profissional",
  doctorCrm: "CRM",
  doctorCrmUf: "UF do CRM",
  patientName: "nome do paciente",
  body: "conteúdo do documento",
  verificationProtocol: "protocolo de verificação",
};

interface ParametrosDoDocumento {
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
}

/**
 * Documentos médicos em PDF (CFM 2.381/2024) via pdf-lib — leve, sem runtime
 * de browser. Layout A4 sóbrio: cabeçalho da clínica, dados do paciente,
 * corpo e rodapé de emissão eletrônica com linha de autoria do médico.
 */
export async function renderDocumentPdf(
  entrada: ParametrosDoDocumento,
): Promise<Uint8Array> {
  // ✅ A decisão acontece AQUI, uma vez, sobre a entrada inteira. Tudo que for
  // desenhado abaixo — inclusive por um `drawText` escrito depois de hoje —
  // parte de texto já saneado, com o campo já nomeado.
  const input = prepararCamposDeTexto(entrada, ROTULOS_DO_DOCUMENTO);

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
    y = desenharTexto(
      page,
      `${DOCUMENT_KIND_LABEL[input.kind].toUpperCase()} — continuação · ${input.patientName}`,
      {
        campo: ROTULOS_DO_DOCUMENTO.patientName,
        x: margin,
        y,
        size: 9,
        font,
        color: muted,
        larguraMax: page.getWidth() - margin * 2,
        entrelinha: 13,
      },
    );
    y -= 9;
  };

  const write = (
    str: string,
    opts: {
      size?: number;
      font?: typeof font;
      color?: ReturnType<typeof rgb>;
      gap?: number;
      /** De qual campo veio o texto — só muda a mensagem de recusa. */
      campo?: string;
    } = {},
  ) => {
    const size = opts.size ?? 11;
    const f = opts.font ?? font;
    /*
     * ✅ UMA função decide como texto vira linhas — ver `quebrarParaLargura`.
     * ⛔ Este laço NÃO vira `desenharTexto`: ele PAGINA no meio (o
     * `quebrarPagina()` troca a página entre uma linha e a seguinte), e é
     * exatamente isso que o primitivo sem paginação não sabe fazer.
     */
    for (const linha of quebrarParaLargura(
      str,
      f,
      size,
      width,
      opts.campo ?? ROTULOS_DO_DOCUMENTO.body,
    )) {
      if (y < LIMITE_DO_CORPO) quebrarPagina();
      if (linha) page.drawText(linha, { x: margin, y, size, font: f, color: opts.color ?? text });
      y -= size + 4;
    }
    y -= opts.gap ?? 4;
  };

  // Cabeçalho
  write("Zyma", { size: 20, font: bold, color: green, gap: 0 });
  write(input.clinicName, { size: 10, color: muted, gap: 10, campo: ROTULOS_DO_DOCUMENTO.clinicName });
  page.drawLine({
    start: { x: margin, y: y + 4 },
    end: { x: margin + width, y: y + 4 },
    thickness: 1,
    color: green,
  });
  y -= 18;

  write(DOCUMENT_KIND_LABEL[input.kind].toUpperCase(), { size: 15, font: bold, gap: 10 });
  write(`Paciente: ${input.patientName}`, {
    size: 11,
    gap: 0,
    campo: ROTULOS_DO_DOCUMENTO.patientName,
  });
  write(
    `Emitido em ${formatClinicDate(input.issuedAt)} às ${formatClinicTime(input.issuedAt)}`,
    { size: 9, color: muted, gap: 16 },
  );

  /*
   * ⚠️ SANEADO antes de desenhar (G2). CRLF e NBSP são normalizados no GERADOR,
   * e não na action: é ele que não consegue representá-los, e travar no
   * consumidor deixaria qualquer outro chamador livre para quebrar de novo.
   *
   * ⛔ O `prepararTextoParaPdf` explícito que estava aqui SAIU: era a terceira
   * passada sobre o mesmo texto (`prepararCamposDeTexto` na entrada, esta, e a
   * de dentro do `quebrarParaLargura`). Saneamento repetido não é mais seguro —
   * é mais um lugar de onde a decisão pode divergir.
   */
  write(input.body, { size: 11, gap: 40, campo: ROTULOS_DO_DOCUMENTO.body });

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
  desenharTexto(page, `${input.doctorName}${registro}`, {
    campo: ROTULOS_DO_DOCUMENTO.doctorName,
    x: margin + width / 4,
    y: sigY - 14,
    size: 10,
    font: bold,
    color: text,
    larguraMax: width / 2,
    entrelinha: 12,
  });
  desenharTexto(
    page,
    "Documento emitido eletronicamente pela Zyma, conforme Resolução CFM nº 2.381/2024.",
    {
      campo: "aviso legal do rodapé",
      x: margin,
      y: 104,
      size: 8,
      font,
      color: muted,
      larguraMax: width,
    },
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
      desenharTexto(pag, `Protocolo: ${input.verificationProtocol}`, {
        campo: ROTULOS_DO_DOCUMENTO.verificationProtocol,
        x: margin,
        y: 40,
        size: 7.5,
        font,
        color: muted,
        larguraMax: width,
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
    desenharTexto(pag, `Página ${indice + 1} de ${total}`, {
      campo: "numeração de página",
      x: margin + 320,
      y: 40,
      size: 7.5,
      font,
      color: muted,
      // O que sobra à direita do rótulo até a margem — nunca a página inteira,
      // senão a "quebra" autorizaria justamente a invasão do QR descrita acima.
      larguraMax: pag.getWidth() - margin - (margin + 320),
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

interface ParametrosDoRecibo {
  clinicName: string;
  receiptNumber: string;
  patientName: string;
  description: string;
  amountCents: number;
  methodLabel: string | null;
  paidAt: Date;
  issuerName: string;
  issuerCrm?: string | null;
}

const ROTULOS_DO_RECIBO: RotulosDeCampo<ParametrosDoRecibo> = {
  clinicName: "nome da clínica",
  receiptNumber: "número do recibo",
  patientName: "nome do paciente",
  description: "descrição do lançamento",
  methodLabel: "forma de pagamento",
  issuerName: "nome do emissor",
  issuerCrm: "CRM do emissor",
};

/**
 * Recibo de honorários (Épico 6) — NÃO é NFS-e (aviso explícito no rodapé).
 * Visual dos documentos: cabeçalho Zyma/clínica, nº curto, paciente,
 * descrição, valor, método e emissor.
 *
 * ☠️ ESTE ERA O GERADOR QUE FICOU DE FORA — achado colateral do `evaluator` na
 * avaliação do sprint 3, e a prova de que os consertos anteriores foram de
 * INSTÂNCIA: `renderDocumentPdf` e `renderProntuarioPdf` já devolviam o erro
 * nosso em português enquanto aqui um `clinicName` colado do Word estourava
 * `WinAnsi cannot encode "" (0x200b)` cru, na cara do médico. Mesma causa, mesmo
 * gesto do usuário, terceiro arquivo.
 *
 * ⚠️ O recibo NÃO leva rodapé ICP (é documento financeiro, não se assina por
 * ICP-Brasil) — mas o texto que entra nele vem dos MESMOS campos: nome da
 * clínica, nome do paciente, descrição digitada à mão. A superfície do sprint
 * era outra; a classe do defeito era a mesma.
 */
export async function renderReceiptPdf(entrada: ParametrosDoRecibo): Promise<Uint8Array> {
  const input = prepararCamposDeTexto(entrada, ROTULOS_DO_RECIBO);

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

  /*
   * ⚠️ A ASSINATURA DESTE HELPER NÃO MUDOU, e isso é de propósito: os sete
   * chamadores abaixo continuam idênticos ao que eram e passaram a sanear e a
   * quebrar por tabela. Se o rótulo do campo tivesse virado parâmetro, cada
   * chamada teria de ser tocada — e conserto que exige tocar todo chamador é o
   * conserto que deixa o próximo chamador de fora.
   *
   * O rótulo genérico daqui quase nunca aparece: os campos da entrada já foram
   * saneados e NOMEADOS por `prepararCamposDeTexto`. Ele cobre o texto que este
   * gerador COMPÕE (rótulos fixos, valor formatado, data).
   */
  const line = (str: string, size = 11, f = font, color = text, gap = 6) => {
    y = desenharTexto(page, str, {
      campo: "conteúdo do recibo",
      x: margin,
      y,
      size,
      font: f,
      color,
      larguraMax: width,
      // `size + gap` mantém o avanço EXATO de antes para o caso de uma linha —
      // o que muda é só o que acontecia quando não cabia: saía do papel.
      entrelinha: size + gap,
    });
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
  /*
   * Mesma régua da linha do médico no documento (T2): a largura útil é METADE
   * da página, porque a linha de assinatura vai de ¼ a ¾. Nome de emissor
   * comprido some do papel em silêncio — e o que some é quem recebeu o valor.
   *
   * ⚠️ Há folga medida abaixo: `sigY` é 200, o aviso de NFS-e está em 64, então
   * cabem ~11 linhas de 12pt antes de uma alcançar a outra.
   */
  desenharTexto(page, `${input.issuerName}${input.issuerCrm ? `, CRM ${input.issuerCrm}` : ""}`, {
    campo: ROTULOS_DO_RECIBO.issuerName,
    x: margin + width / 4,
    y: sigY - 14,
    size: 10,
    font: bold,
    color: text,
    larguraMax: width / 2,
    entrelinha: 12,
  });

  desenharTexto(
    page,
    "Recibo simples de honorários emitido pela Zyma. Este recibo NÃO substitui a Nota Fiscal de Serviços (NFS-e).",
    {
      campo: "aviso de NFS-e",
      x: margin,
      y: 64,
      size: 8,
      font,
      color: muted,
      larguraMax: width,
    },
  );

  return pdf.save();
}

interface ParametrosDoProntuario {
  clinicName: string;
  patientName: string;
  content: StructuredProntuario;
  sections: TemplateSection[];
  contentHash: string | null;
  authorName: string;
  authorCrm?: string | null;
  approvedAt: Date;
}

const ROTULOS_DO_PRONTUARIO: RotulosDeCampo<ParametrosDoProntuario> = {
  clinicName: "nome da clínica",
  patientName: "nome do paciente",
  contentHash: "hash de integridade",
  authorName: "nome do profissional que aprovou",
  authorCrm: "CRM",
};

/**
 * PDF do prontuário APROVADO (Épico 5) — insumo da assinatura ICP. Multi-
 * página (A4) com cabeçalho da clínica, paciente, seções do template na ordem
 * (labels de CANONICAL_FIELDS; listas viram bullets) e rodapé de integridade:
 * hash sha-256 + autoria "Aprovado por {médico} — {CRM} em {data}".
 */
export async function renderProntuarioPdf(
  entrada: ParametrosDoProntuario,
): Promise<Uint8Array> {
  /*
   * ⚠️ `content` e `sections` NÃO passam por aqui (são objeto e lista, não
   * texto de nível de cima): eles são saneados onde são desenhados, pelo `write`
   * abaixo, com o rótulo canônico do campo clínico — "Conduta / plano" diz ao
   * médico onde olhar melhor do que qualquer caminho de chaves.
   */
  const input = prepararCamposDeTexto(entrada, ROTULOS_DO_PRONTUARIO);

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
    opts: {
      size?: number;
      font?: PDFFont;
      color?: ReturnType<typeof rgb>;
      gap?: number;
      indent?: number;
      /**
       * De qual campo clínico veio o texto. Aqui o rótulo é o do
       * `CANONICAL_FIELDS` ("Conduta / plano"), que é o mesmo nome que o médico
       * vê na revisão — a mensagem manda ele para o campo certo da tela.
       */
      campo?: string;
    } = {},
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
    for (const linha of quebrarParaLargura(
      str,
      f,
      size,
      width - indent,
      opts.campo ?? "conteúdo do prontuário",
    )) {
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
        for (const item of v) write(`• ${item}`, { indent: 10, gap: 0, campo: meta.label });
        y -= 4;
      } else {
        write(v, { gap: 4, campo: meta.label });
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
      "aviso legal do rodapé",
    ).entries()) {
      p.drawText(linha, { x: margin, y: 46 - n * 9, size: 7, font, color: muted });
    }
  });

  return pdf.save();
}
