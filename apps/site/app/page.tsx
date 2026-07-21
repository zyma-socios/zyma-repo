import {
  CalendarDays,
  CheckCheck,
  FileCheck2,
  FileText,
  LayoutGrid,
  Lock,
  MapPin,
  Mic,
  MicOff,
  NotebookPen,
  PenLine,
  PlugZap,
  ShieldCheck,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PLANS, PLAN_IDS, formatBRL } from "@repo/contracts";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { HeroBackdrop } from "@/components/hero-backdrop";
import { HeroDepth } from "@/components/hero-depth";
import { ProductPreview } from "@/components/product-preview";
import { Reveal } from "@/components/reveal";
import { SectionHeading } from "@/components/section-heading";
import { SIGNUP_URL, signupWithPlanUrl } from "@/lib/app-url";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

const FEATURES = [
  {
    icon: NotebookPen,
    title: "Prontuário sem digitar",
    text: "A conversa vira um rascunho estruturado em queixa, história e conduta. Você corrige o que quiser.",
  },
  {
    icon: FileText,
    title: "Receita e atestado em PDF",
    text: "Saem da própria consulta, com a sua identificação profissional, prontos para entregar.",
  },
  {
    icon: CalendarDays,
    title: "Agenda que cabe no seu dia",
    text: "Dia, semana e mês. Arraste para reagendar e leve os horários para o calendário que você já usa.",
  },
  {
    icon: Users,
    title: "Pacientes organizados",
    text: "Cadastro, histórico e etapas do cuidado num lugar só. Importe sua base por planilha.",
  },
  {
    icon: Lock,
    title: "Compartilhamento seguro",
    text: "O paciente recebe um link com segundo fator, prazo de validade e registro de cada acesso.",
  },
  {
    icon: ShieldCheck,
    title: "Equipe com papéis",
    text: "Quem atende, a recepção e a gestão enxergam só o que precisam enxergar.",
  },
];

const STEPS = [
  {
    icon: Mic,
    title: "Você atende falando",
    text: "Com o consentimento do paciente registrado, a Zyma escuta a consulta. O celular vira microfone por QR code, sem instalar nada.",
  },
  {
    icon: FileCheck2,
    title: "A Zyma estrutura",
    text: "Em segundos, a conversa vira prontuário organizado, receita e atestado. O áudio é descartado depois do processamento.",
  },
  {
    icon: CheckCheck,
    title: "Você revisa e aprova",
    text: "Edite qualquer trecho. Só vira registro quando você aprova, e aí fica imutável e auditável.",
  },
];

const REASONS = [
  {
    icon: PenLine,
    title: "Você é o autor",
    text: "A IA rascunha, você decide. Nenhuma linha entra no prontuário sem a sua aprovação.",
  },
  {
    icon: MicOff,
    title: "O áudio é descartado",
    text: "A gravação existe só para gerar o texto. Depois disso ela some, não fica guardada em lugar nenhum.",
  },
  {
    icon: LayoutGrid,
    title: "Não é só transcrição",
    text: "Agenda, pacientes, documentos e prontuário no mesmo fluxo. O consultório inteiro, não um gravador esperto.",
  },
  {
    icon: MapPin,
    title: "Feita para o Brasil",
    text: "Português clínico de verdade, com LGPD e as regras do CFM no centro do produto.",
  },
  {
    icon: Wallet,
    title: "Preço de consultório",
    text: "Pensada para quem atende sozinho ou em clínica pequena. Nada de contrato de hospital.",
  },
  {
    icon: PlugZap,
    title: "Você começa hoje",
    text: "Cadastro e uso no mesmo dia. Sem projeto de implantação, sem equipe de TI, sem treinamento longo.",
  },
];

