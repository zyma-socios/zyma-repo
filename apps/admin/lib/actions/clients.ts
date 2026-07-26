"use server";

import {
  GetClientDetailSchema,
  ListClientsSchema,
} from "@repo/contracts";
import { requireAdminContext } from "@/lib/admin-context";
import {
  readEntitlements,
  readOrganizationDetail,
  readOrganizations,
  readUsageCounter,
  type EntitlementsResult,
  type OrganizationDetail,
  type ReadOrganizationsResult,
  type UsageCounterSummary,
} from "@/lib/business-data-access";

/**
 * Server Actions de leitura de cliente do Admin (US2/US3, Features 4.1 e 4.3).
 *
 * A camada de ação é fina de propósito: `requireAdminContext()` resolve a
 * identidade (e redireciona para /login sem sessão/2FA — 401-equivalente),
 * o Zod valida a borda (400-equivalente) e a leitura vai TODA por
 * `business-data-access.ts` (D5). Este arquivo NUNCA importa `@repo/db` nem toca
 * `prisma.` — o guard `check-admin-access.mjs` falha o lint se tocar. A trilha
 * de auditoria (US4) já é gravada dentro de cada `read*` antes de devolver dado.
 *
 * ⚠️ `requireAdminContext()` fica FORA de qualquer `try/catch`: ele sinaliza a
 * ausência de sessão com `redirect()`, que é uma exceção de controle do Next —
 * engoli-la num catch transformaria "sem sessão" em "erro interno".
 */

/**
 * Resultado tipado no padrão do repo (`{ ok, data } | { ok, error }`), com um
 * `code` a mais para a UI distinguir os casos que a SPEC separa: validação de
 * forma (400), inexistente (404), valor fora da faixa plausível (422) e falha
 * interna (500). Sem o `code`, a tela não teria como mostrar "registro não
 * existe mais" em vez de um erro genérico.
 *
 * `unprocessable` (422) é usado a partir do Sprint 5 (`setEntitlementOverride`):
 * o payload tem a forma certa (passou o Zod), mas o valor é implausível — as
 * actions deste arquivo (só leitura) nunca o retornam, e a folga no union não as
 * afeta.
 *
 * `bad_gateway` (502) entra no Sprint 6 (`updatePlanPricing`): falha ao criar o
 * Price no Stripe (rede/credencial), com o banco INTOCADO. É distinto de
 * `internal` (500) de propósito — a UI precisa dizer "o Stripe falhou, nada foi
 * alterado" em vez de um erro genérico. Só as actions de plano o retornam.
 */
export type AdminActionErrorCode =
  | "validation"
  | "not_found"
  | "unprocessable"
  | "bad_gateway"
  | "internal";

export type AdminActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: AdminActionErrorCode; error: string };

/* ── Tipos de dado devolvidos (re-exportados para as telas consumirem) ────── */

export type { OrganizationListItem } from "@/lib/business-data-access";
export type ListClientsData = ReadOrganizationsResult;

/**
 * Detalhe combinado: organização + assinatura + histórico + assentos (de
 * `readOrganizationDetail`) somados ao uso do período e aos entitlements
 * resolvidos. `usage` distingue "sem registro" (`aiConsultsCount: null`) de
 * "uso zero".
 */
export type ClientDetailData = OrganizationDetail & {
  usage: UsageCounterSummary;
  entitlements: EntitlementsResult;
};

/* ── 4.1 — listClients() ──────────────────────────────────────────────────── */

/**
 * Lista clientes paginados e opcionalmente filtrados por status de assinatura.
 * Payload inválido → `{ ok:false, code:"validation" }`; falha na leitura →
 * `{ ok:false, code:"internal" }` (logada no servidor, sem stack para o client).
 */
export async function listClients(
  input: unknown,
): Promise<AdminActionResult<ListClientsData>> {
  const ctx = await requireAdminContext();

  const parsed = ListClientsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      error: parsed.error.issues[0]?.message ?? "Parâmetros de busca inválidos.",
    };
  }

  try {
    const data = await readOrganizations({
      adminUserId: ctx.adminUserId,
      page: parsed.data.page,
      pageSize: parsed.data.pageSize,
      statusFilter: parsed.data.statusFilter,
    });
    return { ok: true, data };
  } catch (error) {
    console.error("[admin] listClients falhou", error);
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível carregar os clientes agora. Tente de novo.",
    };
  }
}

/* ── 4.3 — getClientDetail() ──────────────────────────────────────────────── */

/**
 * Detalhe de um cliente: organização, assinatura, histórico de plano, uso do
 * período atual e entitlements resolvidos.
 *
 * - `tenantId` inválido → `{ code:"validation" }` (400-equivalente).
 * - clínica inexistente/anonimizada (detalhe `null`) → `{ code:"not_found" }`
 *   (404-equivalente), NUNCA erro genérico — a tela mostra "registro não existe".
 * - falha de leitura/auditoria → `{ code:"internal" }` (500-equivalente).
 *
 * `readOrganizationDetail` grava o `AdminAuditLog` (`client.viewed`) antes do
 * teste de existência, então a visita fica auditada mesmo para um id que não
 * resolve — a auditoria não gira em torno de o dado existir.
 */
export async function getClientDetail(
  rawTenantId: unknown,
): Promise<AdminActionResult<ClientDetailData>> {
  const ctx = await requireAdminContext();

  const parsed = GetClientDetailSchema.safeParse({ tenantId: rawTenantId });
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      error: parsed.error.issues[0]?.message ?? "Identificador de cliente inválido.",
    };
  }
  const { tenantId } = parsed.data;

  try {
    const detail = await readOrganizationDetail(ctx.adminUserId, tenantId);
    if (!detail) {
      return {
        ok: false,
        code: "not_found",
        error: "Este registro não existe mais.",
      };
    }

    const [usage, entitlements] = await Promise.all([
      readUsageCounter(ctx.adminUserId, tenantId, currentPeriodSaoPaulo()),
      readEntitlements(ctx.adminUserId, tenantId),
    ]);

    return { ok: true, data: { ...detail, usage, entitlements } };
  } catch (error) {
    console.error("[admin] getClientDetail falhou", error);
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível carregar este cliente agora. Tente de novo.",
    };
  }
}

/**
 * Período de faturamento corrente no formato AAAA-MM, ancorado em
 * America/Sao_Paulo — o mesmo fuso em que `UsageCounter.period` é gravado. Sem
 * fixar o fuso, na virada do mês o servidor (UTC) leria o contador do mês errado
 * na primeira/última hora do dia.
 */
function currentPeriodSaoPaulo(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const year = parts.find((p) => p.type === "year")?.value ?? "0000";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  return `${year}-${month}`;
}
