/**
 * Fonte ÚNICA do texto que o paciente lê no WhatsApp.
 *
 * Mesmo padrão de `lib/legal.ts`: o texto real é ativo do Dudu, e o que está
 * aqui são PLACEHOLDERS claramente rotulados. Há um motivo a mais para não
 * inventar texto final: o corpo do template precisa ser **aprovado pela Meta**
 * antes de qualquer disparo, e a aprovação leva dias — mudar a redação depois
 * significa submeter de novo.
 *
 * GUARDRAIL DO CANAL (CLAUDE.md §8): nada clínico trafega aqui. Só nome da
 * clínica, data e hora. Nunca especialidade, motivo da consulta, nome do
 * médico ou qualquer campo do prontuário. Há teste garantindo.
 */

/** Versão da redação aprovada — sobe junto quando o texto do Dudu entrar. */
export const WHATSAPP_COPY_VERSION = "v0-placeholder";

/**
 * Nomes dos templates cadastrados na Meta.
 *
 * Vêm de env porque o nome é criado no painel da Meta, não no código — e cada
 * ambiente (teste/produção) tem o seu. Os valores abaixo são só o fallback de
 * desenvolvimento, onde o adapter é o Noop e nada sai de verdade.
 */
export const TEMPLATE_LEMBRETE_24H =
  process.env.WHATSAPP_TEMPLATE_LEMBRETE_24H || "zyma_lembrete_24h_PENDENTE";

export const TEMPLATE_LEMBRETE_2H =
  process.env.WHATSAPP_TEMPLATE_LEMBRETE_2H || "zyma_lembrete_2h_PENDENTE";

/**
 * Acompanhamento pós-consulta.
 *
 * Template próprio e obrigatório: é sempre iniciado pela clínica, portanto
 * cai fora da janela de 24h da Meta, onde texto livre é recusado.
 *
 * Cuidado redobrado com o guardrail aqui. Um follow-up convida a escrever
 * "como você está se sentindo depois da consulta?" — e mencionar o motivo do
 * atendimento, o procedimento ou a especialidade transformaria a mensagem em
 * dado clínico trafegando por um canal que não pode carregá-lo. O texto tem
 * que funcionar para qualquer paciente de qualquer especialidade.
 */
export const TEMPLATE_FOLLOWUP =
  process.env.WHATSAPP_TEMPLATE_FOLLOWUP || "zyma_followup_PENDENTE";

/** Idioma dos templates aprovados. */
export const TEMPLATE_LANGUAGE = "pt_BR";

/**
 * Parâmetros posicionais do corpo do template, na ordem em que a Meta os
 * substitui ({{1}}, {{2}}, {{3}}).
 *
 * A assinatura é a garantia estrutural do guardrail: só cabem estes três
 * valores, e nenhum deles é dado clínico.
 */
export function lembreteParams(input: {
  clinicName: string;
  date: string;
  time: string;
}): string[] {
  return [input.clinicName, input.date, input.time];
}

/**
 * Parâmetros do acompanhamento pós-consulta.
 *
 * **Só o nome da clínica.** Nem data, nem motivo, nem especialidade: a
 * assinatura é deliberadamente mais estreita que a do lembrete, porque aqui a
 * tentação de personalizar com contexto clínico é maior. Se um dia precisar de
 * mais um parâmetro, essa decisão passa por revisão.
 */
export function followUpParams(input: { clinicName: string }): string[] {
  return [input.clinicName];
}

/* ── Respostas automáticas (texto livre, dentro da janela de 24h) ─────────── */

/** PENDENTE — texto do Dudu. Horário proposto está livre; pede confirmação. */
export function propostaDeHorario(date: string, time: string): string {
  return (
    `[PENDENTE — texto a ser aprovado pelo Dudu] Consigo remarcar para ${date} às ${time}. ` +
    `Responda SIM para confirmar.`
  );
}

/** PENDENTE — texto do Dudu. Horário pedido está ocupado; pede outro. */
export function horarioIndisponivel(): string {
  return (
    "[PENDENTE — texto a ser aprovado pelo Dudu] Esse horário já está ocupado. " +
    "Pode me dizer outro dia e horário?"
  );
}

/** PENDENTE — texto do Dudu. Não deu para entender; pergunta uma vez. */
export function naoEntendi(): string {
  return (
    "[PENDENTE — texto a ser aprovado pelo Dudu] Não consegui entender. " +
    "Você quer confirmar, cancelar ou remarcar a consulta?"
  );
}

/** PENDENTE — texto do Dudu. Confirmação registrada. */
export function confirmada(date: string, time: string): string {
  return `[PENDENTE — texto a ser aprovado pelo Dudu] Consulta confirmada para ${date} às ${time}.`;
}

/** PENDENTE — texto do Dudu. Remarcação efetivada. */
export function remarcada(date: string, time: string): string {
  return `[PENDENTE — texto a ser aprovado pelo Dudu] Pronto, remarcada para ${date} às ${time}.`;
}

/** PENDENTE — texto do Dudu. Cancelamento registrado. */
export function cancelada(): string {
  return "[PENDENTE — texto a ser aprovado pelo Dudu] Sua consulta foi cancelada.";
}

/** PENDENTE — texto do Dudu. Conversa entregue a um humano da clínica. */
export function escalada(): string {
  return (
    "[PENDENTE — texto a ser aprovado pelo Dudu] Vou pedir para alguém da clínica " +
    "falar com você."
  );
}

/** PENDENTE — texto do Dudu. Paciente pediu para não receber mais mensagens. */
export function optOutConfirmado(): string {
  return (
    "[PENDENTE — texto a ser aprovado pelo Dudu] Certo, não enviaremos mais lembretes " +
    "para este número."
  );
}
