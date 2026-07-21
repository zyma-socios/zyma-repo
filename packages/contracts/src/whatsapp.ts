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

/* ── Credencial da clínica ───────────────────────────────────────────────── */

/**
 * Credencial de envio de UMA clínica.
 *
 * A Fase 2.1 usava uma credencial global (o número único da Zyma). Aqui ela
 * passa a ser resolvida por tenant, com fallback para a global — clínica que
 * não conectar conta própria continua funcionando.
 *
 * **O `appSecret` não está aqui de propósito.** Ele verifica a assinatura do
 * webhook e continua **global**: como Tech Provider, todas as WABAs dos
 * clientes entregam na MESMA URL, assinadas com o MESMO app secret. Só token,
 * número e WABA são por clínica.
 */
export const WhatsAppCredentialsSchema = z.object({
  /** Token de acesso da clínica. NUNCA persistido em texto plano. */
  accessToken: z.string().min(1),
  /** Id do número remetente — também é a chave de roteamento do inbound. */
  phoneNumberId: z.string().min(1),
  /** WhatsApp Business Account da clínica. */
  wabaId: z.string().min(1),
  /** Sobrescreve a versão da Graph API para esta clínica, se preciso. */
  graphVersion: z.string().optional(),
});
export type WhatsAppCredentials = z.infer<typeof WhatsAppCredentialsSchema>;

/* ── Conexão da conta da clínica ─────────────────────────────────────────── */

/**
 * O que a UI precisa para começar o fluxo de autorização.
 *
 * A forma varia por provedor — a Meta usa um widget de Facebook Login, alguns
 * BSPs usam redirect —, então o contrato carrega os dois e deixa o client
 * decidir. `stub` é o caminho de desenvolvimento, sem provedor nenhum.
 */
export const WhatsAppSignupStartSchema = z.object({
  kind: z.enum(["widget", "redirect", "stub"]),
  /** Para onde mandar o usuário (redirect e stub). */
  url: z.string().nullable(),
  /** Parâmetros do widget (appId, configId, state). Nunca segredo. */
  config: z.record(z.string(), z.string()).nullable(),
});
export type WhatsAppSignupStart = z.infer<typeof WhatsAppSignupStartSchema>;

/**
 * Resultado da autorização.
 *
 * Repare no que **não** tem: token. Enquanto a custódia do segredo não estiver
 * decidida, nada persistível carrega credencial — `credentialRef` é um
 * ponteiro opaco para onde ela vier a morar.
 */
export const WhatsAppConnectionResultSchema = z.object({
  wabaId: z.string().min(1),
  phoneNumberId: z.string().min(1),
  displayPhoneNumber: z.string().nullable(),
  provider: z.string().min(1),
  credentialRef: z.string().nullable(),
});
export type WhatsAppConnectionResult = z.infer<typeof WhatsAppConnectionResultSchema>;

/* ── Envio ───────────────────────────────────────────────────────────────── */

/**
 * Mensagem de template (HSM).
 *
 * Todo lembrete é iniciado pela clínica, portanto sempre cai **fora** da janela
 * de 24 horas da Meta — e fora dela texto livre é recusado pela API. Por isso
 * template não é uma variante opcional: é o único caminho do disparo proativo.
 *
 * `params` são os parâmetros posicionais do corpo aprovado. Guardrail: só
 * nome da clínica, data e hora entram aqui. Nunca queixa, especialidade ou
 * qualquer campo do prontuário.
 */
export const WhatsAppTemplateMessageSchema = z.object({
  kind: z.literal("template"),
  /** Destino em E.164 (com ou sem "+"; o adapter normaliza). */
  to: z.string().min(1),
  templateName: z.string().min(1),
  languageCode: z.string().min(2).default("pt_BR"),
  params: z.array(z.string()),
});
export type WhatsAppTemplateMessage = z.infer<typeof WhatsAppTemplateMessageSchema>;

/**
 * Texto livre — válido apenas **dentro** da janela de 24h contada a partir da
 * última mensagem do paciente. É o formato das respostas do fluxo (proposta de
 * horário, repergunta), que por definição vêm depois de ele escrever.
 */
export const WhatsAppTextMessageSchema = z.object({
  kind: z.literal("text"),
  to: z.string().min(1),
  body: z.string().min(1),
});
export type WhatsAppTextMessage = z.infer<typeof WhatsAppTextMessageSchema>;

export const WhatsAppOutboundSchema = z.discriminatedUnion("kind", [
  WhatsAppTemplateMessageSchema,
  WhatsAppTextMessageSchema,
]);
export type WhatsAppOutbound = z.infer<typeof WhatsAppOutboundSchema>;

