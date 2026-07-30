import type { ClinicalExport } from "@repo/contracts";

/**
 * Serializador FHIR R4 do registro clínico (Épico 27).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ISTO É, E O QUE NÃO É
 *
 * Isto produz **recursos FHIR R4 válidos** que o paciente ou o próximo médico
 * consegue consumir, e deixa o modelo pronto para uma transmissão futura
 * custar mapeamento em vez de recomeço.
 *
 * **Isto NÃO é RNDS.** Não há homologação DATASUS, certificado, consentimento
 * via Conecte SUS nem terminologia nacional mapeada. FHIR bem formado e RNDS
 * são coisas diferentes, e chamar um de outro seria exatamente a promessa
 * falsa que o Épico 21 arrancou da tabela de planos.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE AQUI, E PURO
 *
 * A entrada é o `ClinicalExport` que o motor do Épico 23 já monta — nenhuma
 * coleta de dado é duplicada, este módulo só traduz. Sendo função pura, ela é
 * testável sem banco: o risco de um serializador é gerar estrutura errada em
 * silêncio, e teste é a única forma de pegar isso.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * REFERÊNCIAS INTERNAS
 *
 * O bundle é `collection` com referências internas no formato `urn:uuid:` —
 * padrão FHIR para bundle autocontido, sem servidor. Os ids do Zyma são cuid,
 * não UUID, então cada recurso ganha um `id` estável derivado do cuid e as
 * referências apontam para `Tipo/id`. Isso mantém o pacote navegável offline,
 * que é o caso de uso real (paciente levando o registro embora).
 */

/* ── Tipos mínimos de FHIR R4 ──────────────────────────────────────────────
 *
 * Escritos à mão em vez de puxar `@types/fhir`: são ~40 linhas, e uma
 * dependência de tipos só para isto engorda o pacote que o site também
 * carrega. Cobrem exatamente o que geramos — nada de campo inventado.
 */

export interface FhirReference {
  reference: string;
  display?: string;
}
export interface FhirCoding {
  system?: string;
  code?: string;
  display?: string;
}
export interface FhirCodeableConcept {
  coding?: FhirCoding[];
  text?: string;
}
export interface FhirIdentifier {
  system?: string;
  value?: string;
  type?: FhirCodeableConcept;
}
export interface FhirResource {
  resourceType: string;
  id: string;
  [key: string]: unknown;
}
export interface FhirBundle {
  resourceType: "Bundle";
  id: string;
  type: "collection";
  timestamp: string;
  entry: { fullUrl: string; resource: FhirResource }[];
}

/**
 * Sistemas de identificação. Os `urn:` do Zyma são namespaces PRÓPRIOS,
 * declarados como tal — inventar um `system` que se pareça com oficial seria
 * pior que não ter nenhum, porque um consumidor confiaria nele.
 */
const SISTEMA_ZYMA_PACIENTE = "urn:zyma:paciente";
const SISTEMA_ZYMA_CLINICA = "urn:zyma:clinica";
/** CPF tem OID oficial no Brasil; é o único identificador nacional que usamos. */
const SISTEMA_CPF = "urn:oid:2.16.840.1.113883.13.237";
/** Registro no conselho. Não há OID nacional consolidado para CRM. */
const SISTEMA_CRM = "urn:zyma:crm";

/**
 * ⚠️ TERMINOLOGIA NÃO MAPEADA — ponto de extensão explícito.
 *
 * O FHIR espera código de terminologia (CID-10/CID-11 para diagnóstico,
 * SNOMED/LOINC para observação) onde hoje a Zyma tem só texto livre: a nota é
 * redigida em português, sem campo de CID. Deixar `text` sem `coding` é
 * **válido** em FHIR e honesto; preencher com código chutado seria inventar
 * diagnóstico.
 *
 * O que falta para preencher, quando alguém for atrás:
 *   - campo de CID-10 na aprovação do prontuário (produto, não engenharia);
 *   - tabela de-para para tipo de documento (hoje ATESTADO/RECEITA/PEDIDO_EXAME
 *     viram `text`, e o LOINC equivalente exigiria decisão clínica).
 */
function conceito(texto: string): FhirCodeableConcept {
  return { text: texto };
}

/** Mapeia o status da consulta do Zyma para o `Encounter.status` do FHIR. */
function statusEncontro(status: string): string {
  switch (status) {
    case "CONCLUIDO":
      return "finished";
    case "CANCELADO":
      return "cancelled";
    case "EM_ATENDIMENTO":
      return "in-progress";
    case "AGENDADO":
    case "CONFIRMADO":
      return "planned";
    default:
      // `unknown` é valor legítimo do value set, e é a resposta certa para um
      // status que o FHIR não prevê — melhor que forçar num vizinho errado.
      return "unknown";
  }
}

/** `Patient.gender` do FHIR aceita male | female | other | unknown. */
function generoFhir(sexo: string | null): string {
  if (sexo === "F") return "female";
  if (sexo === "M") return "male";
  if (sexo === "OUTRO") return "other";
  return "unknown";
}

