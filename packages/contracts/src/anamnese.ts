import { z } from "zod";
import { IdSchema } from "./common";
import { CanonicalFieldKeySchema, type CanonicalFieldKey } from "./scribe";

/**
 * ANAMNESE DIRIGIDA (Épico 30) — perguntas padronizadas para triagem rápida.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A DECISÃO ESTRUTURAL: a anamnese não é um registro paralelo.
 *
 * Cada pergunta declara em QUE campo canônico do prontuário a resposta
 * aterrissa (`target`). Preencher a anamnese compõe texto e escreve nos
 * campos que o médico já revisa e aprova — o mesmo caminho que o Épico 29
 * abriu para procedimento e exame.
 *
 * A alternativa seria guardar as respostas numa tabela própria e mostrá-las
 * ao lado do prontuário. Isso criaria um segundo lugar onde mora informação
 * clínica: a exportação do Épico 23, o Bundle FHIR do 27 e o PDF teriam que
 * aprender a ler os dois, e no dia em que um deles esquecesse, o registro
 * exportado sairia incompleto — que é exatamente o defeito que o DoD deste
 * épico manda evitar para o adendo.
 *
 * Consequência: a anamnese é uma FERRAMENTA DE ENTRADA, não um documento.
 * Depois de aplicada, o que existe é prontuário.
 * ─────────────────────────────────────────────────────────────────────────
 */

export const AnamneseAnswerTypeSchema = z.enum([
  "TEXTO",
  "SIM_NAO",
  "ESCOLHA",
  "NUMERO",
]);
export type AnamneseAnswerType = z.infer<typeof AnamneseAnswerTypeSchema>;

export const ANAMNESE_ANSWER_TYPE_LABEL: Record<AnamneseAnswerType, string> = {
  TEXTO: "Texto livre",
  SIM_NAO: "Sim ou não",
  ESCOLHA: "Escolha entre opções",
  NUMERO: "Número",
};

export const AnamneseQuestionSchema = z
  .object({
    /**
     * Id estável da pergunta dentro do modelo. É o que liga resposta a
     * pergunta quando o modelo é editado depois — sem ele, renomear uma
     * pergunta órfanaria as respostas já dadas.
     */
    id: z.string().trim().min(1).max(40),
    label: z.string().trim().min(1, "Escreva a pergunta.").max(160),
    type: AnamneseAnswerTypeSchema,
    /** Só para ESCOLHA. */
    options: z.array(z.string().trim().min(1).max(60)).max(12).optional(),
    /** Campo do prontuário que a resposta alimenta. */
    target: CanonicalFieldKeySchema,
    /** Unidade exibida ao lado do campo (NUMERO): "kg", "mmHg", "anos". */
    unit: z.string().trim().max(12).optional(),
  })
  .refine((q) => q.type !== "ESCOLHA" || (q.options?.length ?? 0) >= 2, {
    path: ["options"],
    message: "Uma pergunta de escolha precisa de pelo menos duas opções.",
  });
export type AnamneseQuestion = z.infer<typeof AnamneseQuestionSchema>;

export const AnamneseTemplateSchema = z.object({
  id: IdSchema,
  name: z.string().trim().min(1).max(80),
  questions: z.array(AnamneseQuestionSchema).min(1).max(40),
  /** Criado pelo sistema no primeiro acesso: não pode ser apagado. */
  system: z.boolean(),
});
export type AnamneseTemplate = z.infer<typeof AnamneseTemplateSchema>;

export const SaveAnamneseTemplateSchema = z.object({
  /** Ausente = criar. */
  id: IdSchema.optional(),
  name: z.string().trim().min(1, "Dê um nome ao modelo.").max(80),
  questions: z
    .array(AnamneseQuestionSchema)
    .min(1, "Um modelo precisa de ao menos uma pergunta.")
    .max(40, "Máximo de 40 perguntas por modelo."),
});
export type SaveAnamneseTemplateInput = z.infer<typeof SaveAnamneseTemplateSchema>;

export const DeleteAnamneseTemplateSchema = z.object({ id: IdSchema });

/** Respostas de uma aplicação: id da pergunta → resposta já em texto. */
export const AnamneseAnswersSchema = z.record(
  z.string().min(1).max(40),
  z.string().trim().max(2_000),
);
export type AnamneseAnswers = z.infer<typeof AnamneseAnswersSchema>;

/** Aplicação de um modelo ao rascunho de um encontro. */
export const ApplyAnamneseSchema = z.object({
  sessionId: IdSchema,
  templateId: IdSchema,
  answers: AnamneseAnswersSchema,
});
export type ApplyAnamneseInput = z.infer<typeof ApplyAnamneseSchema>;

