import { z } from "zod";
import { DocumentKindSchema, EncounterTypeSchema, type DocumentKind, type EncounterType } from "./enums";
import { IdSchema } from "./common";

/**
 * ENCONTROS (Épico 29) — o que cada tipo pede e o que cada tipo gera.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A DECISÃO QUE ENCOLHEU ESTE ÉPICO: os campos por tipo não são campos novos.
 *
 * O prompt sugeria um JSON validado na fronteira para não criar dezenas de
 * colunas. Avaliei e não foi preciso nenhum dos dois, porque
 * `StructuredProntuarioSchema` já tem exatamente os campos pedidos:
 *
 *   Exame        → "resultados"   ("Exames complementares solicitados ou
 *                                   trazidos e seus resultados")
 *   Procedimento → "conduta"      ("Conduta / plano terapêutico")
 *   Personalizado→ "observacoes"  (texto livre)
 *
 * Escrever nos campos CANÔNICOS em vez de num blob paralelo dá de graça tudo
 * o que já foi construído em cima deles: o prontuário renderizado pelo
 * template da clínica, a exportação clínica, o Bundle FHIR do Épico 27 e o
 * PDF. Um `details` JSON ao lado seria um segundo lugar onde mora informação
 * clínica — e informação clínica em dois lugares diverge.
 *
 * Por isso o banco ganha UMA coluna (`type`) e nenhuma outra.
 * ─────────────────────────────────────────────────────────────────────────
 */

/** Chaves canônicas do prontuário que os formulários por tipo preenchem. */
export const EncounterFieldKeySchema = z.enum([
  "queixaPrincipal",
  "resultados",
  "conduta",
  "observacoes",
]);
export type EncounterFieldKey = z.infer<typeof EncounterFieldKeySchema>;

export interface EncounterFieldSpec {
  /** Campo canônico do StructuredProntuario que este campo alimenta. */
  key: EncounterFieldKey;
  label: string;
  placeholder: string;
  /** Sem isto não há registro nenhum — o encontro ficaria vazio. */
  required: boolean;
}

export interface EncounterTypeSpec {
  label: string;
  /** Uma linha no seletor de tipo: o que ESTE tipo serve para registrar. */
  description: string;
  /**
   * Usa gravação + IA. Só quem usa debita franquia (Épico 21) e só quem usa
   * precisa do consentimento de gravação — registrar consentimento de
   * gravação num procedimento que ninguém gravou é criar prova falsa.
   */
  usesAi: boolean;
  /** Campos do formulário de criação (vazio quando o fluxo é o do scribe). */
  fields: EncounterFieldSpec[];
  /**
   * Documentos que este tipo permite emitir. Vazio = nenhum: o registro vive
   * no prontuário, que a reunião de 23/07 definiu como o registro central.
   */
  documents: DocumentKind[];
}

const ALL_DOCUMENTS: DocumentKind[] = ["RECEITA", "ATESTADO", "PEDIDO_EXAME"];

