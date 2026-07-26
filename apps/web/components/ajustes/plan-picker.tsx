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
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { cn } from "@repo/ui/cn";

/**
 * Seleção de plano (Épico 2). CAPACIDADE (features, teto, extraDoctorCents)
 * vem de PLANS/entitlements (@repo/contracts). O PREÇO exibido (D9.4) NÃO sai
 * mais de PLANS: chega pronto na prop `pricing` (mapa COMPLETO por plano),
 * resolvido de `PlanPricing` (banco) num Server Component pai — este componente
 * é apresentacional pro preço e NÃO importa `@/lib/plan-pricing` nem `@repo/db`.
 * O submit vai para a server action startCheckout via inputs hidden
 * (planId + interval). `highlight` vem do perfil do onboarding
 * (CONSULTORIO → SOLO; CLINICA → CLINICA).
 */
export function PlanPicker({
  highlight,
  action,
  pricing,
  ctaLabel = "Assinar (14 dias grátis)",
  initialInterval = "month",
}: {
  highlight: PlanId;
  action: (formData: FormData) => Promise<void>;
  /**
   * Preço EXIBIDO por plano (centavos BRL), resolvido de `PlanPricing` no pai.
   * Mapa COMPLETO — o Server Component garante uma entrada por plano (com
   * fallback de EXIBIÇÃO em PLANS se o catálogo estiver incompleto).
   */
  pricing: Record<PlanId, { monthlyCents: number; annualCents: number }>;
  ctaLabel?: string;
  /** Intervalo pré-selecionado (ex.: plano clicado no site — Épico 10). */
  initialInterval?: BillingInterval;
}) {
  const [interval, setInterval] = useState<BillingInterval>(initialInterval);

  return (
    <div className="flex flex-col gap-5">
      {/* Toggle mensal/anual — largura fixa por aba (zero CLS). */}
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
            className={cn(
              "rounded-full px-4 py-1.5 text-sm font-semibold transition-colors",
              "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
              interval === opt.value
                ? "bg-primary text-on-primary"
                : "text-text-2 hover:text-text",
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {PLAN_IDS.map((planId) => {
          const plan = PLANS[planId];
          const featured = planId === highlight;
          // Preço EXIBIDO vem do banco (prop `pricing`), não de PLANS (D9.4).
          const planPricing = pricing[planId];
          const cents = interval === "year" ? planPricing.annualCents : planPricing.monthlyCents;
          const per = interval === "year" ? "/ano" : "/mês";

          /*
           * Épico 21: esta era a QUARTA cópia da lista de recursos (as outras
           * estavam na tabela do site, no card do site e na home), e as quatro
           * divergiam entre si. Agora sai do catálogo de capacidades, igual às
           * outras — é a tela onde a pessoa decide pagar, então divergir aqui
           * é pior do que divergir no marketing.
           *
           * Saiu "Prioridade no suporte": não existe canal de suporte além do
           * formulário de contato, então não há o que priorizar.
           */
          const entitlements = PLAN_ENTITLEMENT_SEED[planId];
          const features = [
            ENTITLEMENTS.included_doctors.format(entitlements.included_doctors),
            entitlements.max_doctors === "unlimited"
              ? "Sem teto de profissionais na equipe"
              : plan.extraDoctorCents
                ? `Profissional adicional: ${formatBRL(plan.extraDoctorCents)}/mês (até ${entitlements.max_doctors})`
                : null,
            `Recepção: ${ENTITLEMENTS.free_secretaries.format(entitlements.free_secretaries).toLowerCase()}`,
            entitlements.ai_consults_per_month === "unlimited"
              ? "Consultas com IA ilimitadas (uso justo)"
              : `${entitlements.ai_consults_per_month} consultas com IA/mês`,
            "Agenda, prontuário por voz e documentos",
            "Compartilhamento seguro com o paciente (LGPD)",
            "Equipe com papéis e permissões",
          ].filter((f): f is string => f !== null);

          return (
            <section
              key={planId}
              aria-label={`Plano ${plan.name}`}
              className={cn(
                "flex flex-col rounded-xl border bg-surface p-6",
                featured ? "border-primary shadow-lg shadow-primary/10" : "border-border",
              )}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-h3 text-text">{plan.name}</h3>
                {featured && <Badge variant="primary">Recomendado</Badge>}
              </div>
              <p className="mt-3">
                <span className="text-3xl font-extrabold tracking-tight text-text">
                  {formatBRL(cents)}
                </span>
                <span className="text-sm text-text-2">{per}</span>
              </p>
              {interval === "year" && (
                <p className="mt-0.5 text-xs text-text-2">
                  equivale a {formatBRL(Math.round(planPricing.annualCents / 12))}/mês
                </p>
              )}

              <ul className="mt-4 flex flex-1 flex-col gap-2">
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

              <form action={action} className="mt-5">
                <input type="hidden" name="planId" value={planId} />
                <input type="hidden" name="interval" value={interval} />
                <Button
                  type="submit"
                  variant={featured ? "primary" : "secondary"}
                  className="w-full"
                >
                  {ctaLabel}
                </Button>
              </form>
            </section>
          );
        })}
      </div>

      <p className="text-center text-xs text-text-2">
        Teste grátis de 14 dias em qualquer plano: o cartão é pedido no
        checkout e a primeira cobrança só acontece quando o teste termina.
        Cupom (ex.: FUNDADOR) é aplicado na tela de pagamento.
      </p>
    </div>
  );
}
