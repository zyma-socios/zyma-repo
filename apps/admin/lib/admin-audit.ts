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
  | "entitlements.viewed"
  | "entitlement.overridden"
  // Catálogo de planos (Sprint 6 / US7): leitura do catálogo e as duas escritas
  // comerciais globais (preço sincronizado com o Stripe; capacidade do plano).
  | "plans.viewed"
  | "plan.price_changed"
  | "plan.entitlement_changed"
  // Dashboard "Início" (redesign): leitura agregada de TODAS as clínicas
  // (custo de IA do mês, novos clientes, MRR, planos ativos, série mensal).
  | "dashboard.viewed"
  // Avisos de plataforma (Sprint 2). As quatro escritas ficam separadas de
  // propósito: "publicado" é o ato que alcança a base inteira de clientes, e
  // achatá-lo num "updated" genérico tiraria da trilha justamente a linha que
  // alguém vai procurar primeiro. Enquanto o painel não tiver RBAC (DIV1),
  // saber QUEM publicou é a única mitigação real de um admin comprometido
  // mandando link de phishing para todas as clínicas de uma vez.
  | "announcements.listed"
  | "announcement.created"
  | "announcement.updated"
  | "announcement.published"
  | "announcement.archived";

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
 *
 * `db` opcional é o cliente de transação (`$transaction`): passá-lo faz a linha
 * de auditoria commitar JUNTO da mutação que a acompanha (US5, Feature 5.1),
 * atômico. Sem ele, cai no `prisma` base — o caminho das leituras, onde a
 * auditoria antecede o dado e não há mutação a casar. Tanto o cliente base
 * quanto o de transação expõem `adminAuditLog.create`, então a assinatura serve
 * aos dois sem duplicar o gravador de auditoria.
 */
export async function recordAdminAudit(
  input: RecordAdminAuditInput,
  db: Prisma.TransactionClient = prisma,
): Promise<void> {
  await db.adminAuditLog.create({
    data: {
      adminUserId: input.adminUserId,
      action: input.action,
      targetTenantId: input.targetTenantId ?? null,
      // `undefined` deixa a coluna como NULL (Json?); um objeto vira JSONB.
      metadata: input.metadata,
    },
  });
}
