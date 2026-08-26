import "server-only";
import {
  CLINICAL_EXPORT_OMISSIONS,
  CLINICAL_EXPORT_SCHEMA_VERSION,
  IMPORTED_MIME_EXTENSION,
  type ClinicalExport,
  type ImportedRecordMime,
} from "@repo/contracts";
import { prisma, withTenant } from "@repo/db";

/**
 * Motor de serialização do registro clínico (Épico 23).
 *
 * Construído UMA vez e usado pelos dois fluxos: a portabilidade por paciente
 * (o caso do dia a dia) e a exportação da clínica inteira (a saída no
 * cancelamento). São necessidades diferentes com a mesma serialização.
 *
 * ⚠️ TODA leitura passa por `withTenant`. Este módulo varre muitos pacientes
 * no caso B, e é exatamente o tipo de código onde um `prisma` cru vazaria
 * dado de outra clínica sem ninguém notar — o RLS é fail-closed, então
 * esquecer o contexto devolve zero linhas em vez de dado alheio, mas a
 * disciplina é não depender disso.
 */

export interface PatientRecordResult {
  json: ClinicalExport;
  /** PDFs a incluir no pacote: chave no storage → nome dentro do zip. */
  files: { storageKey: string; path: string }[];
}

/**
 * Monta o registro completo de UM paciente.
 *
 * Não inclui transcrição bruta nem rascunho da IA — decisão registrada em
 * `@repo/contracts/clinical-export`, e declarada no próprio JSON (`omissions`).
 */
