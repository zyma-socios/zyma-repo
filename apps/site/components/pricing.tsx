"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import {
  ENTITLEMENTS,
  PLANS,
  PLAN_ENTITLEMENT_SEED,
  PLAN_IDS,
  formatBRL,
  type BillingInterval,
  type PlanId,
} from "@repo/contracts";
import { signupWithPlanUrl } from "@/lib/app-url";
import type { PlanPriceCents } from "@/lib/plan-pricing";

/**
 * Planos da landing (D9.3): o PREÇO vem por prop (`pricing`), resolvido pelo
 * Server Component pai via `getSitePricing()` (rota pública do web, com fallback
 * para PLANS). Este componente é apresentacional para o preço — não decide de
 * onde ele vem. CAPACIDADE (features/entitlements, incl. `extraDoctorCents`)
 * continua de `@repo/contracts`. Único client component da página (toggle
 * mensal/anual); largura estável nos preços → zero CLS.
 */
export function Pricing({ pricing }: { pricing: Record<PlanId, PlanPriceCents> }) {
  const [interval, setInterval] = useState<BillingInterval>("month");

  return (
    <div className="flex flex-col gap-8">
      <div
        role="tablist"
        aria-label="Periodicidade da cobrança"
        className="mx-auto inline-flex rounded-full border border-border bg-surface p-1"
      >
        {(
          [
            { value: "month", label: "Mensal" },
            { value: "year", label: "Anual · 2 meses grátis" },
          ] as const
        ).map((opt) => (
          <button
            key={opt.value}
            role="tab"
            aria-selected={interval === opt.value}
            onClick={() => setInterval(opt.value)}
            className={
              "min-h-11 rounded-full px-4 text-label transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring " +
              (interval === opt.value
                ? "bg-primary text-on-primary"
                : "text-text-2 hover:text-text")
            }
          >
            {opt.label}
          </button>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {PLAN_IDS.map((planId) => {
          const plan = PLANS[planId];
          const price = pricing[planId];
          const featured = planId === "CLINICA";
          const cents = interval === "year" ? price.annualCents : price.monthlyCents;

          /*
           * Épico 21: o card vende CAPACIDADE REAL, e só. Saíram daqui
           * "Multiagenda, equipe e papéis" (que o Solo também tem — a
           * diferenciação entre planos passou a ser só capacidade) e
           * "Prioridade no suporte" (promessa operacional sem canal de
           * suporte que a sustente).
           *
           * O Pro se diferencia sem inventar nada, e já dava: 6 profissionais
           * inclusos, sem teto de equipe, recepção ilimitada e franquia de IA
           * ilimitada. Capacidade verificável vende melhor que recurso
           * inventado, e não vira problema de CDC art. 30.
           */
          const entitlements = PLAN_ENTITLEMENT_SEED[planId];
          const features = [
            ENTITLEMENTS.included_doctors.format(entitlements.included_doctors),
            entitlements.max_doctors === "unlimited"
              ? "Sem teto de profissionais na equipe"
              : plan.extraDoctorCents
                ? `Profissional adicional por ${formatBRL(plan.extraDoctorCents)}/mês (até ${entitlements.max_doctors})`
                : null,
            `Recepção: ${ENTITLEMENTS.free_secretaries.format(entitlements.free_secretaries).toLowerCase()}`,
            entitlements.ai_consults_per_month === "unlimited"
              ? "Consultas com IA ilimitadas (uso justo)"
              : `${entitlements.ai_consults_per_month} consultas com IA por mês`,
            "Agenda, pacientes e prontuário por voz",
            "Receita, atestado e pedido de exame em PDF",
            "Compartilhamento seguro com o paciente",
            "Áudio descartado após o processamento",
            "Equipe com papéis e permissões",
          ].filter((f): f is string => f !== null);

          return (
            <section
              key={planId}
              aria-label={`Plano ${plan.name}`}
              className={
                "flex flex-col rounded-lg border bg-surface p-6 transition-all duration-200 " +
                (featured
                  ? "border-primary shadow-lift"
                  : "border-border hover:border-primary/35 hover:shadow-soft")
              }
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-h3 text-text">{plan.name}</h3>
                {featured && (
                  <span className="rounded-full bg-sec-container px-2.5 py-0.5 text-overline normal-case text-on-sec-container">
                    Mais escolhido
                  </span>
                )}
              </div>

              <p className="mt-4">
                <span className="text-hero text-text">{formatBRL(cents)}</span>
                <span className="text-small text-text-2">
                  {interval === "year" ? "/ano" : "/mês"}
                </span>
              </p>
              <p className="mt-1 min-h-5 text-small text-text-2">
                {interval === "year"
                  ? `equivale a ${formatBRL(Math.round(price.annualCents / 12))}/mês`
                  : " "}
              </p>

              <ul className="mt-5 flex flex-1 flex-col gap-2.5">
                {features.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-small text-text-2">
                    <Check
                      aria-hidden
                      className="mt-0.5 size-4 shrink-0 text-primary"
                      strokeWidth={2}
                    />
                    {f}
                  </li>
                ))}
              </ul>

              <a
                // Plano + intervalo atravessam signup → onboarding → cobrança.
                href={signupWithPlanUrl(planId, interval)}
                className={
                  "mt-6 inline-flex min-h-11 items-center justify-center rounded-sm px-4 text-center text-label transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring " +
                  (featured
                    ? "bg-primary text-on-primary hover:bg-primary-hover"
                    : "border border-primary text-primary hover:bg-primary/10")
                }
              >
                Testar 14 dias grátis
              </a>
            </section>
          );
        })}
      </div>
    </div>
  );
}
