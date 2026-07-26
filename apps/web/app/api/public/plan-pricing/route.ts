import { NextResponse } from "next/server";
import { getActivePlanPricingMap } from "@/lib/plan-pricing";

/**
 * Catálogo de preços PÚBLICO (D9.3).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTA ROTA EXISTE
 *
 * `apps/site` (a home/planos institucional) é um app "burro", SEM banco, por
 * decisão do founder (seção 0 do D9): uma queda de Postgres não pode derrubar a
 * home pública. Então o preço editável (`PlanPricing`) não é lido lá com Prisma
 * — ele sai daqui, por HTTP, e o site tem fallback próprio para `PLANS`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * CACHE (ISR, NÃO dinâmica por request)
 *
 * `force-static` + `revalidate = 300`: o handler é PRÉ-RENDERIZADO no build e
 * revalidado a cada 5 min (ISR). Não roda o banco a cada request — é catálogo
 * público, sem PII, sem tenant, sem RLS, sem custo em cachear. O snapshot vira
 * um asset estático servido de cache; uma edição de preço no Admin propaga em
 * ≤ 300s (mais o TTL do fetch do próprio site).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A ROTA NÃO INVENTA DADO
 *
 * Devolve só linhas `active:true`, exatamente como estão no banco. Se o banco
 * falhar, `getActivePlanPricingMap` LANÇA e o render erra (500/stale) — quem faz
 * o fallback de exibição para `PLANS` é o SITE (`getSitePricing`), nunca esta
 * rota. Fail-closed de cobrança é outro caminho (os resolvers de checkout);
 * aqui é só exibição, mas a regra "não fabricar preço" continua valendo.
 *
 * Shape:
 *   { "currency": "brl",
 *     "plans": { "SOLO": { "monthlyCents": 14900, "annualCents": 149000 }, ... } }
 * Um plano sem par completo (mês + ano) simplesmente não aparece em `plans` — o
 * site detecta a resposta incompleta e cai no próprio fallback.
 */
export const dynamic = "force-static";
export const revalidate = 300;

export async function GET() {
  const plans = await getActivePlanPricingMap();
  return NextResponse.json({ currency: "brl", plans });
}
