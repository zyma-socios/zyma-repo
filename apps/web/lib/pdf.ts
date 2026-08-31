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
  FOLGA_ENTRE_BLOCOS,
  ancorarAcimaDe,
  desenharAssinatura,
  desenharTexto,
  drawVerificationFooter,
  medirAssinatura,
  prepararCamposDeTexto,
  quebrarParaLargura,
  topoDaTinta,
  topoDoRodapeIcp,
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

/**
 * O ar entre a última linha do CORPO e o topo do pé da folha.
 *
 * ⚠️ Maior que a `FOLGA_ENTRE_BLOCOS` de propósito, e o motivo não é estético: o
 * pé da folha é assinatura e aviso legal, e o corpo é conteúdo CLÍNICO. Encostar
 * um no outro faz o leitor ler a posologia como parte do rodapé. 20pt é o que o
 * layout já praticava (assinatura em ~160, piso do corpo em 180) — o que muda é
 * que agora o número é a DISTÂNCIA, e não as duas ordenadas.
 */
const FOLGA_DO_CORPO = 20;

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

  const A4: [number, number] = [595.28, 841.89];
  const width = A4[0] - margin * 2;

  /* ═══════════════════════════════════════════════════════════════════════
   * O PÉ DA FOLHA, EMPILHADO DE BAIXO PARA CIMA — E ELE É O PISO DO CORPO
   * ═══════════════════════════════════════════════════════════════════════
   *
   * ☠️ ANTES DAQUI, TRÊS BLOCOS CRESCIAM SEM SE CONHECER: `sigY` descia junto
   * com o corpo, o bloco de autoria pendia dela e crescia 12pt por linha sem
   * piso nenhum, e o aviso da CFM estava pregado em `y: 104`. Medido, sem
   * mutação: 32 linhas de corpo + nome de 70 caracteres (um nome brasileiro
   * comum, dentro do teto de 120 do cadastro) = 198,2×3,7pt de CRM impresso em
   * cima do aviso legal. A 45 caracteres já eram 75,0×3,7pt; a 200, o bloco caía
   * ABAIXO do aviso; a 300, alcançava a URL de verificação.
   *
   * ✅ Agora ninguém escolhe a própria ordenada. Cada bloco nasce acima do TOPO
   * MEDIDO do bloco de baixo, e o piso do corpo é o topo da pilha inteira —
   * então crescer o nome do médico empurra a assinatura para cima e o corpo
   * pagina mais cedo, em vez de a tinta se encontrar no meio do caminho.
   */
  const registro = input.doctorCrm
    ? `, CRM ${input.doctorCrm}${input.doctorCrmUf ? `/${input.doctorCrmUf}` : ""}`
    : "";
  /** Composta UMA vez: as duas medições abaixo têm de medir a MESMA string. */
  const IDENTIFICACAO = `${input.doctorName}${registro}`;
  const AVISO_CFM =
    "Documento emitido eletronicamente pela Zyma, conforme Resolução CFM nº 2.381/2024.";
  const TAMANHO_DO_AVISO = 8;

  // 1º degrau: o rodapé ICP declara o próprio topo (texto e QR).
  const yDoAviso =
    topoDoRodapeIcp(font, input.verificationProtocol, margin, A4[0]) + FOLGA_ENTRE_BLOCOS;
  // 2º degrau: o aviso da CFM. 3º: a assinatura, que não desce abaixo dele.
  const pisoDaAssinatura = topoDaTinta(yDoAviso, font, TAMANHO_DO_AVISO) + FOLGA_ENTRE_BLOCOS;
  const assinaturaNoMinimo = medirAssinatura({
    // `0` = a posição mais baixa possível. É a que o corpo tem de respeitar
    // mesmo quando o corpo é longo e empurra tudo para baixo.
    yPreferido: 0,
    piso: pisoDaAssinatura,
    identificacao: IDENTIFICACAO,
    campo: ROTULOS_DO_DOCUMENTO.doctorName,
    fonte: bold,
    larguraDaColuna: width / 2,
  });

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
   * ⚠️ 180 DEIXOU DE SER O PISO E VIROU O MÍNIMO. Era uma constante que valia
   * *"assinatura em ~160, linha CFM em 104 e o bloco ICP em 28..92"* — três
   * números que o parágrafo acima acabou de tirar do código. O que protege o
   * rodapé hoje é o topo MEDIDO da pilha; 180 fica como piso de conforto para o
   * caso comum (nome de uma linha), onde a conta dá ~150 e apertaria o desenho
   * sem necessidade. ⛔ Continua valendo: não baixe sem medir o content stream.
   */
  const LIMITE_DO_CORPO = Math.max(180, assinaturaNoMinimo.topo + FOLGA_DO_CORPO);

  const paginas: PDFPage[] = [];
  const novaPagina = (): PDFPage => {
    const nova = pdf.addPage(A4);
    paginas.push(nova);
    return nova;
  };

  let page = novaPagina();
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

  /*
   * Assinatura — sempre na ÚLTIMA página, sempre acima do aviso da CFM, que por
   * sua vez está sempre acima do bloco ICP.
   *
   * ☠️ ERA `Math.max(Math.min(y, 160), 132)`, e o `132` não protegia coisa
   * nenhuma: ele só chegava a valer com corpo de EXATAMENTE 32 linhas, e por
   * 5,1pt. Quem segurava o rodapé era o `LIMITE_DO_CORPO`, e o bloco de autoria
   * pendurado 14pt abaixo passava por cima do aviso legal sem que nenhum dos
   * dois soubesse do outro.
   *
   * ✅ O `min(y, 160)` fica — é ele que cola a assinatura no fim de um corpo
   * curto em vez de largá-la no pé da folha. O que mudou é o piso: em vez de uma
   * constante, o mínimo que a identificação MEDIDA precisa para caber inteira
   * acima do aviso.
   *
   * ⚠️ CRM e UF são texto NOSSO (`user.crm`, `user.crmUf`) — não vêm do
   * certificado. Sem `crm` não se imprime nada; com `crm` e sem `crmUf`,
   * imprime-se só o CRM.
   */
  const assinatura = medirAssinatura({
    yPreferido: Math.min(y, 160),
    piso: pisoDaAssinatura,
    identificacao: IDENTIFICACAO,
    campo: ROTULOS_DO_DOCUMENTO.doctorName,
    fonte: bold,
    larguraDaColuna: width / 2,
  });
  desenharAssinatura(page, assinatura, {
    x: margin + width / 4,
    larguraDaColuna: width / 2,
    fonte: bold,
    color: text,
  });
  desenharTexto(page, AVISO_CFM, {
    campo: "aviso legal do rodapé",
    x: margin,
    y: yDoAviso,
    size: TAMANHO_DO_AVISO,
    font,
    color: muted,
    larguraMax: width,
  });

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

  /*
   * ☠️ O MESMO PÉ DE FOLHA DO DOCUMENTO, com um degrau a menos — e ele estava
   * quebrado do MESMO jeito. O comentário que morava aqui afirmava *"há folga
   * medida abaixo: `sigY` é 200, o aviso de NFS-e está em 64, então cabem ~11
   * linhas de 12pt"*. `sigY` era `Math.min(y, 200)`, que não tem piso: 200 é o
   * TETO, quem desce é o `y`, e as ~11 linhas de folga eram folga só quando o
   * recibo era curto. Medido: identificação do emissor sobre o aviso de NFS-e,
   * 212,9×5,7pt — e, com nome de 300 caracteres, o CRM impresso em `y=-9,1`,
   * fora da folha.
   *
   * ⚠️ `Y_DO_AVISO` é a ÂNCORA da pilha, não um bloco pregado: toda pilha
   * precisa de um degrau que toque o chão, e no recibo é este (documento
   * financeiro não leva rodapé ICP — não se assina recibo por ICP-Brasil).
   */
  const AVISO_NFSE =
    "Recibo simples de honorários emitido pela Zyma. Este recibo NÃO substitui a Nota Fiscal de Serviços (NFS-e).";
  const TAMANHO_DO_AVISO = 8;
  const Y_DO_AVISO = 64;

  const assinatura = medirAssinatura({
    yPreferido: Math.min(y, 200),
    piso: topoDaTinta(Y_DO_AVISO, font, TAMANHO_DO_AVISO) + FOLGA_ENTRE_BLOCOS,
    identificacao: `${input.issuerName}${input.issuerCrm ? `, CRM ${input.issuerCrm}` : ""}`,
    campo: ROTULOS_DO_RECIBO.issuerName,
    fonte: bold,
    larguraDaColuna: width / 2,
  });
  desenharAssinatura(page, assinatura, {
    x: margin + width / 4,
    larguraDaColuna: width / 2,
    fonte: bold,
    color: text,
  });

  desenharTexto(page, AVISO_NFSE, {
    campo: "aviso de NFS-e",
    x: margin,
    y: Y_DO_AVISO,
    size: TAMANHO_DO_AVISO,
    font,
    color: muted,
    larguraMax: width,
  });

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
  /**
   * ☠️ O RENDER TEM DE SER DETERMINÍSTICO — MESMO TEXTO, MESMOS BYTES (N6).
   *
   * O `PDFDocument.create()` carimba `CreationDate` e `ModDate` com o relógio,
   * num stream de metadados comprimido. Sem fixá-las, dois renders do MESMO
   * conteúdo separados por um segundo saem com bytes diferentes — medido:
   * `f370ef003e97` × `82bcd2a2e33c`, `/Length 362` × `361`.
   *
   * 🔴 POR QUE ISSO CUSTAVA DINHEIRO: a âncora de idempotência da 4.1 é o
   * `sourceSha256`, o SHA-256 **destes bytes**. Não-determinismo aqui quebra a
   * promessa literal da feature — *conteúdo igual reaproveita a linha* — e o
   * mesmo texto abre uma tentativa nova e **cobra outra assinatura**. O caminho
   * medido é o texto voltar a uma versão já assinada (T1 → T2 → T1): a chave
   * guardada em `entry.pdfKey` deixa de bater, o T1 é re-renderizado, e o SHA
   * sai diferente do que a linha paga guardou.
   *
   * `approvedAt` é a escolha certa para a estampa: é um fato do prontuário, já
   * chega aqui, e não muda entre renders da mesma versão. Usar `new Date()`
   * fixo por chamada resolveria o sintoma e deixaria a propriedade dependendo
   * de o chamador lembrar.
   *
   * ⚠️ Este bloco vale para o prontuário porque é ele que é renderizado no
   * momento da assinatura. `renderDocumentPdf` e `renderReceiptPdf` produzem o
   * artefato na EMISSÃO e a assinatura busca os bytes prontos do storage —
   * então o não-determinismo deles não alcança a âncora. Se algum dia um deles
   * passar a ser re-renderizado, precisa do mesmo tratamento.
   */
  pdf.setCreationDate(entrada.approvedAt);
  pdf.setModificationDate(entrada.approvedAt);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const green = rgb(0, 0.41, 0.28);
  const text = rgb(0.09, 0.11, 0.1);
  const muted = rgb(0.36, 0.42, 0.39);
  const margin = 56;
  const pageSize: [number, number] = [595.28, 841.89]; // A4
  const width = pageSize[0] - margin * 2;

  /* ═══════════════════════════════════════════════════════════════════════
   * O PÉ DA FOLHA, EMPILHADO DE BAIXO PARA CIMA — a mesma pilha dos outros
   * dois geradores, com quatro degraus: aviso legal, hash, autoria e régua.
   *
   * ☠️ ERAM QUATRO ORDENADAS FIXAS (46, 58, 70, 84) e uma reserva de 96 que
   * não conhecia nenhuma delas — com a AUTORIA em `drawText` CRU. Medido: nome
   * de 120 caracteres (o teto do `UpdateMyNameSchema`, não entrada adversarial)
   * ia a `x=748,4` numa folha de 595,28; a 160, a `x=924,1`. O achado estava
   * ABERTO e declarado em `test/pdf-saneamento-de-todo-campo.test.ts`.
   *
   * 🔴 E é o gerador mais permanente dos três: `signature.ts` grava este PDF no
   * storage e comita o `pdfKey` ANTES de assinar, num bloco idempotente — falhou
   * a assinatura, o artefato truncado FICA e é reaproveitado. O que sumia era o
   * nome de quem APROVOU o prontuário, num documento que a CFM manda guardar 20
   * anos.
   * ═══════════════════════════════════════════════════════════════════════ */
  const AUTORIA =
    `Aprovado por ${input.authorName}${input.authorCrm ? `, CRM ${input.authorCrm}` : ""}` +
    ` em ${formatClinicDate(input.approvedAt)}`;
  const TAMANHO_DA_AUTORIA = 8.5;
  const ENTRELINHA_DA_AUTORIA = 12;
  const TAMANHO_DO_MIUDO = 7;
  const ENTRELINHA_DO_MIUDO = 9;
  /** A âncora da pilha: onde a última linha do aviso legal encosta no chão. */
  const PISO_DO_RODAPE = 37;

  const avisoLegal = (pagina: number | string, total: number | string): string =>
    `Registro eletrônico Zyma · página ${pagina} de ${total} · a conformidade com a ` +
    `Resolução CFM nº 1.821/2007 depende da assinatura digital ICP-Brasil`;

  /*
   * ⚠️ A reserva é medida com um contador de TRÊS DÍGITOS. O total de páginas só
   * se conhece depois de escrever o corpo, e o corpo precisa do piso antes —
   * reservar a MAIOR das alturas possíveis nunca reserva de menos, e um
   * prontuário de 1.000 páginas não existe.
   */
  const yDoAviso = ancorarAcimaDe({
    yPreferido: 0,
    piso: PISO_DO_RODAPE,
    texto: avisoLegal(999, 999),
    font,
    size: TAMANHO_DO_MIUDO,
    larguraMax: width,
    entrelinha: ENTRELINHA_DO_MIUDO,
    campo: "aviso legal do rodapé",
  });
  const yDoHash = topoDaTinta(yDoAviso, font, TAMANHO_DO_MIUDO) + FOLGA_ENTRE_BLOCOS;
  const yDaAutoria = ancorarAcimaDe({
    yPreferido: 0,
    // Sem hash não há degrau de hash: a autoria desce e ocupa o lugar dele.
    piso:
      topoDaTinta(input.contentHash ? yDoHash : yDoAviso, font, TAMANHO_DO_MIUDO) +
      FOLGA_ENTRE_BLOCOS,
    texto: AUTORIA,
    font: bold,
    size: TAMANHO_DA_AUTORIA,
    larguraMax: width,
    entrelinha: ENTRELINHA_DA_AUTORIA,
    campo: ROTULOS_DO_PRONTUARIO.authorName,
  });
  const yDaRegua = topoDaTinta(yDaAutoria, bold, TAMANHO_DA_AUTORIA) + FOLGA_ENTRE_BLOCOS;
  const ESPESSURA_DA_REGUA = 0.6;
  /** Reserva do rodapé — derivada da pilha, com 96 como piso de conforto. */
  const bottomLimit = Math.max(96, yDaRegua + ESPESSURA_DA_REGUA + FOLGA_DO_CORPO);

  let page: PDFPage = pdf.addPage(pageSize);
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
      start: { x: margin, y: yDaRegua },
      end: { x: p.getWidth() - margin, y: yDaRegua },
      thickness: ESPESSURA_DA_REGUA,
      color: muted,
    });
    desenharTexto(p, AUTORIA, {
      campo: ROTULOS_DO_PRONTUARIO.authorName,
      x: margin,
      y: yDaAutoria,
      size: TAMANHO_DA_AUTORIA,
      font: bold,
      color: text,
      larguraMax: width,
      entrelinha: ENTRELINHA_DA_AUTORIA,
    });
    if (input.contentHash) {
      desenharTexto(p, `Integridade (sha-256): ${input.contentHash}`, {
        campo: ROTULOS_DO_PRONTUARIO.contentHash,
        x: margin,
        y: yDoHash,
        size: TAMANHO_DO_MIUDO,
        font,
        color: muted,
        larguraMax: width,
        entrelinha: ENTRELINHA_DO_MIUDO,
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
    desenharTexto(p, avisoLegal(i + 1, total), {
      campo: "aviso legal do rodapé",
      x: margin,
      y: yDoAviso,
      size: TAMANHO_DO_MIUDO,
      font,
      color: muted,
      larguraMax: width,
      entrelinha: ENTRELINHA_DO_MIUDO,
    });
  });

  return pdf.save();
}
