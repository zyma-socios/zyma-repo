import type { Metadata } from "next";
import { Check, Minus } from "lucide-react";
import { PLANS, PLAN_IDS, formatBRL, type PlanId } from "@repo/contracts";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Pricing } from "@/components/pricing";
import { SIGNUP_URL } from "@/lib/app-url";

export const metadata: Metadata = {
  title: "Planos e preços | Zyma",
  description:
    "Solo, Clínica e Pro: prontuário com IA, agenda, documentos e compartilhamento seguro num preço só, por profissional de saúde. Teste grátis de 14 dias.",
  alternates: { canonical: "/planos" },
};

/** Linhas da tabela comparativa: valores derivados de PLANS + features fixas. */
type CellValue = string | boolean;

function comparisonRows(): { label: string; values: Record<PlanId, CellValue> }[] {
  const byPlan = (fn: (planId: PlanId) => CellValue): Record<PlanId, CellValue> => ({
    SOLO: fn("SOLO"),
    CLINICA: fn("CLINICA"),
    PRO: fn("PRO"),
  });

  return [
    {
      label: "Profissionais de saúde inclusos",
      values: byPlan((p) => String(PLANS[p].includedDoctors)),
    },
    {
      label: "Profissional adicional",
      values: byPlan((p) => {
        const plan = PLANS[p];
        if (!plan.extraDoctorCents) return false;
        return `${formatBRL(plan.extraDoctorCents)}/mês${plan.maxDoctors ? ` (até ${plan.maxDoctors})` : ""}`;
      }),
    },
    {
      label: "Equipe de recepção",
      values: byPlan((p) =>
        PLANS[p].freeSecretaries === "unlimited"
          ? "Ilimitada, sem custo"
          : `${PLANS[p].freeSecretaries} pessoa sem custo`,
      ),
    },
    {
      label: "Consultas com IA por mês",
      values: byPlan((p) =>
        PLANS[p].aiConsultsPerMonth === "unlimited"
          ? "Ilimitadas (uso justo)"
          : String(PLANS[p].aiConsultsPerMonth),
      ),
    },
    { label: "Agenda e pacientes", values: byPlan(() => true) },
    { label: "Prontuário por voz (IA)", values: byPlan(() => true) },
    { label: "Receitas, atestados e pedidos em PDF", values: byPlan(() => true) },
    { label: "Compartilhamento seguro com o paciente", values: byPlan(() => true) },
    {
      label: "Assinatura digital ICP-Brasil (em breve)",
      values: byPlan(() => "Ilimitada"),
    },
    {
      label: "Multiagenda, equipe e papéis",
      values: { SOLO: false, CLINICA: true, PRO: true },
    },
    {
      label: "Financeiro da clínica",
      values: { SOLO: true, CLINICA: true, PRO: true },
    },
    {
      label: "API e multiunidade",
      values: { SOLO: false, CLINICA: false, PRO: true },
    },
    {
      label: "Prioridade no suporte",
      values: { SOLO: false, CLINICA: false, PRO: true },
    },
  ];
}

const BILLING_FAQ: { q: string; a: string }[] = [
  {
    q: "Como funciona o teste grátis?",
    a: "São 14 dias com tudo liberado, em qualquer plano. O cartão é pedido no checkout, mas a primeira cobrança só acontece quando o teste termina. Cancelando antes, nada é cobrado.",
  },
  {
    q: "Posso trocar de plano depois?",
    a: "Sim, a qualquer momento pelo portal de assinatura (Ajustes, Cobrança). Upgrades e downgrades são calculados proporcionalmente pelo Stripe, sem multa.",
  },
  {
    q: "Como funciona o profissional adicional?",
    a: "Nos planos Clínica e Pro, cada profissional de saúde além dos inclusos entra como item adicional na mesma fatura, com valor fixo por mês. A equipe de recepção nunca conta.",
  },
  {
    q: "Tenho cupom FUNDADOR. Onde uso?",
    a: "Na tela de pagamento do checkout: digite FUNDADOR no campo de código promocional. O desconto de 50% vale por 3 meses, em qualquer plano.",
  },
  {
    q: "Como cancelo?",
    a: "Pelo portal de assinatura, sem falar com ninguém e sem fidelidade. Seus dados continuam guardados pelos prazos legais e podem ser exportados.",
  },
  {
    q: "O que acontece se eu passar da franquia de consultas com IA?",
    a: "O registro manual continua liberado sempre. Para seguir com IA no mesmo mês, basta fazer upgrade de plano; a franquia renova todo mês.",
  },
];

