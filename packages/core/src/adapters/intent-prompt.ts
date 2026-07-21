import type { IntentExtractionRequest } from "@repo/contracts";

/**
 * Prompt da extração de intenção — irmão de `prompt.ts`, mas sem uma linha
 * clínica.
 *
 * `prompt.ts` é 100% documentação médica (`PRONTUARIO_FIELDS` é tipado contra
 * `keyof StructuredProntuario`), então nada dele é reaproveitável aqui além do
 * formato. O que se repete de propósito é a regra global que o repo já adota
 * nos prompts do scribe: **só o que foi dito, nunca inventar, ausente = vazio**.
 * Num scribe, inventar gera prontuário errado; aqui, gera consulta remarcada
 * para o dia errado.
 */
export const INTENT_SYSTEM_PROMPT = [
  "Você lê a resposta de um paciente a um lembrete de consulta e classifica a intenção dele.",
  "Responda SEMPRE chamando a ferramenta, nunca com texto.",
  "",
  "Intenções:",
  "- CONFIRMAR: mantém a consulta no horário marcado.",
  "- CANCELAR: desmarca, sem propor outro horário.",
  "- REMARCAR: quer outro horário, tendo dito qual ou não.",
  "- OUTRO: qualquer outra coisa (pergunta, engano, assunto não relacionado).",
  "",
  "Regras de data e hora:",
  "- Resolva expressões relativas ('amanhã', 'quinta', 'depois de amanhã') usando a data de hoje informada.",
  "- Devolva date como AAAA-MM-DD e time como HH:MM em 24 horas.",
  "- Se o paciente deu apenas o período ('de manhã'), preencha period e deixe time nulo.",
  "- NUNCA invente data ou hora que o paciente não disse. Campo sem informação é nulo.",
  "- Data que já passou em relação a hoje deve ser interpretada como a próxima ocorrência futura.",
  "",
  "Marque ambiguous como true quando faltar informação para agir:",
  "- 'semana que vem' sem dia é REMARCAR com ambiguous true.",
  "- 'mais tarde' ou 'outro dia' sem referência é REMARCAR com ambiguous true.",
  "- 'sim, mas às 16' é REMARCAR (não é confirmação) com time 16:00 e ambiguous false.",
  "- Mensagem que você não entendeu é OUTRO com ambiguous true.",
  "",
  "Você não decide nada: outra etapa confirma com o paciente antes de qualquer mudança.",
].join("\n");

/**
 * Conteúdo enviado ao modelo.
 *
 * Contém **apenas** o texto do paciente e o contexto de calendário. Nome,
 * identificador, telefone e qualquer campo de prontuário ficam de fora por
 * construção — o `IntentExtractionRequest` sequer tem esses campos, e há teste
 * garantindo que a string montada não cresce além disto.
 */
export function intentUserContent(request: IntentExtractionRequest): string {
  return [
    `Mensagem do paciente:\n${request.message}`,
    "",
    "Contexto:",
    `- hoje: ${request.today}`,
    `- agora: ${request.now}`,
    `- consulta marcada para: ${request.appointmentDate} às ${request.appointmentTime}`,
  ].join("\n");
}