const TRUST = [
  {
    icon: Trash2,
    title: "O áudio é descartado",
    text: "Assim que o texto é gerado, a gravação é apagada. Minimização de dados de verdade, não promessa de rodapé.",
  },
  {
    icon: FileCheck2,
    title: "A autoria é sempre sua",
    text: "A Zyma nunca aprova nada sozinha. O registro segue a Resolução CFM 2.381/2024 e guarda o que você alterou.",
  },
  {
    icon: Lock,
    title: "Dados isolados por clínica",
    text: "Cada clínica fica separada no banco, o tráfego é criptografado e toda ação relevante deixa trilha de auditoria.",
  },
  {
    icon: ShieldCheck,
    title: "Consentimento registrado",
    text: "O paciente consente antes de a consulta começar, e esse consentimento fica anexado ao atendimento.",
  },
];

const FAQ = [
  {
    q: "A IA decide alguma coisa por mim?",
    a: "Não. Ela entrega um rascunho estruturado e você revisa linha a linha. Nada vira registro sem a sua aprovação, e o texto aprovado fica imutável e auditável. A autoria é sua.",
  },
  {
    q: "O que acontece com o áudio da consulta?",
    a: "Ele é descartado depois do processamento. A gravação serve só para gerar o texto e não fica armazenada. Fica o prontuário que você aprovou, não a voz do seu paciente.",
  },
  {
    q: "Preciso de certificado digital para começar?",
    a: "Não. Os documentos saem em PDF com a sua identificação profissional (nome e registro no conselho). A assinatura digital ICP-Brasil está a caminho: você vai conectar seu certificado em nuvem direto na Zyma.",
  },
  {
    q: "Funciona no celular?",
    a: "Sim, e o celular tem um papel especial: escaneando um QR code, ele vira o microfone da consulta. O áudio fica melhor e ninguém precisa instalar aplicativo.",
  },
  {
    q: "Consigo trazer minha base de pacientes?",
    a: "Sim. Importe por planilha (CSV ou Excel), com pré-visualização e correção de erros linha a linha antes de confirmar. Prontuários antigos podem ser anexados ao histórico aos poucos.",
  },
  {
    q: "E se eu não gostar?",
    a: "São 14 dias de teste. O cartão é pedido no checkout, mas a primeira cobrança só acontece quando o teste termina. Cancele antes e nada é cobrado. Depois disso, também não há fidelidade nem multa.",
  },
];

/**
 * Home do site institucional. Narrativa: Hero, Manifesto, Funcionalidades,
 * Como funciona, Por que a Zyma, Confiança, FAQ e CTA final.
 *
 * Regras de copy (Épico 17): 2ª pessoa, frases curtas, zero travessão,
 * linguagem neutra de gênero e NADA inventado (sem número de clientes,
 * depoimento ou métrica). Preço só via PLANS de @repo/contracts.
 */
