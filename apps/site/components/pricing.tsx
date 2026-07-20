"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import {
  PLANS,
  PLAN_IDS,
  formatBRL,
  type BillingInterval,
} from "@repo/contracts";
import { signupWithPlanUrl } from "@/lib/app-url";

/**
 * Planos da landing — preços SEMPRE de PLANS (@repo/contracts), nunca
 * hard-coded. Único client component da página (toggle mensal/anual);
 * largura estável nos preços → zero CLS.
 */
export function Pricing() {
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
              "rounded-full px-4 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring " +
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
          const featured = planId === "CLINICA";
          const cents = interval === "year" ? plan.annualCents : plan.monthlyCents;

          const features = [
            plan.includedDoctors === 1
              ? "1 profissional de saúde"
              : `Até ${plan.includedDoctors} profissionais de saúde`,
            plan.extraDoctorCents
              ? `Profissional adicional: ${formatBRL(plan.extraDoctorCents)}/mês${plan.maxDoctors ? ` (até ${plan.maxDoctors})` : ""}`
              : null,
            plan.freeSecretaries === "unlimited"
              ? "Equipe de recepção ilimitada, sem custo"
              : `${plan.freeSecretaries} pessoa na recepção sem custo`,
            plan.aiConsultsPerMonth === "unlimited"
              ? "Consultas com IA ilimitadas (uso justo)"
              : `${plan.aiConsultsPerMonth} consultas com IA/mês`,
            "Agenda, pacientes e prontuário por voz",
            "Receitas e atestados em PDF",
            "Compartilhamento seguro com o paciente",
            planId === "CLINICA" ? "Multiagenda, equipe e papéis" : null,
            planId === "PRO" ? "Prioridade no suporte" : null,
          ].filter((f): f is string => f !== null);

          return (
            <section
              key={planId}
              aria-label={`Plano ${plan.name}`}
              className={
                "flex flex-col rounded-xl border bg-surface p-6 " +
                (featured
                  ? "border-primary shadow-lg shadow-primary/10"
                  : "border-border")
              }
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-text">{plan.name}</h3>
                {featured && (
                  <span className="rounded-full bg-sec-container px-2.5 py-0.5 text-xs font-bold text-on-sec-container">
                    Mais escolhido
                  </span>
                )}
              </div>

              <p className="mt-4">
                <span className="text-4xl font-extrabold tracking-tight text-text">
                  {formatBRL(cents)}
                </span>
                <span className="text-sm text-text-2">
                  {interval === "year" ? "/ano" : "/mês"}
                </span>
              </p>
              <p className="mt-1 min-h-4 text-xs text-text-2">
                {interval === "year"
                  ? `equivale a ${formatBRL(Math.round(plan.annualCents / 12))}/mês`
                  : " "}
              </p>

              <ul className="mt-5 flex flex-1 flex-col gap-2.5">
                {features.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-sm text-text-2">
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
                  "mt-6 rounded-sm px-4 py-2.5 text-center text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring " +
                  (featured
                    ? "bg-primary text-on-primary hover:bg-primary-hover"
                    : "border border-primary text-primary hover:bg-primary/10")
                }
              >
                Testar grátis por 14 dias
              </a>
            </section>
          );
        })}
      </div>
    </div>
  );
}
