import type { Metadata } from "next";
import { Check } from "lucide-react";
import {
  INCLUDED_IN_EVERY_PLAN,
  PLANS,
  PLAN_ENTITLEMENT_SEED,
  PLAN_IDS,
  PLAN_ROADMAP,
  buildPlanComparison,
  formatBRL,
} from "@repo/contracts";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Pricing } from "@/components/pricing";
import { HeroBackdrop } from "@/components/hero-backdrop";
import { Reveal } from "@/components/reveal";
import { SectionHeading } from "@/components/section-heading";
import { SIGNUP_URL } from "@/lib/app-url";
import { getSitePricing } from "@/lib/plan-pricing";
import { PlanosJsonLd } from "@/components/json-ld";

export const metadata: Metadata = {
  title: "Planos e preços",
  description:
    "Solo, Clínica e Pro: prontuário com IA, agenda, documentos e compartilhamento seguro num preço só. Teste 14 dias grátis em qualquer plano.",
  alternates: { canonical: "/planos" },
};

/*
 * A tabela comparativa é GERADA do catálogo de capacidades (Épico 21, Bloco
 * 4.2). Antes ela era uma lista escrita à mão aqui, paralela ao que o servidor
 * aplicava — e as duas divergiram nas duas direções:
 *
 * - vendia **"API e multiunidade"** no Pro, com check verde ao lado de
 *   R$ 899/mês. Nenhuma das duas existe: não há conceito de unidade no schema
 *   (o isolamento inteiro é `tenantId`) e não há API de cliente. Propaganda
 *   vincula o fornecedor (CDC art. 30), e isso estava prestes a entrar num
 *   funil de pagamento.
 * - vendia **"Multiagenda, equipe e papéis"** como exclusivo de Clínica e Pro,
 *   enquanto o código entregava para todos. Decisão do Fabio: a tabela é que
 *   estava errada. O Solo sempre teve `freeSecretaries: 1`, ou seja, sempre
 *   previu recepção; e com um profissional só, "multiagenda" é discussão
 *   vazia. A diferenciação entre planos passa a ser **só capacidade**.
 * - vendia **"Prioridade no suporte"**, que é promessa operacional e não
 *   recurso. Não existe canal de suporte além do formulário de contato criado
 *   no Épico 19, então não há o que priorizar. Removida.
 * - trazia **"Assinatura digital ICP-Brasil: Em breve"** como célula da
 *   comparação, ao lado do preço. Virou seção de roteiro, separada e sem data.
 *
 * Agora: capacidade que não está no catálogo não tem como aparecer aqui.
 */
const comparison = buildPlanComparison(PLAN_ENTITLEMENT_SEED);

const BILLING_FAQ: { q: string; a: string }[] = [
  {
    q: "Como funciona o teste de 14 dias?",
    a: "14 dias com tudo liberado. O cartão é pedido no checkout, mas a cobrança só vem quando o teste termina. Cancele antes e nada é cobrado.",
  },
  {
    q: "Qual plano serve para mim?",
    // Épico 21: esta resposta vendia "mais de uma unidade ou API", a mesma
    // promessa falsa da tabela — só que em prosa, onde a auditoria da tabela
    // não pegaria. A régua agora é a mesma: só capacidade.
    a: "Atende sozinho? Solo. Divide o consultório com até dez profissionais? Clínica. Equipe maior que isso, ou volume de IA sem teto? Pro. Trocar depois não faz você perder nada.",
  },
  {
    q: "Posso mudar de plano no meio do caminho?",
    a: "Sim, quando quiser, pelo portal de assinatura (Ajustes, depois Cobrança). O ajuste é proporcional aos dias usados e não tem multa.",
  },
  {
    q: "Como conta o profissional adicional?",
    a: "Cada profissional de saúde além dos inclusos entra como item fixo na mesma fatura. A recepção nunca conta como profissional.",
  },
  {
    q: "Tenho o cupom FUNDADOR. Onde uso?",
    a: "No campo de código promocional, na tela de pagamento. São 50% por 3 meses, em qualquer plano.",
  },
  {
    q: "E se eu passar da franquia de consultas com IA?",
    a: "O registro manual nunca trava. Para seguir com IA no mesmo mês, suba de plano. A franquia renova todo mês.",
  },
  {
    q: "Como cancelo?",
    a: "Pelo portal de assinatura, sem falar com ninguém e sem fidelidade. Seus dados seguem guardados pelos prazos legais e podem ser exportados.",
  },
];

