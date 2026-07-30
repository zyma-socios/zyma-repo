import "server-only";
import { zipSync } from "fflate";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { IMPORTED_RECORD_BADGE_TEXT, type ClinicalExport } from "@repo/contracts";
import { toFhirBundle, type StoragePort } from "@repo/core";
import {
  buildPatientRecord,
  patientFolder,
  sanitizeFileName,
  type PatientRecordResult,
} from "./clinical-export";
import { formatClinicDate } from "@/lib/date-format";

/**
 * Empacotamento do export (Épico 23) — o que sai do motor vira arquivo.
 *
 * Um pacote é sempre um zip com a mesma forma, seja de um paciente ou da
 * clínica inteira:
 *
 *   LEIA-ME.txt
 *   pacientes/<nome>/registro.json       ← formato aberto da Zyma (art. 18)
 *   pacientes/<nome>/registro-fhir.json  ← Bundle FHIR R4 (Épico 27)
 *   pacientes/<nome>/registro.pdf        ← a mesma coisa, legível por humano
 *   pacientes/<nome>/documentos/*.pdf    ← receitas, atestados, laudos
 *
 * Três formatos porque são três leitores diferentes: o JSON é para quem
 * escreve um parser, o FHIR é para quem já tem um, e o PDF é para a pessoa.
 * Exportar só JSON é cumprir a lei e falhar com o paciente.
 */

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 56;

/** Um pacote pronto para gravar/baixar. */
export interface ExportPackage {
  bytes: Uint8Array;
  fileName: string;
  patientCount: number;
  /** Chaves de storage que existiam no banco mas não no bucket. */
  missingFiles: string[];
}

/**
 * Monta o pacote de UM paciente.
 *
 * Devolve `null` quando o paciente não existe **no tenant** — a checagem é
 * consequência do `withTenant` lá no motor, não de um `if` aqui: pedir o id de
 * paciente de outra clínica simplesmente não acha nada.
 */
export async function buildPatientPackage(
  tenantId: string,
  clinicName: string,
  patientId: string,
  storage: StoragePort,
): Promise<ExportPackage | null> {
  const record = await buildPatientRecord(tenantId, clinicName, patientId);
  if (!record) return null;

  const files: Record<string, Uint8Array> = {};
  const missing = await addPatientToTree(record, files, storage);
  files["LEIA-ME.txt"] = utf8(
    readme(clinicName, 1, record.json.patient.name, record.json.importedRecords.length > 0),
  );

  return {
    bytes: zipSync(files, { level: 6 }),
    fileName: `zyma-registro-${sanitizeFileName(record.json.patient.name)}-${stamp()}.zip`,
    patientCount: 1,
    missingFiles: missing,
  };
}

/**
 * Monta o pacote da CLÍNICA INTEIRA.
 *
 * Roda no worker, nunca numa request: uma clínica com centenas de pacientes
 * significa centenas de PDFs vindos do storage. `onProgress` existe para o
 * chamador registrar avanço — um export que parece travado é indistinguível de
 * um export quebrado para quem está cancelando a assinatura.
 */
export async function buildClinicPackage(
  tenantId: string,
  clinicName: string,
  patientIds: string[],
  storage: StoragePort,
  onProgress?: (done: number, total: number) => Promise<void>,
): Promise<ExportPackage> {
  const files: Record<string, Uint8Array> = {};
  const missing: string[] = [];
  let hasImported = false;
  let done = 0;

  for (const patientId of patientIds) {
    const record = await buildPatientRecord(tenantId, clinicName, patientId);
    if (record) {
      missing.push(...(await addPatientToTree(record, files, storage)));
      if (record.json.importedRecords.length > 0) hasImported = true;
    }
    done += 1;
    // A cada 10 (e no fim) para não transformar progresso em carga de escrita.
    if (onProgress && (done % 10 === 0 || done === patientIds.length)) {
      await onProgress(done, patientIds.length);
    }
  }

  // O LEIA-ME só menciona registros importados se o pacote de fato tiver algum.
  files["LEIA-ME.txt"] = utf8(readme(clinicName, patientIds.length, undefined, hasImported));
  return {
    bytes: zipSync(files, { level: 6 }),
    fileName: `zyma-clinica-${sanitizeFileName(clinicName)}-${stamp()}.zip`,
    patientCount: patientIds.length,
    missingFiles: missing,
  };
}

