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
import { getSitePricing } from "@/lib/plan-pricing";
import { FaqJsonLd, HomeJsonLd } from "@/components/json-ld";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

const FEATURES = [
  {
    icon: NotebookPen,
    title: "Prontuário sem digitar",
    text: "A conversa vira rascunho em queixa, história e conduta.",
  },
  {
    icon: FileText,
    title: "Receita e atestado em PDF",
    text: "Saem da própria consulta, com a sua identificação profissional.",
  },
  {
    icon: CalendarDays,
    title: "Agenda que cabe no seu dia",
    text: "Dia, semana e mês. Arraste para reagendar.",
  },
  {
    icon: Users,
    title: "Pacientes organizados",
    text: "Cadastro, histórico e etapas num lugar só. Importe por planilha.",
  },
  {
    icon: Lock,
    title: "Compartilhamento seguro",
    text: "Link com segundo fator, prazo de validade e registro de acesso.",
  },
  {
    icon: ShieldCheck,
    title: "Equipe com papéis",
    text: "Cada pessoa enxerga só o que precisa enxergar.",
  },
];

const STEPS = [
  {
    icon: Mic,
    title: "Você atende falando",
    text: "Com o consentimento do paciente registrado, a Zyma escuta. O celular vira microfone por QR code.",
  },
  {
    icon: FileCheck2,
    title: "A Zyma estrutura",
    text: "Em segundos, a conversa vira prontuário, receita e atestado.",
  },
  {
    icon: CheckCheck,
    title: "Você revisa e aprova",
    text: "Edite qualquer trecho. Só vira registro quando você aprova.",
  },
];

const REASONS = [
  {
    icon: PenLine,
    title: "Você é o autor",
    text: "A IA rascunha, você decide. Nada entra no prontuário sem a sua aprovação.",
  },
  {
    icon: MicOff,
    title: "O áudio é descartado",
    text: "A gravação existe só para gerar o texto. Depois disso, ela some.",
  },
  {
    icon: LayoutGrid,
    title: "Não é só transcrição",
    text: "Agenda, pacientes, documentos e prontuário no mesmo fluxo.",
  },
  {
    icon: MapPin,
    title: "Feita para o Brasil",
    text: "Português clínico de verdade, com LGPD e o CFM no centro.",
  },
  {
    icon: Wallet,
    title: "Preço de consultório",
    text: "Para quem atende sozinho ou em clínica pequena. Sem contrato de hospital.",
  },
  {
    icon: PlugZap,
    title: "Você começa hoje",
    text: "Cadastro e uso no mesmo dia. Sem implantação, sem equipe de TI.",
  },
];

const TRUST = [
  {
    icon: Trash2,
    title: "O áudio é descartado",
    text: "Assim que o texto é gerado, a gravação é apagada.",
  },
  {
    icon: FileCheck2,
    title: "A autoria é sempre sua",
    text: "A Zyma nunca aprova nada sozinha. O registro segue a Resolução CFM 2.381/2024.",
  },
  {
    icon: Lock,
    title: "Dados isolados por clínica",
    text: "Cada clínica fica separada no banco, com trilha de auditoria.",
  },
  {
    icon: ShieldCheck,
    title: "Consentimento registrado",
    text: "O paciente consente antes da consulta, e isso fica anexado ao atendimento.",
  },
];

const FAQ = [
  {
    q: "A IA decide alguma coisa por mim?",
    a: "Não. Ela entrega um rascunho e você revisa linha a linha. Nada vira registro sem a sua aprovação, e o texto aprovado fica imutável e auditável.",
  },
  {
    q: "O que acontece com o áudio da consulta?",
    a: "É descartado depois do processamento. A gravação serve só para gerar o texto. Fica o prontuário que você aprovou, não a voz do seu paciente.",
  },
  {
    q: "Preciso de certificado digital para começar?",
    a: "Não. Os PDFs saem com a sua identificação profissional (nome e registro no conselho). A assinatura ICP-Brasil está a caminho.",
  },
  {
    q: "Funciona no celular?",
    a: "Sim. E por QR code ele vira o microfone da consulta, sem instalar aplicativo.",
  },
  {
    q: "Consigo trazer minha base de pacientes?",
    a: "Sim, por planilha (CSV ou Excel), com correção de erros linha a linha antes de confirmar.",
  },
  {
    q: "E se eu não gostar?",
    a: "São 14 dias de teste. O cartão é pedido no checkout, mas a primeira cobrança só acontece quando o teste termina. Sem fidelidade nem multa.",
  },
];

/**
 * Home do site institucional. Narrativa: Hero, Manifesto, Funcionalidades,
 * Como funciona, Por que a Zyma, Confiança, FAQ e CTA final.
 *
 * Regras de copy (Épico 17): 2ª pessoa, frases curtas, zero travessão,
 * linguagem neutra de gênero e NADA inventado (sem número de clientes,
 * depoimento ou métrica). Preço (D9.3): do banco via `getSitePricing()` (rota
 * pública do web), com fallback para PLANS se a rota cair — nunca quebra a home.
 */