export default async function PlanosPage() {
  // D9.3: preço do banco (rota pública do web) com fallback para PLANS. A
  // MESMA fonte alimenta a tabela, os cards (<Pricing>) e o JSON-LD — nunca
  // divergem entre si.
  const { plans: pricing } = await getSitePricing();

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      <SiteHeader />

      <main id="conteudo" tabIndex={-1} className="flex-1">
        {/* Preço do JSON-LD sai da MESMA fonte da tabela (pricing) — nunca à mão. */}
        <PlanosJsonLd pricing={pricing} />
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
              <p className="mt-5 text-pretty text-lead text-text-2">
                Prontuário com IA, agenda, pacientes e documentos já entram no
                valor. Teste 14 dias em qualquer plano.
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
              <Pricing pricing={pricing} />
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
                sub="Sem asterisco nem módulo escondido. Muda o tamanho da equipe e o volume."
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
                          {formatBRL(pricing[planId].monthlyCents)}/mês
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {/* Toda linha é uma capacidade do catálogo. Não há mais
                      célula de check/traço: a comparação agora é de NÚMERO,
                      que é o que de fato difere entre os planos. */}
                  {comparison.map((row) => (
                    <tr key={row.key} className="border-b border-border">
                      <th scope="row" className="py-3 pr-4 text-left font-medium text-text">
                        {row.label}
                      </th>
                      {PLAN_IDS.map((planId) => (
                        <td key={planId} className="px-4 py-3 text-center text-text-2">
                          {row.values[planId]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-4 text-center text-small text-muted">
              Valores do plano mensal. No anual, você paga o equivalente a 10
              meses e usa 12.
            </p>

            {/* O que não diferencia plano nenhum vira LISTA, não coluna de
                checks idênticos: três colunas de check verde não comparam
                nada e só engordam a tabela. */}
            <Reveal>
              <div className="mx-auto mt-14 max-w-3xl rounded-lg border border-border bg-bg p-6">
                <h3 className="text-h3 text-text">Em todos os planos</h3>
                <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
                  {INCLUDED_IN_EVERY_PLAN.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-small text-text-2">
                      <Check
                        aria-hidden
                        className="mt-0.5 size-4 shrink-0 text-primary"
                        strokeWidth={2}
                      />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </Reveal>

            {/* Roteiro: FORA da tabela e sem data, de propósito. Check verde ao
                lado de preço é promessa contratual; "no roteiro" não é. */}
            <Reveal index={1}>
              <div className="mx-auto mt-6 max-w-3xl rounded-lg border border-dashed border-border p-6">
                <h3 className="text-h3 text-text">No roteiro</h3>
                <p className="mt-1 text-small text-muted">
                  Em desenvolvimento. Não entra na comparação acima porque ainda
                  não está no produto, e não tem data.
                </p>
                <ul className="mt-4 flex flex-col gap-3">
                  {PLAN_ROADMAP.map((item) => (
                    <li key={item.title}>
                      <p className="text-label text-text">{item.title}</p>
                      <p className="mt-0.5 text-small text-text-2">{item.text}</p>
                    </li>
                  ))}
                </ul>
              </div>
            </Reveal>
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
                <Reveal key={item.q} index={Math.min(i, 3)}>
                  <details className="group rounded-lg border border-border bg-surface p-4 open:border-primary/40">
                    <summary className="cursor-pointer list-none rounded-sm font-semibold marker:hidden focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                      {/* min-h-11: a linha da pergunta é o alvo de toque. */}
                      <span className="flex min-h-11 items-center justify-between gap-3">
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
              O cartão é pedido no checkout, mas a primeira cobrança só acontece
              quando os 14 dias terminam.
            </p>
            <a
              href={SIGNUP_URL}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-sm bg-primary px-6 py-3 font-semibold text-on-primary shadow-soft transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring sm:w-auto"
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
