import "server-only";
import { prisma, Prisma } from "@repo/db";

/**
 * Gravação da trilha de auditoria do Admin (US4, Feature 3.3).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE ARQUIVO PODE TOCAR `@repo/db`
 *
 * O guard `scripts/check-admin-access.mjs` proíbe `@repo/db` fora de
 * `lib/business-data-access.ts`. Este arquivo é uma EXCEÇÃO registrada lá (com
 * motivo): ele NÃO lê dado de negócio — só grava a linha de auditoria. É a
 * contrapartida obrigatória de cada leitura, então precisa do cliente base.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * FAIL-CLOSED (US4)
 *
 * `recordAdminAudit` NÃO engole o erro. Se a gravação falhar, a exceção sobe
 * para a função de leitura que a chamou — e essa função, por chamar o audit
 * ANTES de devolver o dado, não devolve nada. A regra é literal: "sem
 * auditoria, sem dado". Um `try/catch` silencioso aqui quebraria justamente a
 * garantia que a tabela existe para dar.
 *
 * O cliente é o `prisma` BASE do `@repo/db` (o Admin roda fora do RLS por
 * natureza, D5). `AdminAuditLog` não tem RLS.
 */

/**
 * Ações auditáveis conhecidas. É um union tipado de propósito: um `action`
 * digitado errado ("client.view" em vez de "client.viewed") viraria uma linha
 * de auditoria órfã, que ninguém encontra depois filtrando por ação. Sprints
 * seguintes ACRESCENTAM aqui (ex.: "entitlement.overridden",
 * "plan.price_changed") — não passam string crua.
 */
export type AdminAuditAction =
  | "organizations.listed"
  | "client.viewed"
  | "usage.viewed"
  | "entitlements.viewed";

export interface RecordAdminAuditInput {
  /** Identidade do admin (de `requireAdminContext`) — quem fez a ação. */
  adminUserId: string;
  action: AdminAuditAction;
  /** Clínica alvo; `null`/ausente = ação sem alvo único (ex.: listar). */
  targetTenantId?: string | null;
  /** Contexto estruturado (filtros, valores antigo/novo). Sempre JSON. */
  metadata?: Prisma.InputJsonValue;
}

/**
 * Grava UMA linha imutável em `AdminAuditLog`. Propaga o erro em caso de falha
 * (fail-closed) — ver o cabeçalho.
 */
export async function recordAdminAudit(input: RecordAdminAuditInput): Promise<void> {
  await prisma.adminAuditLog.create({
    data: {
      adminUserId: input.adminUserId,
      action: input.action,
      targetTenantId: input.targetTenantId ?? null,
      // `undefined` deixa a coluna como NULL (Json?); um objeto vira JSONB.
      metadata: input.metadata,
    },
  });
}
