import { z } from "zod";

/**
 * Contratos da conversa de lembrete por WhatsApp.
 *
 * Guardrail do canal: **nada clínico trafega aqui**. O lembrete carrega nome da
 * clínica, data e hora; a extração de intenção recebe apenas o texto que o
 * paciente escreveu. Nenhum schema deste arquivo tem campo de prontuário, nome
 * de paciente ou identificador — e existe teste garantindo isso.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Data de parede no fuso da clínica, ex.: "2026-07-23". */
export const LocalDateSchema = z.string().regex(DATE_RE, "Data deve ser AAAA-MM-DD.");
/** Hora de parede 24h no fuso da clínica, ex.: "09:00". */
export const LocalTimeSchema = z.string().regex(TIME_RE, "Hora deve ser HH:MM.");

/** O que o paciente quer, lido da resposta livre. */
export const PatientIntentSchema = z.enum([
  /** Mantém a consulta como está. */
  "CONFIRMAR",
  /** Desmarca sem propor outro horário. */
  "CANCELAR",
  /** Quer outro horário (com ou sem dizer qual). */
  "REMARCAR",
  /** Não é nenhum dos anteriores — pergunta, desabafo, engano. */
  "OUTRO",
]);
export type PatientIntent = z.infer<typeof PatientIntentSchema>;

/** Período do dia, quando o paciente não dá hora exata ("de manhã"). */
export const DayPeriodSchema = z.enum(["MANHA", "TARDE", "NOITE"]);
export type DayPeriod = z.infer<typeof DayPeriodSchema>;

/**
 * Entrada da extração de intenção.
 *
 * `message` é **só** o texto do paciente. As demais chaves são contexto de
 * calendário — sem elas o modelo não tem como resolver "quinta" ou "amanhã",
 * e chutar data é justamente o que não pode acontecer.
 */
export const IntentExtractionRequestSchema = z.object({
  /** Texto cru da mensagem recebida. Nunca acompanhado de dado do paciente. */
  message: z.string().min(1),
  /** Hoje, no fuso da clínica — âncora para "amanhã", "quinta", "semana que vem". */
  today: LocalDateSchema,
  /** Hora local atual — âncora para "hoje à tarde". */
  now: LocalTimeSchema,
  /** Data da consulta marcada, para o modelo entender "manter" e "adiantar". */
  appointmentDate: LocalDateSchema,
  /** Hora da consulta marcada. */
  appointmentTime: LocalTimeSchema,
});
export type IntentExtractionRequest = z.infer<typeof IntentExtractionRequestSchema>;

/**
 * Saída da extração.
 *
 * **Todos os campos são obrigatórios, com `nullable` no lugar de `optional`.**
 * Não é estilo: o strict mode da DeepSeek exige que toda propriedade do objeto
 * esteja em `required`; um campo opcional faz a chamada ser recusada. Ausência
 * de informação é representada por `null`, nunca por chave faltando.
 *
 * O modelo **propõe**, não decide: nada aqui autoriza gravar no Appointment.
 * A confirmação final é determinística (`isAffirmative` em @repo/core).
 */
export const IntentExtractionResultSchema = z.object({
  intent: PatientIntentSchema,
  /** Data pretendida, se o paciente deu uma; `null` quando não deu. */
  date: LocalDateSchema.nullable(),
  /** Hora pretendida, se deu uma exata. */
  time: LocalTimeSchema.nullable(),
  /** Período, quando disse "de manhã" em vez de uma hora. */
  period: DayPeriodSchema.nullable(),
  /**
   * O pedido está claro o bastante para agir?
   *
   * "semana que vem" é REMARCAR **ambíguo**: há intenção, não há horário. O
   * fluxo pergunta de volta em vez de supor — supor é o erro que marcaria o
   * paciente no dia errado. Booleano em vez de "confiança 0..1" de propósito:
   * modelo não calibra probabilidade, mas sabe dizer se falta informação.
   */
  ambiguous: z.boolean(),
});
export type IntentExtractionResult = z.infer<typeof IntentExtractionResultSchema>;
