import { PLANS, PLAN_IDS, type PlanId } from "@repo/contracts";
import { APP_URL } from "./app-url";

/**
 * Preço do site (D9.3): o PREÇO exibido na home/planos vem da rota pública
 * cacheada do `apps/web` (`/api/public/plan-pricing`), não mais de `PLANS`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * FALLBACK OBRIGATÓRIO — a home pública NUNCA pode quebrar por causa disto
 *
 * O `apps/site` é um app SEM banco (seção 0 do D9). Se a rota do web falhar
 * (web fora do ar, rede, !ok, resposta incompleta), o site cai para os valores
 * hardcoded de `PLANS` SÓ PARA EXIBIÇÃO — e loga o motivo (`console.warn`),
 * porque um fallback silencioso é o que faz um preço defasado passar batido.
 * Este fallback vale SÓ para exibição; ele nunca decide o que é cobrado (isso
 * mora no `apps/web`, fail-closed contra `PlanPricing`).
 *
 * CAPACIDADE (inclusos, teto, franquia de IA, `extraDoctorCents`) continua
 * vindo de `@repo/contracts` — só o PREÇO base muda de fonte.
 */

/** Preço base de um plano em centavos (BRL), por intervalo. */
export interface PlanPriceCents {
  monthlyCents: number;
  annualCents: number;
}

export interface SitePricing {
  /** Preço por plano — sempre completo (DB validado, ou fallback de PLANS). */
  plans: Record<PlanId, PlanPriceCents>;
  /** De onde saiu: rota do web ("db") ou `PLANS` hardcoded ("fallback"). */
  source: "db" | "fallback";
}

const ENDPOINT = `${APP_URL}/api/public/plan-pricing`;

/** Deriva o mapa completo de `PLANS` (@repo/contracts) — o fallback de exibição. */
function fallbackMap(): Record<PlanId, PlanPriceCents> {
  const map = {} as Record<PlanId, PlanPriceCents>;
  for (const id of PLAN_IDS) {
    map[id] = { monthlyCents: PLANS[id].monthlyCents, annualCents: PLANS[id].annualCents };
  }
  return map;
}

function warnFallback(motivo: string): void {
  // Log VISÍVEL (não bloqueante): aparece no stdout do server / build. Diz o
  // porquê e a URL, para o diagnóstico não depender de adivinhação.
  console.warn(
    `[site/plan-pricing] fallback para PLANS hardcoded (exibição): ${motivo}. ` +
      `Rota: ${ENDPOINT}`,
  );
}

type RawPlans = Partial<Record<PlanId, Partial<PlanPriceCents> | null | undefined>>;

/** A resposta da rota traz os 3 planos × 2 intervalos, todos numéricos? */
function toCompleteMap(raw: RawPlans | undefined): Record<PlanId, PlanPriceCents> | null {
  if (!raw) return null;
  const map = {} as Record<PlanId, PlanPriceCents>;
  for (const id of PLAN_IDS) {
    const entry = raw[id];
    if (
      !entry ||
      typeof entry.monthlyCents !== "number" ||
      typeof entry.annualCents !== "number"
    ) {
      return null;
    }
    map[id] = { monthlyCents: entry.monthlyCents, annualCents: entry.annualCents };
  }
  return map;
}

/**
 * Preço para a home/planos. Faz fetch cacheado (ISR 300s) da rota do web;
 * qualquer falha OU resposta incompleta → fallback de `PLANS`. NUNCA lança.
 */
export async function getSitePricing(): Promise<SitePricing> {
  try {
    const res = await fetch(ENDPOINT, { next: { revalidate: 300 } });
    if (!res.ok) {
      warnFallback(`resposta HTTP ${res.status}`);
      return { plans: fallbackMap(), source: "fallback" };
    }
    const data = (await res.json()) as { plans?: RawPlans } | null;
    const complete = toCompleteMap(data?.plans);
    if (!complete) {
      warnFallback("resposta incompleta (faltou plano/intervalo)");
      return { plans: fallbackMap(), source: "fallback" };
    }
    return { plans: complete, source: "db" };
  } catch (err) {
    warnFallback(err instanceof Error ? err.message : String(err));
    return { plans: fallbackMap(), source: "fallback" };
  }
}
