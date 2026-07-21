import type { Metadata } from "next";
import { Check, Minus } from "lucide-react";
import { PLANS, PLAN_IDS, formatBRL, type PlanId } from "@repo/contracts";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Pricing } from "@/components/pricing";
import { HeroBackdrop } from "@/components/hero-backdrop";
import { Reveal } from "@/components/reveal";
import { SectionHeading } from "@/components/section-heading";
import { SIGNUP_URL } from "@/lib/app-url";

export const metadata: Metadata = {
  title: "Planos e preços | Zyma",
  description:
    "Solo, Clínica e Pro: prontuário com IA, agenda, documentos e compartilhamento seguro num preço só. Teste 14 dias grátis em qualquer plano.",
  alternates: { canonical: "/planos" },
};

/** Linhas da tabela comparativa: valores derivados de PLANS + recursos fixos. */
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
      label: "Pessoas na recepção",
      values: byPlan((p) =>
        PLANS[p].freeSecretaries === "unlimited"
          ? "Ilimitadas, sem custo"
          : `${PLANS[p].freeSecretaries} sem custo`,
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
    { label: "Prontuário por voz, com revisão sua", values: byPlan(() => true) },
    { label: "Receita, atestado e pedido de exame em PDF", values: byPlan(() => true) },
    { label: "Compartilhamento seguro com o paciente", values: byPlan(() => true) },
    { label: "Áudio descartado após o processamento", values: byPlan(() => true) },
    {
      label: "Assinatura digital ICP-Brasil",
      values: byPlan(() => "Em breve"),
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
    q: "Como funciona o teste de 14 dias?",
    a: "São 14 dias com tudo liberado, em qualquer plano. O cartão é pedido no checkout, mas a primeira cobrança só acontece quando o teste termina. Cancele antes e nada é cobrado.",
  },
  {
    q: "Qual plano serve para mim?",
    a: "Atende sozinho? Solo. Divide o consultório com outras pessoas que atendem? Clínica. Precisa de mais de uma unidade ou de API? Pro. Você troca de plano depois, sem perder nada.",
  },
  {
    q: "Posso mudar de plano no meio do caminho?",
    a: "Sim, quando quiser, pelo portal de assinatura (Ajustes, depois Cobrança). O ajuste é proporcional aos dias usados e não tem multa.",
  },
  {
    q: "Como conta o profissional adicional?",
    a: "Nos planos Clínica e Pro, cada profissional de saúde além dos inclusos entra como item na mesma fatura, com valor fixo por mês. A recepção nunca conta como profissional.",
  },
  {
    q: "Tenho o cupom FUNDADOR. Onde uso?",
    a: "Na tela de pagamento do checkout, no campo de código promocional. O desconto de 50% vale por 3 meses, em qualquer plano.",
  },
  {
    q: "E se eu passar da franquia de consultas com IA?",
    a: "O registro manual continua liberado sempre, sem trava. Para seguir com IA no mesmo mês, basta subir de plano. A franquia renova todo mês.",
  },
  {
    q: "Como cancelo?",
    a: "Pelo portal de assinatura, sem falar com ninguém e sem fidelidade. Seus dados seguem guardados pelos prazos legais e podem ser exportados.",
  },
];

export default function PlanosPage() {
  const rows = comparisonRows();

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      <SiteHeader />

      <main className="flex-1">
        <section className="relative overflow-hidden">
          <HeroBackdrop />
          <div className="relative mx-auto w-full max-w-6xl px-4 pb-16 pt-16 sm:px-6 md:pt-20">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-overline uppercase text-primary">
                Planos e preços
              </p>
              <h1 className="mt-5 text-balance text-hero text-text">
                Um preço, o consultório inteiro.
              </h1>
              <p className="mt-6 text-pretty text-body-lg text-text-2">
                Prontuário com IA, agenda, pacientes, documentos e
                compartilhamento seguro já entram no valor. Teste 14 dias grátis
                em qualquer plano.
              </p>
            </div>

            <div className="mx-auto mt-8 max-w-2xl rounded-lg border border-primary/30 bg-sec-container/30 p-4 text-center text-small text-text">
              <p>
                <span className="font-semibold">Oferta de fundador:</span> quem
                veio da lista de espera usa o cupom{" "}
                <code className="rounded-sm bg-surface px-1.5 py-0.5 font-mono font-bold">
                  FUNDADOR
                </code>{" "}
                no checkout e paga 50% por 3 meses, em qualquer plano.
              </p>
            </div>

            <div className="mt-12">
              <Pricing />
            </div>
          </div>
        </section>

        {/* Comparativo completo */}
        <section
          aria-labelledby="comparativo-titulo"
          className="border-t border-border bg-surface"
        >
          <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
            <Reveal>
              <SectionHeading
                id="comparativo-titulo"
                eyebrow="Comparativo"
                title="Tudo, lado a lado."
                sub="Sem asterisco e sem módulo escondido. O que muda entre os planos é o tamanho da equipe e o volume."
              />
            </Reveal>

            <div className="mt-12 overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-small">
                <thead>
                  <tr className="border-b-2 border-border text-left">
                    <th scope="col" className="py-3 pr-4 text-label text-text-2">
                      Recursos
                    </th>
                    {PLAN_IDS.map((planId) => (
                      <th
                        key={planId}
                        scope="col"
                        className="px-4 py-3 text-center text-label text-text"
                      >
                        {PLANS[planId].name}
                        <span className="block text-overline normal-case font-normal text-text-2">
                          {formatBRL(PLANS[planId].monthlyCents)}/mês
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.label} className="border-b border-border">
                      <th scope="row" className="py-3 pr-4 text-left font-medium text-text">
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
                                <Minus
                                  aria-hidden
                                  className="mx-auto size-4 text-muted"
                                  strokeWidth={2}
                                />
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
            <p className="mt-4 text-center text-small text-muted">
              Valores do plano mensal. No anual, você paga o equivalente a 10
              meses e usa 12.
            </p>
          </div>
        </section>

        {/* FAQ de cobrança */}
        <section aria-labelledby="faq-cobranca-titulo" className="border-t border-border">
          <div className="mx-auto w-full max-w-3xl px-4 py-20 sm:px-6">
            <Reveal>
              <SectionHeading
                id="faq-cobranca-titulo"
                eyebrow="Cobrança"
                title="Perguntas sobre o dinheiro."
              />
            </Reveal>

            <div className="mt-10 flex flex-col gap-3">
              {BILLING_FAQ.map((item, i) => (
                <Reveal key={item.q} delay={Math.min(i, 3) * 0.05}>
                  <details className="group rounded-lg border border-border bg-surface p-4 open:border-primary/40">
                    <summary className="cursor-pointer list-none rounded-sm font-semibold marker:hidden focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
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
                    <p className="mt-3 text-body text-text-2">{item.a}</p>
                  </details>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* CTA final */}
        <section aria-labelledby="planos-cta" className="border-t border-border bg-surface">
          <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-5 px-4 py-20 text-center sm:px-6">
            <h2
              id="planos-cta"
              className="max-w-2xl text-balance text-section text-text"
            >
              Comece hoje. Cancele quando quiser.
            </h2>
            <p className="max-w-xl text-pretty text-body text-text-2">
              O cartão é pedido no checkout e a primeira cobrança só acontece
              quando os 14 dias terminam.
            </p>
            <a
              href={SIGNUP_URL}
              className="rounded-sm bg-primary px-6 py-3 font-semibold text-on-primary shadow-soft transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              Testar 14 dias grátis
            </a>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