export const ENCOUNTER_TYPE_SPEC: Record<EncounterType, EncounterTypeSpec> = {
  CONSULTA: {
    // "gravada" desambigua do "manual": é o único tipo que grava a conversa (B19).
    label: "Consulta gravada",
    description:
      "Grava a conversa e a IA rascunha o prontuário para você revisar.",
    usesAi: true,
    // Nenhum campo aqui: quem preenche é a transcrição, e depois o médico
    // edita na revisão. É o fluxo do scribe, intocado.
    fields: [],
    documents: ALL_DOCUMENTS,
  },
  PROCEDIMENTO: {
    label: "Procedimento",
    description: "Registra o que foi feito e os próximos passos. Sem gravação.",
    usesAi: false,
    fields: [
      {
        key: "queixaPrincipal",
        label: "Procedimento realizado",
        placeholder: "Ex.: drenagem de abscesso em antebraço direito",
        required: true,
      },
      {
        key: "conduta",
        label: "Próximos passos",
        placeholder:
          "Ex.: retorno em 7 dias para retirada de pontos; manter curativo seco",
        required: false,
      },
    ],
    documents: ["ATESTADO"],
  },
  EXAME: {
    label: "Exame",
    description: "Registra os resultados no prontuário. Sem gravação.",
    usesAi: false,
    fields: [
      {
        key: "queixaPrincipal",
        label: "Exame",
        placeholder: "Ex.: hemograma completo",
        required: true,
      },
      {
        key: "resultados",
        label: "Resultados",
        placeholder: "Ex.: Hb 13,2 · Ht 40% · leucócitos 7.300 sem desvio",
        required: true,
      },
    ],
    /*
     * Nenhum documento, por decisão de produto de 23/07: laudo é documento
     * médico-legal e o texto não passou pelo jurídico. Reaproveitar
     * PEDIDO_EXAME seria pior — o PDF diria "pedido" para um exame já feito.
     * O registro fica no prontuário.
     */
    documents: [],
  },
  PERSONALIZADO: {
    // "Anotação livre" diz o que é; "Personalizado" era vago (B19).
    label: "Anotação livre",
    description:
      "Anotação livre. Você escolhe qual documento emitir, se algum.",
    usesAi: false,
    fields: [
      {
        key: "queixaPrincipal",
        label: "Título do registro",
        placeholder: "Ex.: orientação por telefone",
        required: true,
      },
      {
        key: "observacoes",
        label: "Registro",
        placeholder: "O que precisa ficar registrado neste encontro.",
        required: true,
      },
    ],
    documents: ALL_DOCUMENTS,
  },
};

/** Ordem de exibição no seletor: o fluxo mais usado primeiro. */
export const ENCOUNTER_TYPE_ORDER: EncounterType[] = [
  "CONSULTA",
  "PROCEDIMENTO",
  "EXAME",
  "PERSONALIZADO",
];

export const ENCOUNTER_TYPE_LABEL: Record<EncounterType, string> = {
  CONSULTA: ENCOUNTER_TYPE_SPEC.CONSULTA.label,
  PROCEDIMENTO: ENCOUNTER_TYPE_SPEC.PROCEDIMENTO.label,
  EXAME: ENCOUNTER_TYPE_SPEC.EXAME.label,
  PERSONALIZADO: ENCOUNTER_TYPE_SPEC.PERSONALIZADO.label,
};

/* ── Schemas de entrada ───────────────────────────────────────────────── */

const encounterText = z
  .string()
  .trim()
  .max(5_000, "Texto longo demais para um campo do prontuário.");

/** Campos canônicos que um formulário de encontro pode enviar (todos opcionais). */
export const EncounterFieldsSchema = z.object({
  queixaPrincipal: encounterText.optional(),
  resultados: encounterText.optional(),
  conduta: encounterText.optional(),
  observacoes: encounterText.optional(),
});
export type EncounterFields = z.infer<typeof EncounterFieldsSchema>;

/**
 * Criação de um encontro MANUAL (procedimento, exame, personalizado).
 *
 * Separado de `StartSessionSchema` de propósito: aquele é o começo do fluxo
 * de gravação, que passa por consentimento e captura. Este cria a sessão já
 * com o conteúdo, porque não há nada para gravar nem para a IA rascunhar.
 *
 * `type` não aceita CONSULTA: consulta tem gate de consentimento próprio, e
 * deixar os dois caminhos criarem consulta seria abrir uma porta que pula o
 * consentimento.
 */
export const CreateManualEncounterSchema = z.object({
  patientId: IdSchema,
  appointmentId: IdSchema.optional(),
  type: EncounterTypeSchema.exclude(["CONSULTA"]),
  /*
   * Campos canônicos preenchidos pelo formulário do tipo.
   *
   * Objeto parcial explícito, e não `z.record(enum, string)`: no Zod 4 o
   * record com chave de enum exige TODAS as chaves, e aqui cada tipo manda só
   * as suas. O que impede chave alheia de entrar no prontuário não é este
   * schema e sim `pickEncounterFields` — o schema só garante formato.
   */
  fields: EncounterFieldsSchema.default({}),
});
export type CreateManualEncounterInput = z.infer<typeof CreateManualEncounterSchema>;

/** Emissão de documento a partir de um encontro (valida o tipo x o kind). */
export const EncounterDocumentSchema = z.object({
  sessionId: IdSchema,
  kind: DocumentKindSchema,
});