export default function LandingPage() {
  return (
    <div id="topo" className="flex min-h-dvh flex-col bg-bg text-text">
      <SiteHeader />

      <main className="flex-1">
        {/* ── Hero ─────────────────────────────────────────────────────── */}
        <section className="relative overflow-hidden">
          <HeroDepth>
          <HeroBackdrop />
          <div className="relative mx-auto grid w-full max-w-6xl items-center gap-14 px-4 pb-20 pt-14 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16 lg:pt-20">
            <div>
              <p className="text-overline uppercase text-primary">
                Prontuário com IA para consultório
              </p>

              <h1 className="mt-5 text-balance text-hero text-text">
                Você atende. A Zyma escreve.
              </h1>

              <p className="mt-6 max-w-[52ch] text-pretty text-body-lg text-text-2">
                A consulta é gravada, transcrita e vira prontuário estruturado,
                com receita e atestado prontos. Você revisa, edita e aprova. O
                áudio é descartado depois do processamento.
              </p>

              <div className="mt-8 flex flex-wrap gap-3">
                <a
                  href={SIGNUP_URL}
                  className="rounded-sm bg-primary px-6 py-3 font-semibold text-on-primary shadow-soft transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                >
                  Testar 14 dias grátis
                </a>
                <Link
                  href="/planos"
                  className="rounded-sm border border-primary px-6 py-3 font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                >
                  Ver planos e preços
                </Link>
              </div>

              <ul className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-2 text-small text-muted">
                <li className="inline-flex items-center gap-1.5">
                  <PenLine
                    aria-hidden
                    className="size-4 shrink-0 text-primary"
                    strokeWidth={1.75}
                  />
                  Você é o autor do registro
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <MicOff
                    aria-hidden
                    className="size-4 shrink-0 text-primary"
                    strokeWidth={1.75}
                  />
                  O áudio é descartado
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <ShieldCheck
                    aria-hidden
                    className="size-4 shrink-0 text-primary"
                    strokeWidth={1.75}
                  />
                  Sem fidelidade
                </li>
              </ul>
            </div>

            <div className="pb-6 [perspective:1200px] sm:pb-8">
              {/* Tilt de no maximo ~2.5 graus: profundidade que se sente sem
                  distorcer a leitura do mock. Amortecido pelo HeroDepth. */}
              <div
                style={{
                  transform:
                    "rotateY(calc(var(--mx, 0) * 5deg)) rotateX(calc(var(--my, 0) * -5deg)) translate3d(calc(var(--mx, 0) * -10px), calc(var(--my, 0) * -10px), 0)",
                  transformStyle: "preserve-3d",
                }}
              >
                <ProductPreview />
              </div>
            </div>
          </div>
          </HeroDepth>
        </section>

        {/* ── Manifesto ────────────────────────────────────────────────── */}
        <section
          aria-labelledby="manifesto-titulo"
          className="border-t border-border bg-surface"
        >
          <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
            <Reveal className="mx-auto max-w-3xl text-center">
              <p className="text-overline uppercase text-primary">
                Por que existimos
              </p>
              <h2
                id="manifesto-titulo"
                className="mt-4 text-balance text-section text-text"
              >
                A consulta virou uma disputa entre a tela e a pessoa.
              </h2>
              <p className="mt-6 text-pretty text-body-lg text-text-2">
                Cada minuto de papelada é atenção que sai de quem está na sua
                frente. E o dia não acaba na última consulta: acaba quando os
                registros ficam em dia. A Zyma documenta a consulta enquanto ela
                acontece e devolve esse tempo.{" "}
                <strong className="font-semibold text-primary">
                  Você revisa, edita e aprova: o registro continua sendo seu.
                </strong>{" "}
                O atendimento volta a ser um encontro.
              </p>
            </Reveal>
          </div>
        </section>

        {/* ── Funcionalidades ──────────────────────────────────────────── */}
        <section
          id="funcionalidades"
          aria-labelledby="funcionalidades-titulo"
          className="border-t border-border"
        >
          <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
            <Reveal>
              <SectionHeading
                id="funcionalidades-titulo"
                eyebrow="O que a Zyma faz"
                title="Não é só transcrição."
                sub="Do agendamento ao documento na mão do paciente, o consultório inteiro num fluxo só."
              />
            </Reveal>

            <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((item, i) => (
                <Reveal key={item.title} index={i % 3}>
                  <div className="h-full rounded-lg border border-border bg-surface p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-soft">
                    <span className="inline-flex size-11 items-center justify-center rounded-md bg-sec-container text-on-sec-container">
                      <item.icon aria-hidden className="size-5" strokeWidth={1.5} />
                    </span>
                    <h3 className="mt-4 text-h3 text-text">{item.title}</h3>
                    <p className="mt-2 text-body text-text-2">{item.text}</p>
                  </div>
                </Reveal>
              ))}
            </div>

            <Reveal index={1}>
              <p className="mx-auto mt-8 max-w-2xl text-center text-small text-muted">
                A Zyma é feita para consultório e clínica pequena. Ambiente
                hospitalar, faturamento TISS e controle de estoque estão fora do
                escopo.
              </p>
            </Reveal>
          </div>
        </section>

        {/* ── Como funciona ────────────────────────────────────────────── */}
        <section
          id="como-funciona"
          aria-labelledby="como-funciona-titulo"
          className="border-t border-border bg-surface"
        >
          <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
            <Reveal>
              <SectionHeading
                id="como-funciona-titulo"
                eyebrow="Passo a passo"
                title="Três passos, e acabou."
                sub="Sem mudar a sua forma de atender. Você fala com o paciente, como sempre falou."
              />
            </Reveal>

            <ol className="mt-12 grid gap-6 md:grid-cols-3">
              {STEPS.map((step, i) => (
                <li key={step.title}>
                  <Reveal index={i} className="h-full">
                    <div className="h-full rounded-lg border border-border bg-bg p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-soft">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex size-11 items-center justify-center rounded-md bg-sec-container text-on-sec-container">
                          <step.icon aria-hidden className="size-5" strokeWidth={1.5} />
                        </span>
                        <span className="text-overline uppercase text-muted">
                          0{i + 1}
                        </span>
                      </div>
                      <h3 className="mt-5 text-h3 text-text">{step.title}</h3>
                      <p className="mt-2 text-body text-text-2">{step.text}</p>
                    </div>
                  </Reveal>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ── Por que a Zyma ───────────────────────────────────────────── */}
        <section
          id="por-que"
          aria-labelledby="por-que-titulo"
          className="border-t border-border"
        >
          <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
            <Reveal>
              <SectionHeading
                id="por-que-titulo"
                eyebrow="Diferenciais"
                title="Por que a Zyma."
                sub="Existe muita ferramenta que transcreve. Poucas assumem que quem responde pelo registro é você."
              />
            </Reveal>

            <div className="mt-12 grid gap-6 sm:grid-cols-2">
              {REASONS.map((reason, i) => (
                <Reveal key={reason.title} index={i % 2}>
                  <div className="flex h-full gap-4 rounded-lg border border-border bg-surface p-6 transition-all duration-200 hover:border-primary/35 hover:shadow-soft">
                    <span className="mt-0.5 inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                      <reason.icon aria-hidden className="size-5" strokeWidth={1.5} />
                    </span>
                    <div>
                      <h3 className="text-h3 text-text">{reason.title}</h3>
                      <p className="mt-1.5 text-body text-text-2">{reason.text}</p>
                    </div>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* ── Confiança ────────────────────────────────────────────────── */}
        <section
          id="confianca"
          aria-labelledby="confianca-titulo"
          className="border-t border-border bg-surface"
        >
          <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
            <Reveal>
              <SectionHeading
                id="confianca-titulo"
                eyebrow="Segurança e conformidade"
                title="Feita para a responsabilidade de quem cuida."
                sub="Prontuário é dado sensível. A Zyma guarda o mínimo necessário e mostra tudo o que faz."
              />
            </Reveal>

            <div className="mt-12 grid gap-6 sm:grid-cols-2">
              {TRUST.map((pillar, i) => (
                <Reveal key={pillar.title} index={i % 2}>
                  <div className="h-full rounded-md border border-border border-l-4 border-l-primary bg-bg p-6">
                    <span className="inline-flex size-10 items-center justify-center rounded-md bg-sec-container text-on-sec-container">
                      <pillar.icon aria-hidden className="size-5" strokeWidth={1.5} />
                    </span>
                    <h3 className="mt-4 text-h3 text-text">{pillar.title}</h3>
                    <p className="mt-2 text-body text-text-2">{pillar.text}</p>
                  </div>
                </Reveal>
              ))}
            </div>

            <Reveal index={1}>
              <p className="mt-8 text-center text-small text-muted">
                Detalhes de tratamento de dados, base legal e direitos do titular
                estão na{" "}
                <Link
                  href="/privacidade"
                  className="rounded-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                >
                  Política de Privacidade
                </Link>
                .
              </p>
            </Reveal>

            {/*
              PENDENTE (prova social): quando houver consultório usando a Zyma e
              autorização por escrito, entra aqui uma faixa de depoimentos com
              nome, especialidade e cidade. Formato pronto: grade de 3 cards
              (citação, autor, contexto), mesmo padrão visual dos cards acima.
              NÃO publicar nada antes de existir cliente real e autorização:
              número de clientes, logo e métrica de resultado seguem proibidos.
            */}
          </div>
        </section>

        {/* ── FAQ ──────────────────────────────────────────────────────── */}
        <section id="faq" aria-labelledby="faq-titulo" className="border-t border-border">
          <div className="mx-auto w-full max-w-3xl px-4 py-20 sm:px-6">
            <Reveal>
              <SectionHeading
                id="faq-titulo"
                eyebrow="Dúvidas"
                title="Perguntas que sempre chegam."
              />
            </Reveal>

            <div className="mt-10 flex flex-col gap-3">
              {FAQ.map((item, i) => (
                <Reveal key={item.q} index={Math.min(i, 3)}>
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

        {/* ── CTA final (com os planos) ────────────────────────────────── */}
        <section
          id="planos"
          aria-labelledby="cta-final-titulo"
          className="border-t border-border bg-surface"
        >
          <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
            <Reveal>
              <SectionHeading
                id="cta-final-titulo"
                eyebrow="Comece agora"
                title="Volte a olhar nos olhos de quem você atende."
                sub="Teste 14 dias em qualquer plano. O cartão é pedido no checkout e a primeira cobrança só acontece quando o teste termina."
              />
            </Reveal>

            {/* Preços SEMPRE de PLANS (@repo/contracts) e link com plano
                pré-selecionado, que atravessa signup, onboarding e cobrança. */}
            <div className="mt-12 grid gap-4 sm:grid-cols-3">
              {PLAN_IDS.map((planId, i) => {
                const plan = PLANS[planId];
                const featured = planId === "CLINICA";

                return (
                  <Reveal key={planId} index={i}>
                    <a
                      href={signupWithPlanUrl(planId, "month")}
                      className={
                        "flex h-full flex-col rounded-lg border bg-bg p-6 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-soft focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring " +
                        (featured
                          ? "border-primary shadow-soft"
                          : "border-border hover:border-primary/35")
                      }
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-h3 text-text">{plan.name}</span>
                        {featured ? (
                          <span className="rounded-full bg-sec-container px-2.5 py-0.5 text-overline normal-case text-on-sec-container">
                            Mais escolhido
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-3 block">
                        <span className="text-h1 text-text">
                          {formatBRL(plan.monthlyCents)}
                        </span>
                        <span className="text-small text-text-2">/mês</span>
                      </span>
                      <span className="mt-1 block text-small text-text-2">
                        {plan.includedDoctors === 1
                          ? "1 profissional de saúde"
                          : `até ${plan.includedDoctors} profissionais de saúde`}
                      </span>
                      <span className="mt-4 text-label text-primary">
                        Começar com o {plan.name}
                      </span>
                    </a>
                  </Reveal>
                );
              })}
            </div>

            <Reveal index={1}>
              <div className="mt-10 flex flex-col items-center gap-4">
                <a
                  href={SIGNUP_URL}
                  className="rounded-sm bg-primary px-6 py-3 font-semibold text-on-primary shadow-soft transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                >
                  Testar 14 dias grátis
                </a>
                <p className="text-small text-muted">
                  No plano anual, você paga 10 meses e usa 12. Sem fidelidade,
                  cancele quando quiser.
                </p>
                <Link
                  href="/planos"
                  className="rounded-sm text-label text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                >
                  Comparar os planos em detalhe
                </Link>
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