export default async function LandingPage() {
  // Mesma fonte para o card de preço e o JSON-LD da home (não divergem).
  const { plans: pricing } = await getSitePricing();

  return (
    <div id="topo" className="flex min-h-dvh flex-col bg-bg text-text">
      <SiteHeader />

      <main id="conteudo" tabIndex={-1} className="flex-1">
        {/* Dados estruturados: FAQ vem do MESMO array renderizado abaixo, para
            o que o Google lê nunca divergir do que a pessoa vê. */}
        <HomeJsonLd pricing={pricing} />
        <FaqJsonLd itens={FAQ} />
        {/* ── Hero ─────────────────────────────────────────────────────── */}
        <section className="relative overflow-hidden">
          <HeroDepth>
          <HeroBackdrop />
          {/*
            Alinhamento (Épico 19, Bloco 3): CENTRALIZADO no celular, à
            esquerda a partir de lg. Decisão consciente, não herança: até aqui
            o hero era sempre à esquerda enquanto toda seção abaixo dele era
            centralizada, e no telefone (coluna única) essa mistura lia como
            desalinho. De lg pra cima o hero vira duas colunas e a coluna de
            texto volta a ser à esquerda, que é onde alinhar à esquerda ajuda.
          */}
          <div className="relative mx-auto grid w-full max-w-6xl items-center gap-14 px-4 pb-20 pt-14 text-center sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16 lg:pt-20 lg:text-left">
            <div>
              <p className="text-overline uppercase text-primary">
                Prontuário com IA para consultório
              </p>

              <h1 className="mt-5 text-balance text-hero text-text">
                Você atende. A Zyma escreve.
              </h1>

              <p className="mx-auto mt-5 max-w-[52ch] text-pretty text-lead text-text-2 lg:mx-0">
                A consulta vira prontuário estruturado, com receita e atestado
                prontos para entregar.
              </p>

              {/* No celular os dois CTAs ocupam a largura toda e ficam do mesmo
                  tamanho: botão de largura parcial alinhado à esquerda era o
                  que mais destoava na revisão do aparelho. */}
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center lg:justify-start">
                <a
                  href={SIGNUP_URL}
                  className="inline-flex min-h-11 items-center justify-center rounded-sm bg-primary px-6 py-3 font-semibold text-on-primary shadow-soft transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                >
                  Testar 14 dias grátis
                </a>
                <Link
                  href="/planos"
                  className="inline-flex min-h-11 items-center justify-center rounded-sm border border-primary px-6 py-3 font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                >
                  Ver planos e preços
                </Link>
              </div>

              {/* Três selos em coluna no celular. Em linha eles quebravam 2+1,
                  que é o desequilíbrio apontado na revisão; empilhados viram
                  uma lista de garantias, que é o que eles são. */}
              <ul className="mt-7 flex flex-col items-center gap-2 text-small text-muted sm:flex-row sm:flex-wrap sm:justify-center sm:gap-x-6 lg:justify-start">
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
              <p className="mt-6 text-pretty text-lead text-text-2">
                Cada minuto de papelada é atenção que sai de quem está na sua
                frente. A Zyma documenta a consulta enquanto ela acontece.{" "}
                <strong className="font-semibold text-primary">
                  Você revisa, edita e aprova: o registro continua sendo seu.
                </strong>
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
                sub="Do agendamento ao documento na mão do paciente, num fluxo só."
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
                Feita para consultório e clínica pequena. Ambiente hospitalar,
                faturamento TISS e controle de estoque estão fora do escopo.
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
                sub="Sem mudar a sua forma de atender."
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
                sub="Muita ferramenta transcreve. Poucas assumem que quem responde pelo registro é você."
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
                sub="Prontuário é dado sensível. Guardamos o mínimo e mostramos tudo o que fazemos."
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
                sub="14 dias em qualquer plano. A primeira cobrança só acontece quando o teste termina."
              />
            </Reveal>

            {/* Preço vem de `pricing` (D9.3: banco via getSitePricing, fallback
                PLANS); nome/capacidade seguem de PLANS. Link com plano
                pré-selecionado atravessa signup, onboarding e cobrança. */}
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
                          {formatBRL(pricing[planId].monthlyCents)}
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
                  className="inline-flex min-h-11 w-full items-center justify-center rounded-sm bg-primary px-6 py-3 font-semibold text-on-primary shadow-soft transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring sm:w-auto"
                >
                  Testar 14 dias grátis
                </a>
                <p className="text-center text-small text-muted">
                  No anual, você paga 10 meses e usa 12. Sem fidelidade.
                </p>
                <Link
                  href="/planos"
                  className="inline-flex min-h-11 items-center rounded-sm px-2 text-label text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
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