export default function PlanosPage() {
  const rows = comparisonRows();

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      <SiteHeader />

      <main className="flex-1">
        <section className="mx-auto w-full max-w-6xl px-4 pb-8 pt-14 sm:px-6">
          <h1 className="text-center text-4xl font-extrabold tracking-tight md:text-5xl">
            Planos simples, sem surpresa
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-center text-lg text-text-2">
            Tudo incluso no preço: prontuário com IA, agenda, documentos e
            compartilhamento seguro. Teste grátis de 14 dias em qualquer plano.
          </p>
          <div className="mt-10">
            <Pricing />
          </div>
        </section>

        {/* Comparativo completo */}
        <section
          aria-labelledby="comparativo-titulo"
          className="border-t border-border bg-surface"
        >
          <div className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6">
            <h2
              id="comparativo-titulo"
              className="text-center text-3xl font-bold tracking-tight"
            >
              Compare os planos em detalhe
            </h2>
            <div className="mt-8 overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-sm">
                <thead>
                  <tr className="border-b-2 border-border text-left">
                    <th scope="col" className="py-3 pr-4 font-semibold text-text-2">
                      Recursos
                    </th>
                    {PLAN_IDS.map((planId) => (
                      <th
                        key={planId}
                        scope="col"
                        className="px-4 py-3 text-center font-bold"
                      >
                        {PLANS[planId].name}
                        <span className="block text-xs font-normal text-text-2">
                          {formatBRL(PLANS[planId].monthlyCents)}/mês
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.label} className="border-b border-border">
                      <th
                        scope="row"
                        className="py-3 pr-4 text-left font-medium text-text"
                      >
                        {row.label}
                      </th>
                      {PLAN_IDS.map((planId) => {
                        const value = row.values[planId];
                        return (
                          <td key={planId} className="px-4 py-3 text-center text-text-2">
                            {value === true ? (
                              <>
                                <Check
                                  aria-hidden
                                  className="mx-auto size-4 text-primary"
                                  strokeWidth={2}
                                />
                                <span className="sr-only">Incluído</span>
                              </>
                            ) : value === false ? (
                              <>
                                <Minus aria-hidden className="mx-auto size-4 text-muted" strokeWidth={2} />
                                <span className="sr-only">Não incluído</span>
                              </>
                            ) : (
                              value
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-4 text-center text-xs text-muted">
              Valores no plano mensal. No anual, você paga o equivalente a 10
              meses (2 meses grátis).
            </p>
          </div>
        </section>

        {/* FAQ de cobrança */}
        <section aria-labelledby="faq-cobranca-titulo" className="border-t border-border">
          <div className="mx-auto w-full max-w-3xl px-4 py-14 sm:px-6">
            <h2
              id="faq-cobranca-titulo"
              className="text-center text-3xl font-bold tracking-tight"
            >
              Perguntas sobre cobrança
            </h2>
            <div className="mt-8 flex flex-col gap-3">
              {BILLING_FAQ.map((item) => (
                <details
                  key={item.q}
                  className="group rounded-lg border border-border bg-surface p-4 open:border-primary/40"
                >
                  <summary className="cursor-pointer list-none rounded-sm font-semibold focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                    <span className="flex items-center justify-between gap-3">
                      {item.q}
                      <span
                        aria-hidden
                        className="text-primary transition-transform group-open:rotate-45"
                      >
                        +
                      </span>
                    </span>
                  </summary>
                  <p className="mt-3 text-sm leading-relaxed text-text-2">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* CTA final */}
        <section className="border-t border-border bg-surface">
          <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-5 px-4 py-14 text-center sm:px-6">
            <h2 className="max-w-2xl text-balance text-3xl font-bold tracking-tight">
              Comece hoje. Cancele quando quiser.
            </h2>
            <a
              href={SIGNUP_URL}
              className="rounded-sm bg-primary px-6 py-3 font-semibold text-on-primary transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              Começar teste grátis de 14 dias
            </a>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