export async function buildPatientRecord(
  tenantId: string,
  clinicName: string,
  patientId: string,
): Promise<PatientRecordResult | null> {
  const data = await withTenant(tenantId, async (tx) => {
    const patient = await tx.patient.findUnique({ where: { id: patientId } });
    if (!patient) return null;

    const [appointments, documents, consents] = await Promise.all([
      tx.appointment.findMany({
        where: { patientId },
        orderBy: { startsAt: "asc" },
      }),
      tx.document.findMany({
        where: { patientId },
        orderBy: { createdAt: "asc" },
      }),
      tx.consent.findMany({ where: { patientId }, orderBy: { givenAt: "asc" } }),
    ]);

    /*
     * As notas chegam por Appointment → ProntuarioDraft → ProntuarioEntry.
     * Só entram as APROVADAS (o `ProntuarioEntry` só existe após aprovação),
     * que é precisamente o registro médico-legal.
     */
    const draftIds = await tx.prontuarioDraft.findMany({
      where: { appointment: { patientId } },
      select: { id: true },
    });
    const entries = draftIds.length
      ? await tx.prontuarioEntry.findMany({
          where: { draftId: { in: draftIds.map((d) => d.id) } },
          orderBy: { signedAt: "asc" },
          // Adendos (Épico 30). Nota exportada SEM os adendos afirma algo que o
          // médico já corrigiu — é registro incompleto, não registro enxuto.
          include: { addenda: { orderBy: { createdAt: "asc" } } },
        })
      : [];

    /*
     * Registros importados de papel (D40/D42 · feature 2.4). A leitura da
     * `extraction` — os 13 campos canônicos, CONTEÚDO CLÍNICO (invariante 3) —
     * acontece AQUI porque este é um dos arquivos exemptos do guard de acesso
     * clínico, e sob o gate `prontuario:read_content` que a action de export já
     * exige. `select` explícito de metadado + extração; nada de linha inteira.
     */
    const importedRecords = await tx.importedRecord.findMany({
      where: { patientId },
      orderBy: [{ sourceDate: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        title: true,
        fileKey: true,
        mimeType: true,
        pageCount: true,
        sourceDate: true,
        extraction: true,
      },
    });

    return { patient, appointments, documents, consents, entries, importedRecords };
  });

  if (!data) return null;
  const { patient, appointments, documents, consents, entries, importedRecords } = data;

  // Nome do autor: tabela de auth, sem RLS — ids derivados de linhas já
  // escopadas ao tenant acima.
  /*
   * Quem precisa aparecer como Practitioner: quem APROVOU nota **e** quem
   * ATENDEU consulta.
   *
   * Só `approvedBy` não basta — descoberto na revisão do Épico 27. Uma
   * consulta cancelada, ou de um médico que não usa o scribe, tem `doctorId`
   * sem nota aprovada; o `Encounter` do FHIR referenciava esse profissional e
   * o recurso não estava no bundle. Referência pendurada é o defeito clássico
   * de bundle: o arquivo abre, e metade dos links não resolve.
   *
   * Procedência dos dois: linhas já lidas sob RLS acima. `user` é camada de
   * auth (sem RLS), então o que garante o isolamento é de onde vêm os ids.
   */
  const authorIds = [
    ...new Set(
      [
        ...entries.map((e) => e.approvedBy),
        ...appointments.map((a) => a.doctorId),
        // Autor de ADENDO (Épico 30). Pela mesma razão do `doctorId` acima:
        // quem retificou aparece na nota exportada, e sem entrar aqui viraria
        // outra referência pendurada — o defeito que o Épico 27 consertou.
        ...entries.flatMap((e) => e.addenda.map((a) => a.authorId)),
      ].filter((v): v is string => !!v),
    ),
  ];
  const authors = authorIds.length
    ? await prisma.user.findMany({
        where: { id: { in: authorIds } },
        // `crm` entrou no Épico 27: o Practitioner do FHIR precisa do registro
        // no conselho. É dado profissional público (consta na receita e no
        // atestado), não dado pessoal do médico.
        select: { id: true, name: true, crm: true },
      })
    : [];
  const authorName = new Map(authors.map((a) => [a.id, a.name]));

  const files: PatientRecordResult["files"] = [];
  const slug = patientFolder(patient.name, patient.id);

  /*
   * Registros importados no pacote (D40/D42 · feature 2.4).
   *
   * O `fileKey` é PREFIXO; cada objeto no storage é `${fileKey}${i}`. O número de
   * OBJETOS não é o `pageCount`: um PDF é UM objeto (`${fileKey}0`) — o `pageCount`
   * ali conta as páginas INTERNAS do PDF —, enquanto um conjunto de fotos tem um
   * objeto por foto. Iterar `pageCount` num PDF pediria chaves que não existem.
   *
   * O caminho no pacote é derivado AQUI (mesma disciplina de `patientFolder`): um
   * PDF vira um arquivo; fotos ganham subpasta com uma página por arquivo. Cada
   * página entra em `files` para o empacotador buscar no storage — arquivo ausente
   * cai em `missingFiles`, não derruba o pacote.
   */
  const importedRecordsJson: ClinicalExport["importedRecords"] = importedRecords.map((rec) => {
    const objectCount = rec.mimeType === "application/pdf" ? 1 : rec.pageCount;
    const ext = IMPORTED_MIME_EXTENSION[rec.mimeType as ImportedRecordMime] ?? "bin";
    const recSlug = `${sanitizeFileName(rec.title)}-${rec.id.slice(0, 8)}`;
    const pages: { path: string; contentType: string }[] = [];
    for (let i = 0; i < objectCount; i++) {
      const path =
        objectCount === 1
          ? `pacientes/${slug}/importados/${recSlug}.${ext}`
          : `pacientes/${slug}/importados/${recSlug}/pagina-${String(i + 1).padStart(2, "0")}.${ext}`;
      files.push({ storageKey: `${rec.fileKey}${i}`, path });
      pages.push({ path, contentType: rec.mimeType });
    }
    return {
      resourceType: "ImportedRecord" as const,
      id: rec.id,
      origem: "importado" as const,
      title: rec.title,
      sourceDate: rec.sourceDate?.toISOString() ?? null,
      pageCount: rec.pageCount,
      mimeType: rec.mimeType,
      files: pages,
      // Extração NULA vira `null` explícito (não placeholder vazio): o consumidor
      // sabe que existe o registro e que não há índice extraído.
      extraction: rec.extraction ?? null,
    };
  });

  const json: ClinicalExport = {
    schemaVersion: CLINICAL_EXPORT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    clinic: { id: tenantId, name: clinicName },
    practitioners: authors.map((a) => ({
      resourceType: "Practitioner" as const,
      id: a.id,
      name: a.name,
      crm: a.crm,
    })),
    patient: {
      resourceType: "Patient",
      id: patient.id,
      name: patient.name,
      birthDate: patient.birthDate?.toISOString() ?? null,
      phone: patient.phone,
      cpf: patient.cpf,
      sex: patient.sex,
      createdAt: patient.createdAt.toISOString(),
    },
    encounters: appointments.map((a) => ({
      resourceType: "Encounter" as const,
      id: a.id,
      startsAt: a.startsAt.toISOString(),
      durationMin: a.durationMin,
      type: a.type,
      status: a.status,
      practitionerId: a.doctorId,
      notes: a.notes,
    })),
    notes: entries.map((e) => ({
      resourceType: "ClinicalNote" as const,
      id: e.id,
      signedAt: e.signedAt.toISOString(),
      icpSignedAt: e.icpSignedAt?.toISOString() ?? null,
      /*
       * D63, aplicada ao irmão (achado C4): o `icpSignedAt` AFIRMA que o
       * prontuário foi assinado; sem isto ninguém distingue teste de real.
       *
       * ⚠️ SEM `as` (achado D4 do delta). O cast era desnecessário — o campo
       * existe no `schema.prisma` e no client gerado — e o auditor observou
       * que ele apagaria a rede do `tsc` no dia em que `signatureAdapter`
       * entrar na projeção `CLINICAL_ACCESS_METADATA_ONLY` com `select`
       * explícito (o próprio schema diz que isso vai acontecer).
       *
       * ⛔ HONESTIDADE SOBRE A PROVA: tentei ISOLAR esse efeito simulando o
       * campo fora de um `select` e **não consegui** — omitir um campo quebra
       * outros antes, e o `tsc` reprovou com e sem o cast. Então o que
       * sustenta a remoção é o cast ser desnecessário, não uma medição da
       * cegueira. A afirmação do auditor é plausível e não foi verificada.
       */
      signatureAdapter: e.signatureAdapter ?? null,
      practitionerId: e.approvedBy,
      practitionerName: e.approvedBy ? (authorName.get(e.approvedBy) ?? null) : null,
      contentHash: e.contentHash,
      content: e.content,
      addenda: e.addenda.map((a) => ({
        id: a.id,
        text: a.text,
        createdAt: a.createdAt.toISOString(),
        practitionerId: a.authorId,
        practitionerName: authorName.get(a.authorId) ?? null,
      })),
    })),
    documents: documents.map((d) => {
      // Prefere o PDF ASSINADO quando existir: é a versão com valor legal.
      const key = d.signedPdfKey ?? d.pdfKey;
      /*
       * ⚠️ O `slug` JÁ LEVA o sufixo do id — e isso é correção de um bug do
       * Épico 23 encontrado na revisão do 27.
       *
       * Antes, este caminho era `pacientes/<slug>/...` enquanto a chave real
       * dentro do zip era `pacientes/<slug>-<id8>/...` (o empacotador
       * reescrevia a chave, mas não este valor). Resultado: `registro.json`
       * apontava para um arquivo que não existia no pacote — e o Épico 27
       * levaria o mesmo caminho quebrado para um TERCEIRO arquivo, o FHIR,
       * onde um consumidor automático tentaria resolvê-lo de verdade.
       *
       * Agora a pasta é montada UMA vez, aqui, e o empacotador só usa.
       */
      const path = `pacientes/${slug}/documentos/${sanitizeFileName(d.title)}-${d.id.slice(0, 8)}.pdf`;
      if (key) files.push({ storageKey: key, path });
      return {
        resourceType: "DocumentReference" as const,
        id: d.id,
        kind: d.kind,
        title: d.title,
        createdAt: d.createdAt.toISOString(),
        signatureStatus: d.signatureStatus,
        signedAt: d.signedAt?.toISOString() ?? null,
        /*
         * 🔴 A QUINTA SUPERFÍCIE DO AVISO DE MODO TESTE, e a única que AFIRMA
         * em vez de omitir (achado B3 do gate `testar-sistema:features`,
         * aprovado pelo dono em 25/08/2026).
         *
         * As outras quatro deixavam de mostrar um aviso a uma PESSOA. Esta
         * escreve `signatureStatus: "ASSINADO"` num manifesto legível por
         * MÁQUINA — e o consumidor previsto não é humano: este mesmo caminho
         * vira FHIR no Épico 27, onde um consumidor automático tentaria
         * resolver a assinatura de verdade.
         *
         * Um registro de portabilidade que afirma "assinado" sobre uma
         * assinatura de teste é dado errado, não aviso faltando.
         *
         * ⚠️ `null` em documento anterior à migration do sprint 2 significa
         * "não sabemos", e é assim que deve ser lido — não como "certillion".
         */
        signatureAdapter: d.signatureAdapter ?? null,
        file: key ? path : null,
      };
    }),
    importedRecords: importedRecordsJson,
    consents: consents.map((c) => ({
      resourceType: "Consent" as const,
      id: c.id,
      termVersion: c.termVersion,
      givenAt: c.givenAt.toISOString(),
    })),
    omissions: CLINICAL_EXPORT_OMISSIONS,
  };

  return { json, files };
}

/** Ids dos pacientes da clínica — a varredura do caso B, sob RLS. */
export async function listPatientIds(tenantId: string): Promise<string[]> {
  const rows = await withTenant(tenantId, (tx) =>
    tx.patient.findMany({ select: { id: true }, orderBy: { createdAt: "asc" } }),
  );
  return rows.map((r) => r.id);
}

/**
 * Nome da pasta do paciente dentro do pacote. **Fonte única.**
 *
 * Existe como função exportada por causa de um bug real: o caminho gravado no
 * `registro.json` e a chave usada no zip eram montados em ARQUIVOS DIFERENTES,
 * com fórmulas diferentes — o JSON dizia `pacientes/<nome>/...` e o zip
 * guardava `pacientes/<nome>-<id8>/...`. Os caminhos declarados no pacote
 * apontavam para arquivos que não existiam nele.
 *
 * Passou despercebido no Épico 23 porque ninguém segue caminho de JSON à mão.
 * Ficou grave no 27, quando o mesmo caminho entrou no `attachment.url` do
 * FHIR, onde um consumidor resolve automaticamente.
 *
 * Duas fórmulas separadas voltariam a divergir na próxima mudança; uma função
 * só não tem como.
 *
 * O sufixo do id desempata homônimos: dois "Maria Silva" colapsariam na mesma
 * pasta e um sobrescreveria o outro, em silêncio.
 */
export function patientFolder(patientName: string, patientId: string): string {
  return `${sanitizeFileName(patientName)}-${patientId.slice(0, 8)}`;
}

/** Nome de arquivo seguro: sem acento, sem separador de caminho. */
export function sanitizeFileName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .toLowerCase() || "arquivo";
}