/**
 * Traduz o registro exportado num Bundle FHIR R4.
 *
 * O `Composition` é o recurso que amarra tudo — é o "documento clínico" do
 * FHIR, e sem ele o bundle seria uma sacola de recursos soltos sem dizer o
 * que é a nota e o que é anexo.
 */
export function toFhirBundle(registro: ClinicalExport): FhirBundle {
  const recursos: FhirResource[] = [];
  const refOrganizacao = `Organization/${registro.clinic.id}`;
  const refPaciente = `Patient/${registro.patient.id}`;

  /* ── Organization ── */
  recursos.push({
    resourceType: "Organization",
    id: registro.clinic.id,
    identifier: [{ system: SISTEMA_ZYMA_CLINICA, value: registro.clinic.id }],
    name: registro.clinic.name,
    active: true,
  });

  /* ── Patient ── */
  const identificadores: FhirIdentifier[] = [
    { system: SISTEMA_ZYMA_PACIENTE, value: registro.patient.id },
  ];
  if (registro.patient.cpf) {
    identificadores.push({ system: SISTEMA_CPF, value: registro.patient.cpf });
  }
  recursos.push({
    resourceType: "Patient",
    id: registro.patient.id,
    identifier: identificadores,
    active: true,
    // `text` e não `family`/`given`: a Zyma guarda o nome em campo único, e
    // fatiar por espaço inventaria sobrenome onde não há informação.
    name: [{ text: registro.patient.name }],
    gender: generoFhir(registro.patient.sex),
    ...(registro.patient.birthDate
      ? { birthDate: registro.patient.birthDate.slice(0, 10) }
      : {}),
    ...(registro.patient.phone
      ? { telecom: [{ system: "phone", value: registro.patient.phone }] }
      : {}),
    managingOrganization: { reference: refOrganizacao },
  });

  /* ── Practitioner ── */
  for (const prof of registro.practitioners) {
    recursos.push({
      resourceType: "Practitioner",
      id: prof.id,
      identifier: prof.crm
        ? [
            {
              system: SISTEMA_CRM,
              value: prof.crm,
              type: conceito("Registro no conselho profissional"),
            },
          ]
        : [],
      active: true,
      ...(prof.name ? { name: [{ text: prof.name }] } : {}),
    });
  }

  /* ── Encounter ── */
  for (const consulta of registro.encounters) {
    recursos.push({
      resourceType: "Encounter",
      id: consulta.id,
      status: statusEncontro(consulta.status),
      class: { system: "http://terminology.hl7.org/CodeSystem/v3-ActCode", code: "AMB" },
      type: [conceito(consulta.type)],
      subject: { reference: refPaciente, display: registro.patient.name },
      participant: [{ individual: { reference: `Practitioner/${consulta.practitionerId}` } }],
      period: {
        start: consulta.startsAt,
        end: new Date(
          new Date(consulta.startsAt).getTime() + consulta.durationMin * 60_000,
        ).toISOString(),
      },
      serviceProvider: { reference: refOrganizacao },
    });
  }

  /* ── Composition (a nota assinada) ── */
  for (const nota of registro.notes) {
    recursos.push({
      resourceType: "Composition",
      id: nota.id,
      // `final` porque só nota APROVADA entra no export (decisão do Épico 23:
      // rascunho não é registro médico-legal). Nunca `preliminary` aqui.
      status: "final",
      type: conceito("Nota de evolução clínica"),
      subject: { reference: refPaciente, display: registro.patient.name },
      date: nota.signedAt,
      author: nota.practitionerId
        ? [{ reference: `Practitioner/${nota.practitionerId}`, display: nota.practitionerName ?? undefined }]
        : [],
      title: "Nota de prontuário",
      custodian: { reference: refOrganizacao },
      /*
       * As seções do conteúdo aprovado, e DEPOIS uma seção por adendo
       * (Épico 30).
       *
       * O adendo entra como seção da MESMA Composition, e não como recurso
       * separado, porque é isso que ele é: retificação daquela nota, que só
       * faz sentido lida junto dela. Cada uma leva a data e o autor — sem
       * isso, um leitor externo não distingue o texto original da correção
       * feita três semanas depois, que é exatamente a distinção que o CFM
       * exige preservar.
       */
      section: [
        ...secoesDaNota(nota.content),
        ...nota.addenda.map((a) => ({
          title: `Adendo de ${a.createdAt.slice(0, 10)}${a.practitionerName ? ` — ${a.practitionerName}` : ""}`,
          // `narrativa` é o mesmo helper das outras seções: escapa o XHTML.
          // Texto clínico digitado por pessoa contém "<" e "&".
          text: narrativa(a.text),
        })),
      ],
      /*
       * Integridade: o sha-256 do conteúdo aprovado viaja junto. Não há campo
       * padrão para hash em Composition, então vai como extensão declarada —
       * é o único caso em que o prompt autoriza extensão, porque a informação
       * existe e não tem lugar no perfil base.
       */
      ...(nota.contentHash
        ? {
            extension: [
              {
                url: "urn:zyma:extensao:hash-do-conteudo",
                valueString: `sha-256:${nota.contentHash}`,
              },
            ],
          }
        : {}),
    });
  }

  /* ── DocumentReference (atestado, receita, laudo) ── */
  for (const doc of registro.documents) {
    recursos.push({
      resourceType: "DocumentReference",
      id: doc.id,
      status: "current",
      type: conceito(doc.kind),
      subject: { reference: refPaciente, display: registro.patient.name },
      date: doc.createdAt,
      description: doc.title,
      custodian: { reference: refOrganizacao },
      content: [
        {
          attachment: {
            contentType: "application/pdf",
            title: doc.title,
            // Caminho DENTRO do pacote exportado. Sem URL absoluta: o zip é
            // autocontido e um link para o bucket expiraria em 15 minutos.
            ...(doc.file ? { url: doc.file } : {}),
            ...(doc.signedAt ? { creation: doc.signedAt } : {}),
          },
        },
      ],
    });
  }

  /* ── DocumentReference dos REGISTROS IMPORTADOS (Sprint 2, feature 2.4) ──
   *
   * Papel escaneado (D40/D42): o ARQUIVO é o registro; a extração da IA é índice
   * auxiliar. Vira DocumentReference — NUNCA Composition. Composition é a nota
   * APROVADA e ASSINADA (`author` = o médico que a produziu); um registro
   * importado nunca passou por aprovação — é o que a badge de D41 grita nas
   * outras superfícies —, então mapeá-lo como Composition afirmaria uma autoria
   * que não existe. O `type` carrega a origem, à falta de `author`.
   *
   * O anexo aponta para o(s) arquivo(s) original(is) DENTRO do pacote (um por
   * página quando é um conjunto de fotos), sem URL absoluta — o zip é
   * autocontido, como nos documentos emitidos.
   *
   * A extração NÃO entra no FHIR de propósito: texto de IA não revisado não se
   * veste de seção clínica (o padrão `secoesDaNota` é para nota aprovada). O
   * mapeamento canônico do importado é a referência ao arquivo — a extração vive
   * no `registro.json` e no PDF, marcada como auxiliar.
   */
  for (const imp of registro.importedRecords) {
    recursos.push({
      resourceType: "DocumentReference",
      id: imp.id,
      status: "current",
      type: conceito("Registro clínico importado (não aprovado na Zyma)"),
      subject: { reference: refPaciente, display: registro.patient.name },
      ...(imp.sourceDate ? { date: imp.sourceDate } : {}),
      description: imp.title,
      custodian: { reference: refOrganizacao },
      content: imp.files.map((f) => ({
        attachment: {
          contentType: f.contentType,
          title: imp.title,
          url: f.path,
        },
      })),
    });
  }

  /* ── Consent ── */
  for (const consentimento of registro.consents) {
    recursos.push({
      resourceType: "Consent",
      id: consentimento.id,
      status: "active",
      scope: conceito("Tratamento de dados pessoais de saúde"),
      category: [conceito(`Termo versão ${consentimento.termVersion}`)],
      patient: { reference: refPaciente },
      dateTime: consentimento.givenAt,
      organization: [{ reference: refOrganizacao }],
    });
  }

  return {
    resourceType: "Bundle",
    id: `zyma-export-${registro.patient.id}`,
    type: "collection",
    timestamp: registro.exportedAt,
    entry: recursos.map((resource) => ({
      fullUrl: `${resource.resourceType}/${resource.id}`,
      resource,
    })),
  };
}