/**
 * Resultado do envio.
 *
 * O `messageId` (wamid) não é enfeite: é o que permite correlacionar o
 * callback de status e o `context.id` de uma resposta citada — sem ele não há
 * como saber a qual lembrete o paciente respondeu.
 */
export const WhatsAppSendResultSchema = z.object({
  messageId: z.string().min(1),
});
export type WhatsAppSendResult = z.infer<typeof WhatsAppSendResultSchema>;

/* ── Job de lembrete ─────────────────────────────────────────────────────── */

/**
 * Payload do job de disparo (fila QStash).
 *
 * `tenantId` viaja no payload porque o worker seta o contexto de RLS a partir
 * dele antes de qualquer query — mesmo contrato do job do scribe.
 */
export const ReminderJobSchema = z.object({
  tenantId: z.string().min(1),
  appointmentId: z.string().min(1),
  /**
   * Marco que originou o disparo. Positivo = horas ANTES da consulta (24, 2);
   * negativo = horas DEPOIS (acompanhamento). Não é `.positive()` justamente
   * para o follow-up caber no mesmo eixo.
   */
  leadHours: z.number().int(),
  /**
   * LEMBRETE pede resposta; LEMBRETE_CONFIRMADO só lembra quem já confirmou;
   * FOLLOWUP é o acompanhamento pós-consulta.
   */
  template: z.enum(["LEMBRETE", "LEMBRETE_CONFIRMADO", "FOLLOWUP"]),
});
export type ReminderJob = z.infer<typeof ReminderJobSchema>;

/* ── Recebimento ─────────────────────────────────────────────────────────── */

/** Mensagem de texto recebida, já normalizada a partir do envelope da Meta. */
export const WhatsAppInboundMessageSchema = z.object({
  /** wamid — chave natural de idempotência do webhook. */
  id: z.string().min(1),
  /** Identificador do remetente na Meta: dígitos com DDI ("5511987654321"). */
  waId: z.string().min(1),
  /**
   * Número **da clínica** que recebeu a mensagem (`metadata.phone_number_id`).
   *
   * É a chave de roteamento boa: identifica o tenant diretamente, sem depender
   * do telefone do paciente. Com o número único da Zyma ele é o mesmo para
   * todas as clínicas e não ajuda — mas para quem conectou conta própria ele
   * elimina a ambiguidade do mesmo celular atendido em dois lugares.
   */
  businessPhoneNumberId: z.string().nullable(),
  text: z.string(),
  /** wamid citado, quando o paciente responde a uma mensagem específica. */
  contextId: z.string().nullable(),
  timestamp: z.coerce.date(),
});
export type WhatsAppInboundMessage = z.infer<typeof WhatsAppInboundMessageSchema>;

/** Callback de entrega. O fluxo não age sobre ele; serve para auditoria. */
export const WhatsAppStatusUpdateSchema = z.object({
  id: z.string().min(1),
  status: z.string().min(1),
  recipientId: z.string().nullable(),
});
export type WhatsAppStatusUpdate = z.infer<typeof WhatsAppStatusUpdateSchema>;

export const WhatsAppInboundSchema = z.object({
  messages: z.array(WhatsAppInboundMessageSchema),
  statuses: z.array(WhatsAppStatusUpdateSchema),
});
export type WhatsAppInbound = z.infer<typeof WhatsAppInboundSchema>;

/**
 * Envelope cru do webhook da Meta.
 *
 * Deliberadamente permissivo: a Meta acrescenta campos e tipos de evento sem
 * aviso, e o Zod descarta chave desconhecida em vez de recusar o payload. Ser
 * estrito aqui faria o webhook devolver erro para eventos legítimos — e a Meta
 * reentregaria em laço.
 */
export const MetaWebhookPayloadSchema = z.object({
  object: z.string().optional(),
  entry: z
    .array(
      z.object({
        id: z.string().optional(),
        changes: z
          .array(
            z.object({
              field: z.string().optional(),
              value: z
                .object({
                  metadata: z
                    .object({
                      display_phone_number: z.string().optional(),
                      phone_number_id: z.string().optional(),
                    })
                    .optional(),
                  messages: z
                    .array(
                      z.object({
                        id: z.string(),
                        from: z.string(),
                        timestamp: z.string().optional(),
                        type: z.string().optional(),
                        text: z.object({ body: z.string() }).optional(),
                        context: z.object({ id: z.string().optional() }).optional(),
                      }),
                    )
                    .optional(),
                  statuses: z
                    .array(
                      z.object({
                        id: z.string(),
                        status: z.string(),
                        recipient_id: z.string().optional(),
                      }),
                    )
                    .optional(),
                })
                .optional(),
            }),
          )
          .optional(),
      }),
    )
    .optional(),
});
export type MetaWebhookPayload = z.infer<typeof MetaWebhookPayloadSchema>;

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
