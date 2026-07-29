import { z } from "zod";

/**
 * Papéis RBAC dentro de uma clínica (organização).
 * Espelha o enum `Role` do Prisma e os papéis do Better Auth (organization plugin).
 */
export const RoleSchema = z.enum(["MEDICO", "SECRETARIA", "ADMIN"]);
export type Role = z.infer<typeof RoleSchema>;

/** Estados de uma consulta agendada. Rótulos de UI em APPOINTMENT_STATUS_LABEL. */
export const AppointmentStatusSchema = z.enum([
  "AGENDADO",
  "CONFIRMADO",
  "CONCLUIDO",
  "CANCELADO",
  "FALTOU",
]);
export type AppointmentStatus = z.infer<typeof AppointmentStatusSchema>;

/** Rótulos PT-BR dos status (o handoff usa o feminino: "consulta …"). */
export const APPOINTMENT_STATUS_LABEL: Record<AppointmentStatus, string> = {
  AGENDADO: "Agendada",
  CONFIRMADO: "Confirmada",
  CONCLUIDO: "Realizada",
  CANCELADO: "Cancelada",
  FALTOU: "Faltou",
};

/** Tipo da consulta — texto/ícone no bloco; NUNCA cor (cor = status). */
export const ApptTypeSchema = z.enum(["PRIMEIRA", "RETORNO", "ROTINA"]);
export type ApptType = z.infer<typeof ApptTypeSchema>;

export const APPT_TYPE_LABEL: Record<ApptType, string> = {
  PRIMEIRA: "Primeira consulta",
  RETORNO: "Retorno",
  ROTINA: "Rotina",
};

/**
 * Máquina de estados do rascunho de prontuário (ProntuarioDraft).
 *
 *   GRAVANDO → TRANSCREVENDO → ESTRUTURANDO → AGUARDANDO_REVISAO → APROVADO
 *
 * Só APROVADO (ação humana do médico) gera o ProntuarioEntry imutável.
 */
export const DraftStateSchema = z.enum([
  "GRAVANDO",
  "TRANSCREVENDO",
  "ESTRUTURANDO",
  "AGUARDANDO_REVISAO",
  "APROVADO",
  "FALHOU",
  "DESCARTADO",
]);
export type DraftState = z.infer<typeof DraftStateSchema>;

/**
 * Transições válidas da máquina de estados. A chave é o estado de origem;
 * o valor é a lista de estados de destino permitidos. Usado em
 * `@repo/core` para validar transições antes de persistir.
 */
export const DRAFT_STATE_TRANSITIONS: Readonly<Record<DraftState, readonly DraftState[]>> = {
  GRAVANDO: ["TRANSCREVENDO", "FALHOU", "DESCARTADO"],
  TRANSCREVENDO: ["ESTRUTURANDO", "FALHOU", "DESCARTADO"],
  ESTRUTURANDO: ["AGUARDANDO_REVISAO", "FALHOU", "DESCARTADO"],
  AGUARDANDO_REVISAO: ["APROVADO", "DESCARTADO"],
  APROVADO: [], // estado terminal: gera ProntuarioEntry imutável
  // FALHOU permite retry do ponto certo: com transcript → ESTRUTURANDO;
  // sem transcript (áudio já descartado) → TRANSCREVENDO exige novo áudio.
  FALHOU: ["TRANSCREVENDO", "ESTRUTURANDO", "DESCARTADO"],
  DESCARTADO: [], // terminal
} as const;

/* ── Scribe: macro-estados da sessão de consulta ─────────────────────────── */

export const SessionStateSchema = z.enum([
  "NOVA",
  "CONSENTIDA",
  "CAPTURANDO",
  "PROCESSANDO",
  "PRONTA",
  "APROVADA",
  "FALHOU",
  "DESCARTADA",
]);
export type SessionState = z.infer<typeof SessionStateSchema>;

export const CaptureMethodSchema = z.enum(["CELULAR", "COMPUTADOR", "MANUAL", "DITADO"]);
export type CaptureMethod = z.infer<typeof CaptureMethodSchema>;

/**
 * Este aparelho é o que grava, RECONSTRUÍDO do método persistido (B5): o PC
 * grava em quem escolheu COMPUTADOR; o CELULAR grava no aparelho pareado por QR.
 * Sem isto, um F5 no desktop perdia a escolha e caía no "Aguardando o celular".
 * (A escolha ao vivo neste aparelho é somada por fora, via estado local.)
 */