/** Acrescenta um paciente à árvore do zip. Devolve as chaves não encontradas. */
async function addPatientToTree(
  record: PatientRecordResult,
  files: Record<string, Uint8Array>,
  storage: StoragePort,
): Promise<string[]> {
  // Mesma função que o motor usou para gravar os caminhos no JSON — ver a
  // nota em `patientFolder`. Duas fórmulas separadas foi exatamente o bug.
  const dir = `pacientes/${patientFolder(record.json.patient.name, record.json.patient.id)}`;

  files[`${dir}/registro.json`] = utf8(JSON.stringify(record.json, null, 2));
  files[`${dir}/registro.pdf`] = await renderRecordPdf(record.json);
  /*
   * FHIR R4 (Épico 27) — TERCEIRO formato, ao lado do JSON e do PDF, saindo
   * do MESMO registro já coletado. O serializador é função pura em
   * `@repo/core`: nenhuma query a mais, nenhuma segunda fonte de verdade.
   *
   * Para que serve cada um, já que são três:
   *   registro.json  → formato da Zyma, legível e completo
   *   registro.pdf   → para a pessoa ler e imprimir
   *   registro-fhir.json → para OUTRO SISTEMA importar sem escrever parser
   *
   * ⚠️ FHIR válido não é RNDS. Ver o cabeçalho de `@repo/core/fhir/bundle`.
   */
  files[`${dir}/registro-fhir.json`] = utf8(
    JSON.stringify(toFhirBundle(record.json), null, 2),
  );

  const missing: string[] = [];
  for (const file of record.files) {
    const bytes = await storage.readObject(file.storageKey);
    if (!bytes) {
      missing.push(file.storageKey);
      continue;
    }
    /*
     * Sem reescrita: `file.path` JÁ é a chave final, porque o motor e este
     * empacotador derivam a pasta da mesma forma. A reescrita anterior era o
     * que mascarava a divergência — ela consertava a chave do zip e deixava o
     * caminho declarado no JSON errado.
     */
    files[file.path] = bytes;
  }
  return missing;
}

/**
 * Renderiza o registro como PDF legível.
 *
 * É a versão que a pessoa abre. O conteúdo das notas é `Json` no banco
 * (prontuário estruturado), então a impressão é genérica: percorre chaves e
 * valores em vez de assumir um formato fixo — assim uma nota antiga com
 * campos diferentes não some da folha.
 */
