"use server";

import { PeriodoSchema } from "@repo/contracts";
import { requireAdminContext } from "@/lib/admin-context";
import { currentPeriodSaoPaulo } from "@/lib/period";
import { capturarFalha } from "@/lib/observability";
import { ADMIN_COUPON_LIST_LIMIT, ADMIN_RATE_LIMIT_MSG, rateLimit } from "@/lib/rate-limit";
import {
  readKpisDeAssinaturas,
  readConsumoDeAssinaturasPorTenant,
  type ConsumoDeAssinaturasDoTenant,
  type KpisDeAssinaturas,
} from "@/lib/business-data-access";
import type { AdminActionResult } from "./clients";

export type {
  ConsumoDeAssinaturasDoTenant,
  KpisDeAssinaturas,
} from "@/lib/business-data-access";

/**
 * O consumo de assinaturas ICP-Brasil no painel (SPEC-ICP-CERTILLION, 5.2).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ DUAS ACTIONS DE LEITURA, E A SEPARAÇÃO É O CONTRATO DO AC-5.2.3
 *
 * "A falha de um widget não derruba os demais" vira estrutura aqui: os KPIs e o
 * detalhe por tenant são leituras independentes, cada uma com o próprio
 * `try/catch` e a própria linha de auditoria (`alvo` distinto). A página chama
 * as duas e renderiza o erro DE CADA UMA no widget dela — não existe caminho em
 * que uma exceção de um lado apague o outro.
 *
 * ⚠️ Este arquivo NÃO tem escrita, e a ausência é o desenho: o painel SOMA o
 * consumo; quem grava `SignatureAttempt` é a orquestração do `apps/web`, no
 * instante do ato cobrado. O override de teto por tenant já tem dono
 * (`entitlements.ts`, D46) e não se duplica aqui.
 *
 * ⚠️ `requireAdminContext()` fica FORA de todo `try/catch` (regra do irmão
 * `ai.ts`): ele sinaliza sessão ausente com `redirect()`, e engoli-lo num catch
 * transformaria "sem sessão" em "erro interno".
 */

const chave = (alvo: string, adminUserId: string) => `assinaturas:${alvo}:${adminUserId}`;

/** Período inválido cai no mês corrente — link velho reordena a tela, nunca a derruba. */
function normalizar(periodoCru: unknown): string {
  const parsed = PeriodoSchema.safeParse(periodoCru);
  return parsed.success ? parsed.data : currentPeriodSaoPaulo();
}

/** Os KPIs do período: atos cobrados e transferência (AC-5.2.1/AC-5.2.4). */
export async function getKpisDeAssinaturas(
  periodoCru: unknown,
): Promise<AdminActionResult<KpisDeAssinaturas>> {
  const ctx = await requireAdminContext();
  if (!(await rateLimit(chave("kpis", ctx.adminUserId), ADMIN_COUPON_LIST_LIMIT))) {
    return { ok: false, code: "rate_limit", error: ADMIN_RATE_LIMIT_MSG };
  }
  const periodo = normalizar(periodoCru);

  try {
    const kpis = await readKpisDeAssinaturas({ adminUserId: ctx.adminUserId, periodo });
    return { ok: true, data: kpis };
  } catch (error) {
    await capturarFalha("[admin] getKpisDeAssinaturas falhou", error, { periodo });
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível carregar o consumo de assinaturas agora. Tente de novo.",
    };
  }
}

/** O detalhe por tenant, com o teto vigente de cada um (AC-5.2.4/AC-5.2.7). */
export async function getConsumoDeAssinaturasPorTenant(
  periodoCru: unknown,
): Promise<AdminActionResult<ConsumoDeAssinaturasDoTenant[]>> {
  const ctx = await requireAdminContext();
  if (!(await rateLimit(chave("por-tenant", ctx.adminUserId), ADMIN_COUPON_LIST_LIMIT))) {
    return { ok: false, code: "rate_limit", error: ADMIN_RATE_LIMIT_MSG };
  }
  const periodo = normalizar(periodoCru);

  try {
    const linhas = await readConsumoDeAssinaturasPorTenant({
      adminUserId: ctx.adminUserId,
      periodo,
    });
    return { ok: true, data: linhas };
  } catch (error) {
    await capturarFalha("[admin] getConsumoDeAssinaturasPorTenant falhou", error, { periodo });
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível carregar o consumo por cliente agora. Tente de novo.",
    };
  }
}
