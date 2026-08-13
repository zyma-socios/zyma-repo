"use server";

import { requireAdminContext } from "@/lib/admin-context";
import { normalizaPeriodo } from "@/lib/period";
import {
  readDashboardMetrics,
  type DashboardMetrics,
} from "@/lib/business-data-access";
import type { AdminActionResult } from "./clients";

/**
 * Server Action de leitura do dashboard "Início" (redesign, Fase 1).
 *
 * Camada fina no padrão do app (ver `clients.ts`): `requireAdminContext()`
 * resolve a identidade (e faz `redirect("/login")` sem sessão/2FA), a leitura
 * vai TODA por `business-data-access.ts` (D5) e já grava a trilha (`dashboard
 * .viewed`) antes de devolver o dado. Este arquivo NUNCA importa `@repo/db` nem
 * toca `prisma.` — o guard `check-admin-access.mjs` falha o lint se tocar.
 *
 * ⚠️ `requireAdminContext()` fica FORA do try/catch: ele sinaliza a ausência de
 * sessão com `redirect()` (exceção de controle do Next); engoli-la num catch
 * transformaria "sem sessão" em "erro interno".
 */

// Re-export dos tipos para a tela consumir sem tocar em business-data-access.
export type {
  DashboardMetrics,
  DashboardPreviousPeriod,
  DashboardPlanUsage,
  DashboardMonthlyNewClients,
} from "@/lib/business-data-access";

/**
 * @param periodo AAAA-MM vindo da URL. Normalizado contra a lista que o seletor
 *   oferece — período fora dela cai no mês corrente. A validação mora AQUI, na
 *   borda, e não na camada de dados: é o mesmo padrão dos parâmetros de lista
 *   (`safeParse` na entrada, padrão silencioso na saída).
 */
export async function getDashboardMetrics(
  periodo?: string | string[] | null,
): Promise<AdminActionResult<DashboardMetrics>> {
  const ctx = await requireAdminContext();

  try {
    const data = await readDashboardMetrics(ctx.adminUserId, normalizaPeriodo(periodo));
    return { ok: true, data };
  } catch (error) {
    console.error("[admin] getDashboardMetrics falhou", error);
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível carregar o painel agora. Tente de novo.",
    };
  }
}