export async function renderRecordPdf(data: ClinicalExport): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  let page = pdf.addPage(A4);
  let y = A4[1] - MARGIN;

  const nextPage = () => {
    page = pdf.addPage(A4);
    y = A4[1] - MARGIN;
  };

  const write = (text: string, size: number, useBold = false, indent = 0) => {
    const f = useBold ? bold : font;
    const width = A4[0] - MARGIN * 2 - indent;
    for (const line of wrap(sanitize(text), f, size, width)) {
      if (y < MARGIN + size) nextPage();
      page.drawText(line, {
        x: MARGIN + indent,
        y,
        size,
        font: f,
        color: rgb(0.1, 0.1, 0.12),
      });
      y -= size * 1.45;
    }
  };
  const gap = (n = 10) => {
    y -= n;
  };
  const heading = (text: string) => {
    gap(14);
    if (y < MARGIN + 60) nextPage();
    write(text, 13, true);
    gap(2);
  };
  /*
   * Tarja de origem (D41) — espelha a tarja de mock-signature.ts:53-68: retângulo
   * âmbar + texto. Marca visualmente que o bloco de importados NÃO passou pela
   * aprovação da Zyma. O texto é a fonte única `IMPORTED_RECORD_BADGE_TEXT`.
   */
  const tarja = (text: string) => {
    const h = 22;
    if (y < MARGIN + h + 6) nextPage();
    const top = y;
    page.drawRectangle({
      x: MARGIN,
      y: top - h,
      width: A4[0] - MARGIN * 2,
      height: h,
      color: rgb(1, 0.95, 0.8),
      borderColor: rgb(0.72, 0.53, 0.04),
      borderWidth: 1,
    });
    page.drawText(sanitize(text), {
      x: MARGIN + 8,
      y: top - h + 7,
      size: 9,
      font: bold,
      color: rgb(0.55, 0.35, 0),
    });
    y = top - h - 8;
  };

  write("Registro clínico — exportação", 18, true);
  write(`${data.clinic.name} · gerado em ${formatDateTime(data.exportedAt)}`, 9);
  gap(8);

  heading("Paciente");
  write(data.patient.name, 12, true);
  const idLines = [
    data.patient.birthDate ? `Nascimento: ${formatDate(data.patient.birthDate)}` : null,
    data.patient.cpf ? `CPF: ${data.patient.cpf}` : null,
    data.patient.phone ? `Telefone: ${data.patient.phone}` : null,
    data.patient.sex ? `Sexo: ${data.patient.sex}` : null,
  ].filter(Boolean) as string[];
  if (idLines.length) write(idLines.join("  ·  "), 9);

  heading(`Notas de prontuário assinadas (${data.notes.length})`);
  if (!data.notes.length) write("Nenhuma nota assinada no período.", 10);
  for (const note of data.notes) {
    gap(6);
    write(
      `${formatDateTime(note.signedAt)}${note.practitionerName ? ` — ${note.practitionerName}` : ""}`,
      10,
      true,
    );
    for (const [label, value] of flatten(note.content)) {
      write(`${label}: ${value}`, 9.5, false, 12);
    }
    if (note.contentHash) write(`Integridade (sha-256): ${note.contentHash}`, 7, false, 12);
    if (note.icpSignedAt) {
      write(`Assinado digitalmente (ICP-Brasil) em ${formatDateTime(note.icpSignedAt)}`, 7, false, 12);
    }
  }

  heading(`Consultas (${data.encounters.length})`);
  if (!data.encounters.length) write("Nenhuma consulta registrada.", 10);
  for (const e of data.encounters) {
    write(`${formatDateTime(e.startsAt)} · ${e.type} · ${e.status} · ${e.durationMin} min`, 9.5, false, 12);
  }

  heading(`Documentos emitidos (${data.documents.length})`);
  if (!data.documents.length) write("Nenhum documento emitido.", 10);
  for (const d of data.documents) {
    write(
      `${formatDate(d.createdAt)} · ${d.title}${d.file ? ` · arquivo: ${d.file}` : " · (PDF indisponível)"}`,
      9.5,
      false,
      12,
    );
  }

  /*
   * Registros importados (feature 2.4). Só aparece quando há algum — sem seção
   * nem tarja num pacote sem importados. A tarja de D41 encabeça o bloco; cada
   * registro lista o(s) arquivo(s) original(is) (o documento válido, D40) e, se
   * houver, a extração da IA marcada como índice auxiliar não aprovado.
   */
  if (data.importedRecords.length) {
    heading(`Registros importados (${data.importedRecords.length})`);
    tarja(IMPORTED_RECORD_BADGE_TEXT);
    for (const imp of data.importedRecords) {
      gap(6);
      const dataLabel = imp.sourceDate ? formatDate(imp.sourceDate) : "data não informada";
      write(`${imp.title} · ${dataLabel} · ${imp.pageCount} pág.`, 10, true);
      for (const f of imp.files) write(`arquivo: ${f.path}`, 8, false, 12);
      // Extração nula (ou objeto vazio) não gera seção — sem placeholder vazio.
      if (
        imp.extraction &&
        typeof imp.extraction === "object" &&
        Object.keys(imp.extraction).length > 0
      ) {
        write("Extração automática (índice auxiliar, não aprovado pelo médico):", 9, true, 12);
        for (const [label, value] of flatten(imp.extraction)) {
          write(`${label}: ${value}`, 9, false, 20);
        }
      }
    }
  }

  heading(`Consentimentos (${data.consents.length})`);
  if (!data.consents.length) write("Nenhum consentimento registrado.", 10);
  for (const c of data.consents) {
    write(`${formatDateTime(c.givenAt)} · termo versão ${c.termVersion}`, 9.5, false, 12);
  }

  heading("O que NÃO está neste pacote");
  for (const o of data.omissions) {
    write(`• ${o.what}`, 9.5, true, 12);
    write(o.why, 9, false, 20);
  }

  return pdf.save();
}

/** Achata o Json da nota em pares legíveis, sem assumir formato. */
function flatten(content: unknown, prefix = ""): [string, string][] {
  if (content === null || content === undefined) return [];
  if (typeof content !== "object") return [[prefix || "Conteúdo", String(content)]];
  if (Array.isArray(content)) {
    return content.flatMap((item, i) => flatten(item, `${prefix}[${i + 1}]`));
  }
  return Object.entries(content as Record<string, unknown>).flatMap(([k, v]) =>
    flatten(v, prefix ? `${prefix} › ${humanize(k)}` : humanize(k)),
  );
}

