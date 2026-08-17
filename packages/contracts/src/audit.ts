import { z } from "zod";
import { IdSchema, TenantIdSchema } from "./common";

/**
 * Ações auditáveis (trilha LGPD) — **lista de REFERÊNCIA, não fiscalizada.**
 *
 * ────────────────────────────────────────────────────────────────────────────
 * ⚠️ O QUE ESTA LISTA NÃO FAZ, E ANTES DIZIA QUE FAZIA
 *
 * O comentário aqui afirmava existir "para evitar strings soltas e divergência
 * entre produtores". Ela não evita: nada compara o que é escrito contra o que
 * está listado. Medido em 17/08/2026 (sprint 3 da `SPEC-PRE-PENTEST`):
 *
 * - **113 chamadas diretas** de `auditLog.create` gravam `action` como string
 *   crua, sem passar por aqui (106 em `apps/web`, 7 em `packages/db`);
 * - **4** passam pelo caminho validado (`audit.record`/`recordAudit` →
 *   `RecordAuditSchema.parse`, em `packages/db/src/repositories/audit.repository.ts`);
 * - e o próprio `AuditLogSchema.action` abaixo é `z.string()`, não este enum.
 *
 * Consequência real, e é só uma: um typo (`scribe.duplicat_delivery`) entra na
 * trilha sem ninguém reclamar, e o registro fica não-consultável. Nada quebra em
 * runtime — e é justamente por isso que a promessa antiga era pior que nenhuma
 * promessa: quem lesse este arquivo acreditaria estar protegido.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * O QUE FARIA DELA UMA TRAVA, E POR QUE NÃO FOI FEITO (decisão do dono, 17/08/2026)
 *
 * Um `scripts/check-audit-actions.mjs` varrendo `auditLog.create` contra este
 * enum, ligado ao lint — no modelo do `check-clinical-access.mjs`. **Avaliado e
 * recusado**, com o precedente medido desta base como razão: o `check-fuso.mjs`
 * é exatamente esse tipo de varredura e **cobre grafia, não comportamento, com 6
 * furos declarados no próprio script**. Uma trava por texto aqui pegaria só
 * string literal e passaria batido em qualquer ação montada em variável — troca
 * manutenção real por confiança falsa.
 *
 * A trava de verdade é arquitetural: fazer as 113 escritas passarem por um
 * helper tipado, como as 4 já passam. Isso é trabalho próprio, não efeito
 * colateral de um sprint.
 *
 * **Enquanto isso, manter esta lista atualizada é CONVENÇÃO, não mecanismo.**
 * Ação nova entra aqui porque a próxima pessoa precisa saber que ela existe —
 * não porque algo vai reprovar se ela não entrar.
 */
export const AuditActionSchema = z.enum([
  "consent.given",
  "consent.revoked",
  "patient.created",
  "appointment.created",
  "consultation.started",
  "draft.created",
  "draft.transitioned",
  "draft.approved",
  "draft.failed",
  "entry.created",
  "transcript.saved",
  "draft.edited",
  "prontuario.viewed",
  "user.invited",
  "user.login",
  "session.transitioned",
  "document.issued",
  "share.created",
  "share.revoked",
  "share.accessed",
  "checkout.created",
  "billing.portal_opened",
  "subscription.updated",
  "subscription.quantity_synced",
  // Lembrete de consulta por WhatsApp (Fase 2). Toda etapa audita: o paciente
  // não está logado, então a trilha é a única prova de que a mudança na agenda
  // partiu dele e não da clínica.
  "reminder.sent",
  "reminder.replied",
  "intent.extracted",
  "reschedule.proposed",
  "reschedule.confirmed",
  "appointment.confirmed_by_patient",
  "appointment.cancelled_by_patient",
  "reminder.escalated",
  // Registro clínico importado de papel (SPEC-WEB-SITE Sprint 1). Toda leitura
  // do arquivo é auditada (LGPD) — é conteúdo clínico do paciente.
  "imported_record.uploaded",
  "imported_record.downloaded",
  // Extração por IA do prontuário importado (SPEC-WEB-SITE Sprint 2, feature 2.2).
  // `extracted`: o worker gravou a extração (estado PRONTA). `extraction_edited`:
  // o médico corrigiu os campos — editável para SEMPRE, sem autoria exigida, por
  // NÃO ser registro médico-legal assinado (D40).
  "imported_record.extracted",
  "imported_record.extraction_edited",
  // Trilha do WORKER do scribe. `blocked_by_quota`: a franquia de IA do mês
  // acabou e o job foi recusado antes de gastar ASR/LLM (Épico 21).
  // `duplicate_delivery`: o QStash reentregou um job JÁ CONCLUÍDO e o worker
  // reconheceu a duplicata em vez de derrubar a sessão para FALHOU (F2, sprint 3
  // da SPEC-PRE-PENTEST) — sem esta linha, ninguém sabe quantas reentregas estão
  // acontecendo nem desde quando.
  // `concurrent_delivery`: duas entregas do MESMO job ao mesmo tempo, e esta
  // perdeu o lease (F3/B357) — a duplicata DURANTE, não a duplicata DEPOIS. É a
  // única evidência de que o QStash está duplicando em voo, porque o perdedor
  // sai sem tocar em áudio, sessão nem rascunho: sem esta linha, nada distingue
  // "o lease funcionou" de "nunca houve concorrência".
  "scribe.blocked_by_quota",
  "scribe.duplicate_delivery",
  "scribe.concurrent_delivery",
]);
export type AuditAction = z.infer<typeof AuditActionSchema>;

export const AuditLogSchema = z.object({
  id: IdSchema,
  tenantId: TenantIdSchema,
  userId: IdSchema.nullable(),
  action: z.string(),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.date(),
});
export type AuditLog = z.infer<typeof AuditLogSchema>;

export const RecordAuditSchema = z.object({
  action: AuditActionSchema,
  userId: IdSchema.optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export type RecordAuditInput = z.infer<typeof RecordAuditSchema>;