export function deviceRecordsCapture(
  captureMethod: CaptureMethod | null,
  isPairedDevice: boolean,
): boolean {
  return (
    captureMethod === "COMPUTADOR" ||
    // DITADO grava neste aparelho, como o COMPUTADOR — o que muda é o prompt do
    // LLM (narração de um locutor), não quem captura (B27).
    captureMethod === "DITADO" ||
    (captureMethod === "CELULAR" && isPairedDevice)
  );
}

/**
 * Modo do LLM a partir do método de captura (B27). DITADO = narração de um único
 * locutor (o médico ditando pós-consulta) → prompt de ditado. Os demais métodos
 * gravados são diálogo (AMBIENTE, o default → `undefined`, para não inflar o
 * payload do job). MANUAL não chega aqui: não enfileira job de IA.
 */
export function scribeModeForCapture(
  captureMethod: CaptureMethod | null,
): "DITADO" | undefined {
  return captureMethod === "DITADO" ? "DITADO" : undefined;
}

/**
 * Tipo de ENCONTRO (Épico 29) — o que o médico está registrando.
 *
 * Até aqui só existia um caminho: gravar a conversa e deixar a IA rascunhar o
 * prontuário. Isso serve consulta e não serve procedimento nem exame, onde não
 * há conversa para transcrever e o que precisa ser registrado é outra coisa.
 *
 * O identificador é `EncounterType` e não `ConsultationType` de propósito: a
 * reunião de 23/07 renomeou o conceito para "Encontro", e nomear a coisa nova
 * com o nome antigo é como o vocabulário do código descola do vocabulário do
 * produto.
 *
 * ⚠️ `CONSULTA` é o valor default e o fluxo do scribe. Todo encontro que já
 * existia no banco vira `CONSULTA` na migração — era o único fluxo possível.
 */
export const EncounterTypeSchema = z.enum([
  "CONSULTA",
  "PROCEDIMENTO",
  "EXAME",
  "PERSONALIZADO",
]);
export type EncounterType = z.infer<typeof EncounterTypeSchema>;

export const DocumentKindSchema = z.enum(["RECEITA", "ATESTADO", "PEDIDO_EXAME"]);
export type DocumentKind = z.infer<typeof DocumentKindSchema>;

export const DOCUMENT_KIND_LABEL: Record<DocumentKind, string> = {
  RECEITA: "Receita",
  ATESTADO: "Atestado",
  PEDIDO_EXAME: "Pedido de exame",
};

export const ShareScopeSchema = z.enum([
  "DOCUMENTOS",
  "DOCUMENTOS_ORIENTACOES",
  "PRONTUARIO",
]);
export type ShareScope = z.infer<typeof ShareScopeSchema>;

export const SHARE_SCOPE_LABEL: Record<ShareScope, string> = {
  DOCUMENTOS: "Somente documentos",
  DOCUMENTOS_ORIENTACOES: "Documentos + orientações",
  PRONTUARIO: "Prontuário completo",
};

export const SecondFactorTypeSchema = z.enum(["CODIGO", "NASCIMENTO"]);
export type SecondFactorType = z.infer<typeof SecondFactorTypeSchema>;

/**
 * Estado da conversa de lembrete por WhatsApp (Fase 2 — lembretes).
 *
 * Ao contrário do ProntuarioDraft, a tabela de transições **não** mora aqui —
 * fica em `@repo/core` (whatsapp/thread-state.ts), porque a regra depende do
 * contador de tentativas e uma tabela declarativa divergiria do reducer.
 */
export const ThreadStateSchema = z.enum([
  /** Lembrete enviado; esperando qualquer resposta. */
  "AGUARDANDO_RESPOSTA",
  /** Propusemos um horário novo; esperando o "sim" explícito. */
  "AGUARDANDO_CONFIRMACAO",
  /** Paciente confirmou a consulta original. */
  "CONFIRMADO",
  /** Remarcação efetivada no Appointment. */
  "REMARCADO",
  /** Paciente cancelou. */
  "CANCELADO",
  /** Entregue a alguém da clínica — o bot para de responder. */
  "ESCALADO",
]);
export type ThreadState = z.infer<typeof ThreadStateSchema>;
