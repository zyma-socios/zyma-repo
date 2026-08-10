import { z } from "zod";

/**
 * Suspensão de clínica — vocabulário e contratos (Sprint 8, D61–D66).
 *
 * Suspender é a ação mais destrutiva do painel: corta o acesso de uma clínica
 * inteira ao próprio app E pausa a cobrança dela no Stripe (D61). Este arquivo
 * é o vocabulário compartilhado entre o `apps/admin` (quem age), o `apps/web`
 * (quem é gateado) e o e-mail (quem avisa).
 */

/* ── Motivo: código fechado, nunca prosa (D62) ────────────────────────── */

/**
 * Espelha o enum `SuspensionReason` do Prisma. A lista sai da §11.1 dos Termos
 * de Uso, que é a cláusula que autoriza a suspensão.
 *
 * ⚠️ POR QUE ENUM E NÃO STRING: a `AdminAuditLog` é append-only por construção.
 * Texto livre gravado ali não pode ser corrigido nem apagado — e prosa escrita
 * no calor de uma suspensão vira registro permanente. Fechar o vocabulário
 * também elimina de graça o risco de um admin digitar nome de paciente aqui.
 */
export const SuspensionReasonSchema = z.enum([
  "VIOLACAO_DOS_TERMOS",
  "USO_ILICITO_OU_FRAUDE",
  "INADIMPLENCIA",
  "ORDEM_DE_AUTORIDADE",
  "PEDIDO_DA_CLINICA",
  "CONTA_DE_TESTE",
]);
export type SuspensionReason = z.infer<typeof SuspensionReasonSchema>;

/**
 * O que o ADMIN vê no seletor. Direto, porque quem escolhe precisa saber
 * exatamente o que está registrando na trilha.
 */
export const SUSPENSION_REASON_LABEL: Record<SuspensionReason, string> = {
  VIOLACAO_DOS_TERMOS: "Violação dos Termos de Uso",
  USO_ILICITO_OU_FRAUDE: "Uso ilícito ou fraude",
  INADIMPLENCIA: "Inadimplência",
  ORDEM_DE_AUTORIDADE: "Ordem de autoridade competente",
  PEDIDO_DA_CLINICA: "Pedido da própria clínica",
  CONTA_DE_TESTE: "Conta de teste (interna)",
};

/**
 * O que a CLÍNICA lê no e-mail. Deliberadamente mais neutro que o rótulo do
 * admin, e a diferença não é estética.
 *
 * A D62 manda informar o motivo; ela NÃO manda acusar. "Uso ilícito ou fraude"
 * é a classificação interna de uma suspeita — mandá-la nesse tom para uma
 * clínica que depois se prove inocente é o parágrafo que reaparece numa ação
 * judicial. O rótulo neutro diz a mesma coisa sem afirmar culpa, e mantém a
 * porta do chamado aberta, que é como ela contesta.
 */
export const SUSPENSION_REASON_EMAIL_LABEL: Record<SuspensionReason, string> = {
  VIOLACAO_DOS_TERMOS: "descumprimento dos Termos de Uso",
  USO_ILICITO_OU_FRAUDE: "suspeita de uso irregular da plataforma",
  INADIMPLENCIA: "pendência financeira",
  ORDEM_DE_AUTORIDADE: "determinação de autoridade competente",
  PEDIDO_DA_CLINICA: "solicitação da própria clínica",
  // Nunca chega a ser usado — ver `SUSPENSION_REASON_NOTIFICA_CLINICA`.
  CONTA_DE_TESTE: "manutenção interna",
};

/**
 * Quais motivos disparam e-mail para a clínica.
 *
 * A D62 diz "sempre"; `CONTA_DE_TESTE` é a exceção, e ela mora AQUI, no dado, e
 * não num `if` dentro da action nem na cabeça de quem clica. Conta interna não
 * tem cliente do outro lado para avisar, e mandar "sua clínica foi suspensa"
 * para um e-mail de teste do próprio time é ruído que treina todo mundo a
 * ignorar o aviso de verdade.
 *
 * ⚠️ O e-mail para os DEMAIS ADMINS (D64) não passa por este mapa: ele vale para
 * os seis motivos, sem exceção. Ele existe para ninguém agir sozinho no escuro.
 */
export const SUSPENSION_REASON_NOTIFICA_CLINICA: Record<SuspensionReason, boolean> = {
  VIOLACAO_DOS_TERMOS: true,
  USO_ILICITO_OU_FRAUDE: true,
  INADIMPLENCIA: true,
  ORDEM_DE_AUTORIDADE: true,
  PEDIDO_DA_CLINICA: true,
  CONTA_DE_TESTE: false,
};

/* ── Contratos das duas ações ─────────────────────────────────────────── */

/**
 * Referência do caso que motivou a suspensão (nº de chamado, ofício, protocolo).
 *
 * É o único campo de texto livre do fluxo, e por isso tem teto curto e formato
 * restrito: serve para APONTAR para onde a prosa está, nunca para conter a
 * prosa. O que não couber aqui mora no chamado ou no documento — lugares de onde
 * se pode apagar, ao contrário da trilha.
 */
export const SUSPENSION_CASE_REF_MAX = 64;

const CaseRefSchema = z
  .string()
  .trim()
  .max(SUSPENSION_CASE_REF_MAX)
  // Sem espaço em branco no meio e sem pontuação de frase: um protocolo cabe,
  // uma narrativa não. É a trava que impede o campo de virar "motivo livre".
  .regex(
    /^[A-Za-z0-9._/#-]*$/,
    "use só letras, números e . _ / # - (é uma referência, não uma descrição)",
  );

export const SuspendTenantSchema = z.object({
  tenantId: z.string().min(1),
  reason: SuspensionReasonSchema,
  /** Opcional: nem toda suspensão nasce de um caso formal. */
  caseRef: CaseRefSchema.optional(),
});
export type SuspendTenantInput = z.infer<typeof SuspendTenantSchema>;

export const ReactivateTenantSchema = z.object({
  tenantId: z.string().min(1),
});
export type ReactivateTenantInput = z.infer<typeof ReactivateTenantSchema>;

/* ── O estado, como as duas pontas o leem ─────────────────────────────── */

/**
 * A suspensão ABERTA de uma clínica, ou `null`. É o que o gate do `apps/web`
 * consulta e o que o painel exibe.
 */
export interface TenantSuspensionView {
  id: string;
  tenantId: string;
  reason: SuspensionReason;
  suspendedAtISO: string;
  /** `null` quando não havia assinatura para pausar (onboarding/INCOMPLETE). */
  stripeSubId: string | null;
}