/**
 * Modelo PADRÃO semeado por clínica (`system: true`).
 *
 * É triagem de consultório geral, de propósito curta: um formulário de trinta
 * perguntas não é preenchido durante o atendimento, e formulário que ninguém
 * preenche é pior que nenhum. A clínica cria os próprios modelos por cima.
 */
export const DEFAULT_ANAMNESE_TEMPLATE: {
  name: string;
  questions: AnamneseQuestion[];
} = {
  name: "Triagem geral",
  questions: [
    {
      id: "queixa",
      label: "O que trouxe o paciente hoje?",
      type: "TEXTO",
      target: "queixaPrincipal",
    },
    {
      id: "inicio",
      label: "Há quanto tempo começou?",
      type: "TEXTO",
      target: "historiaDoencaAtual",
    },
    {
      id: "evolucao-sintoma",
      label: "Piorou, melhorou ou está igual?",
      type: "ESCOLHA",
      options: ["Piorou", "Melhorou", "Está igual"],
      target: "historiaDoencaAtual",
    },
    {
      id: "doencas-previas",
      label: "Tem alguma doença já diagnosticada?",
      type: "TEXTO",
      target: "antecedentes",
    },
    {
      id: "medicacoes",
      label: "Usa alguma medicação contínua? Quais?",
      type: "TEXTO",
      target: "medicacoesEmUso",
    },
    {
      id: "alergias",
      label: "Tem alergia a algum medicamento?",
      type: "TEXTO",
      target: "alergias",
    },
    {
      id: "pa",
      label: "Pressão arterial",
      type: "TEXTO",
      unit: "mmHg",
      target: "sinaisVitais",
    },
    {
      id: "peso",
      label: "Peso",
      type: "NUMERO",
      unit: "kg",
      target: "sinaisVitais",
    },
  ],
};

/* ── Adendo (retificação após a trava) ────────────────────────────────── */

/**
 * ADENDO — a única forma de corrigir prontuário depois da trava.
 *
 * O CFM prevê retificação por adendo, não apagamento: o texto original
 * permanece e a correção é acrescentada, datada e atribuída. Por isso não há
 * schema de "editar adendo" nem de "apagar adendo" neste arquivo — a ausência
 * é a regra.
 */
export const CreateAddendumSchema = z.object({
  entryId: IdSchema,
  text: z
    .string()
    .trim()
    .min(10, "Descreva a correção com pelo menos uma frase.")
    .max(5_000, "Adendo longo demais."),
});
export type CreateAddendumInput = z.infer<typeof CreateAddendumSchema>;

/**
 * Janela de edição direta do prontuário aprovado, em minutos.
 *
 * Trinta minutos é a decisão da reunião de 23/07. Vive aqui, em UM lugar, e
 * não espalhado em `30 * 60_000`: o advogado ainda vai confirmar o prazo, e
 * quando mudar tem que mudar num arquivo só.
 */
export const PRONTUARIO_EDIT_WINDOW_MIN = 30;

/* ── Cancelamento de encontro ─────────────────────────────────────────── */

export const CancelReasonSchema = z.enum([
  "PACIENTE_DESISTIU",
  "ERRO_DE_REGISTRO",
  "DUPLICADO",
  "OUTRO",
]);
export type CancelReason = z.infer<typeof CancelReasonSchema>;

export const CANCEL_REASON_LABEL: Record<CancelReason, string> = {
  PACIENTE_DESISTIU: "O paciente desistiu ou não compareceu",
  ERRO_DE_REGISTRO: "Registro aberto por engano",
  DUPLICADO: "Encontro duplicado",
  OUTRO: "Outro motivo",
};

export const CancelEncounterSchema = z
  .object({
    sessionId: IdSchema,
    reason: CancelReasonSchema,
    /** Obrigatório quando o motivo é OUTRO: "outro" sem texto não informa nada. */
    note: z.string().trim().max(300).optional(),
  })
  .refine((d) => d.reason !== "OUTRO" || !!d.note?.trim(), {
    path: ["note"],
    message: "Descreva o motivo.",
  });
export type CancelEncounterInput = z.infer<typeof CancelEncounterSchema>;

/** Campos canônicos que aceitam lista (a composição junta por linha). */
export const LIST_CANONICAL_FIELDS: CanonicalFieldKey[] = [
  "medicacoesEmUso",
  "alergias",
  "hipotesesDiagnosticas",
  "prescricoes",
];