/**
 * Converte o conteúdo estruturado da nota em seções do Composition.
 *
 * O conteúdo é `Json` no banco e o formato pode variar entre notas antigas e
 * novas — por isso a varredura é genérica, igual à do PDF. Cada chave de topo
 * vira uma `section` com `text` narrativo, que é como o FHIR representa
 * conteúdo humano sem terminologia.
 */
function secoesDaNota(conteudo: unknown): unknown[] {
  if (!conteudo || typeof conteudo !== "object" || Array.isArray(conteudo)) {
    return conteudo
      ? [{ title: "Conteúdo", text: narrativa(String(conteudo)) }]
      : [];
  }
  return Object.entries(conteudo as Record<string, unknown>)
    .filter(([, valor]) => valor !== null && valor !== undefined && valor !== "")
    .map(([chave, valor]) => ({
      title: humanizar(chave),
      text: narrativa(typeof valor === "string" ? valor : JSON.stringify(valor)),
    }));
}

/** `Narrative` do FHIR: XHTML com status `generated`. */
function narrativa(texto: string): { status: string; div: string } {
  return {
    status: "generated",
    div: `<div xmlns="http://www.w3.org/1999/xhtml">${escapar(texto)}</div>`,
  };
}

/**
 * Escapa para XHTML. O conteúdo é texto clínico digitado por pessoa: um "<"
 * numa medida ("PA < 120") quebraria o XML do Narrative — e um consumidor
 * FHIR rejeita o recurso inteiro, não só o campo.
 */
function escapar(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function humanizar(chave: string): string {
  const espacado = chave.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ");
  return espacado.charAt(0).toUpperCase() + espacado.slice(1);
}