function humanize(key: string): string {
  const spaced = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/**
 * As fontes Standard-14 do pdf-lib são WinAnsi: caractere fora dessa tabela
 * derruba o `drawText`. Um prontuário em português está cheio de acento, e um
 * export que estoura por causa de um "ç" é um export que não existe.
 */
function sanitize(text: string): string {
  return text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    // Mantém ASCII imprimível + Latin-1 (onde vivem os acentos do português).
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "");
}

function wrap(
  text: string,
  font: { widthOfTextAtSize: (t: string, s: number) => number },
  size: number,
  maxWidth: number,
): string[] {
  const out: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    for (const word of paragraph.split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) > maxWidth && line) {
        out.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    out.push(line);
  }
  return out;
}

function readme(
  clinicName: string,
  patients: number,
  patientName: string | undefined,
  hasImported: boolean,
): string {
  const linhas: string[] = [
    "REGISTRO CLÍNICO EXPORTADO — ZYMA",
    "",
    `Clínica: ${clinicName}`,
    patientName ? `Paciente: ${patientName}` : `Pacientes: ${patients}`,
    "",
    "O QUE TEM AQUI",
    "",
    "  pacientes/<nome>/registro.json       Dados em formato aberto, para importar",
    "                                       em outro sistema.",
    "  pacientes/<nome>/registro-fhir.json  O mesmo conteúdo em FHIR R4, o padrão",
    "                                       internacional de troca de dados de",
    "                                       saúde. Se o sistema de destino já lê",
    "                                       FHIR, use este.",
    "  pacientes/<nome>/registro.pdf        O mesmo conteúdo, para ler e imprimir.",
    "  pacientes/<nome>/documentos/         Receitas, atestados e laudos emitidos,",
    "                                       em PDF (a versão assinada, quando",
    "                                       existir).",
  ];

  // Só menciona a pasta importados/ quando o pacote realmente contém algum.
  if (hasImported) {
    linhas.push(
      "  pacientes/<nome>/importados/         Prontuários de papel anexados na Zyma",
      "                                       (fotos ou PDF), no arquivo original.",
    );
  }

  linhas.push(
    "",
    "SOBRE O ARQUIVO FHIR",
    "",
    "  Ele segue o padrão FHIR R4 e pode ser importado por qualquer sistema que",
    "  o suporte. Os campos de texto clínico vêm como texto, sem código de",
    "  terminologia (CID e afins), porque a Zyma registra a nota em português e",
    "  não coleta esses códigos — preferimos não preencher a preencher errado.",
  );

  if (hasImported) {
    linhas.push(
      "",
      "SOBRE OS REGISTROS IMPORTADOS",
      "",
      "  A pasta importados/ traz prontuários físicos anexados à Zyma — foto ou",
      "  PDF do papel. O ARQUIVO ORIGINAL é o documento válido: ele NÃO passou",
      "  pelo fluxo de aprovação da Zyma e não tem autoria assinada por um médico",
      "  aqui dentro (é o que a marca de origem indica na ficha, no visualizador,",
      "  no PDF e neste pacote).",
      "",
      "  Quando o registro.json ou o PDF trazem uma \"extração automática\", ela é",
      "  um índice gerado por IA para busca e leitura — auxiliar, nunca revisada",
      "  como registro clínico. Em caso de dúvida, vale o arquivo original.",
    );
  }

  linhas.push(
    "",
    "O QUE NÃO TEM",
    "",
    "  Transcrição bruta do áudio e rascunho da IA. O registro clínico é a nota",
    "  revisada e aprovada pelo profissional — é ela que está aqui. O áudio é",
    "  descartado logo após o processamento e não é guardado pela Zyma.",
    "",
    "GUARDE COM CUIDADO",
    "",
    "  Este arquivo contém dados pessoais sensíveis de saúde (LGPD, art. 5º, II).",
    "  A partir do download, a guarda é de quem baixou.",
    "",
    "  Exportar não apaga nada: a clínica continua obrigada a guardar o prontuário",
    "  por 20 anos (Resolução CFM 1.821/2007).",
    "",
  );

  return linhas.join("\n");
}

function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function stamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatDate(iso: string): string {
  return formatClinicDate(new Date(iso));
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  });
}
