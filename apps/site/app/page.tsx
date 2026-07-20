import {
  CalendarDays,
  FileCheck2,
  FileText,
  Lock,
  Mic,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { MolecularBackdrop, ZymaLogo } from "@repo/ui/brand";
import { SiteHeader } from "@/components/site-header";
import { Pricing } from "@/components/pricing";
import { LOGIN_URL, PRIVACY_URL, SIGNUP_URL } from "@/lib/app-url";

/**
 * Landing Zyma (Épico 3) — estática (SSG), copy pt-BR, tom sóbrio-humano.
 * Preços vêm de PLANS via <Pricing/>; CTAs apontam para o app (NEXT_PUBLIC_APP_URL).
 */
export default function LandingPage() {
  return (
    <div id="topo" className="flex min-h-dvh flex-col bg-bg text-text">
      <SiteHeader />

      <main className="flex-1">
        {/* ── Hero ─────────────────────────────────────────────────────── */}
        <section className="relative overflow-hidden">
          <div aria-hidden className="absolute inset-0 text-primary">
            <MolecularBackdrop subtle />
          </div>
          <div className="relative mx-auto flex w-full max-w-6xl flex-col items-center gap-6 px-4 pb-20 pt-16 text-center sm:px-6 md:pt-24">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
              Prontuário eletrônico com IA
            </p>
            <h1 className="max-w-3xl text-balance text-4xl font-extrabold leading-[1.05] tracking-tight md:text-6xl">
              Menos tela, mais paciente.
            </h1>
            <p className="max-w-2xl text-balance text-lg leading-relaxed text-text-2">
              A Zyma escuta a consulta, escreve o prontuário e emite receitas e
              atestados prontos para assinar — você só revisa e aprova.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <a
                href={SIGNUP_URL}
                className="rounded-sm bg-primary px-6 py-3 font-semibold text-on-primary transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                Começar teste grátis de 14 dias
              </a>
              <a
                href="#planos"
                className="rounded-sm border border-primary px-6 py-3 font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                Ver planos
              </a>
            </div>
            <p className="text-sm text-muted">Sem fidelidade · Cancele quando quiser</p>

            {/* Mock estilizado do app (sem screenshot — HTML puro). */}
            <div
              aria-hidden
              className="mt-8 w-full max-w-3xl rounded-xl border border-border bg-surface p-4 text-left shadow-lg shadow-primary/5"
            >
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full bg-mint" />
                  <p className="text-sm font-semibold">Consulta em andamento — Maria S.</p>
                </div>
                <span className="rounded-full bg-sec-container px-2.5 py-0.5 text-xs font-bold text-on-sec-container">
                  Gravando
                </span>
              </div>
              <div className="grid gap-4 pt-4 md:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                    Transcrição ao vivo
                  </p>
                  <div className="flex flex-col gap-1.5 text-sm text-text-2">
                    <p>“…a dor começou há três dias, depois do treino…”</p>
                    <p>“…sem febre, sem irradiação para o braço…”</p>
                    <p className="text-muted">…</p>
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                    Prontuário estruturado
                  </p>
                  <div className="flex flex-col gap-1.5">
                    {["Queixa principal", "História da doença atual", "Conduta"].map(
                      (campo) => (
                        <div
                          key={campo}
                          className="rounded-md border border-border bg-surface-2 px-3 py-2 text-sm"
                        >
                          <span className="font-semibold">{campo}</span>
                          <span className="text-text-2"> — preenchido pela IA</span>
                        </div>
                      ),
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Como funciona ────────────────────────────────────────────── */}
        <section
          id="como-funciona"
          aria-labelledby="como-funciona-titulo"
          className="border-t border-border bg-surface"
        >
          <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 md:py-20">
            <h2
              id="como-funciona-titulo"
              className="text-center text-3xl font-bold tracking-tight md:text-4xl"
            >
              Como funciona
            </h2>
            <div className="mt-10 grid gap-5 md:grid-cols-3">
              {[
                {
                  icon: Mic,
                  passo: "1",
                  title: "Atenda falando",
                  text: "Com o consentimento do paciente registrado, a consulta é transcrita em tempo real — o celular vira o microfone via QR, sem instalar nada.",
                },
                {
                  icon: FileCheck2,
                  passo: "2",
                  title: "Revise e aprove",
                  text: "A IA estrutura a conversa em prontuário (SOAP adaptado). Você edita o que quiser e aprova — o médico é o autor, sempre.",
                },
                {
                  icon: FileText,
                  passo: "3",
                  title: "Documentos na mão",
                  text: "Receitas, atestados e pedidos de exame saem em PDF na hora, com compartilhamento seguro para o paciente.",
                },
              ].map((item) => (
                <div
                  key={item.passo}
                  className="flex flex-col gap-3 rounded-xl border border-border bg-bg p-6"
                >
                  <span className="inline-flex size-11 items-center justify-center rounded-full bg-sec-container text-on-sec-container">
                    <item.icon aria-hidden className="size-5" strokeWidth={1.5} />
                  </span>
                  <p className="text-xs font-bold uppercase tracking-wide text-muted">
                    Passo {item.passo}
                  </p>
                  <h3 className="text-lg font-bold">{item.title}</h3>
                  <p className="text-sm leading-relaxed text-text-2">{item.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Funcionalidades ──────────────────────────────────────────── */}
        <section
          id="funcionalidades"
          aria-labelledby="funcionalidades-titulo"
          className="border-t border-border"
        >
          <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 md:py-20">
            <h2
              id="funcionalidades-titulo"
              className="text-center text-3xl font-bold tracking-tight md:text-4xl"
            >
              Tudo que o consultório precisa
            </h2>
            <p className="mx-auto mt-3 max-w-2xl text-center text-text-2">
              Da agenda ao documento assinado — num fluxo só, pensado com médicos.
            </p>
            <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  icon: CalendarDays,
                  title: "Agenda inteligente",
                  text: "Dia, semana e mês com arrastar para reagendar e feed privado para seu calendário.",
                },
                {
                  icon: Users,
                  title: "Pacientes em kanban",
                  text: "Acompanhe estágios do cuidado e importe sua base por planilha (CSV/Excel).",
                },
                {
                  icon: Sparkles,
                  title: "Prontuário por voz",
                  text: "Transcrição e estruturação automáticas; edição livre antes de aprovar.",
                },
                {
                  icon: FileText,
                  title: "Documentos",
                  text: "Receita, atestado e pedido de exame em PDF (CFM 2.381/2024). Assinatura ICP-Brasil em breve.",
                },
                {
                  icon: Lock,
                  title: "Compartilhamento LGPD",
                  text: "Link seguro para o paciente com 2º fator, expiração e trilha de acesso.",
                },
                {
                  icon: ShieldCheck,
                  title: "Equipe e papéis",
                  text: "Consultório ou clínica: médicos, secretárias e gestão veem só o que precisam.",
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-6"
                >
                  <item.icon aria-hidden className="size-5 text-primary" strokeWidth={1.5} />
                  <h3 className="font-bold">{item.title}</h3>
                  <p className="text-sm leading-relaxed text-text-2">{item.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Confiança ────────────────────────────────────────────────── */}
        <section
          aria-labelledby="confianca-titulo"
          className="border-t border-border bg-primary text-on-primary dark:bg-surface dark:text-text"
        >
          <div className="relative mx-auto w-full max-w-6xl overflow-hidden px-4 py-14 sm:px-6">
            <div aria-hidden className="absolute inset-0 text-on-primary opacity-60 dark:text-primary">
              <MolecularBackdrop subtle />
            </div>
            <h2 id="confianca-titulo" className="relative text-center text-2xl font-bold md:text-3xl">
              Feita para a responsabilidade de quem cuida
            </h2>
            <ul className="relative mx-auto mt-8 grid max-w-4xl gap-4 text-sm sm:grid-cols-2">
              {[
                {
                  icon: Trash2,
                  text: "O áudio da consulta é descartado após a transcrição — não fica armazenado.",
                },
                {
                  icon: Lock,
                  text: "Dados isolados por clínica e criptografados. LGPD by design.",
                },
                {
                  icon: FileCheck2,
                  text: "O médico é o autor: a IA nunca aprova nada sozinha.",
                },
                {
                  icon: ShieldCheck,
                  text: "Registro clínico conforme CFM 2.381/2024 — feita com médicos.",
                },
              ].map((item) => (
                <li key={item.text} className="flex items-start gap-3 rounded-lg border border-current/15 bg-current/5 p-4">
                  <item.icon aria-hidden className="mt-0.5 size-5 shrink-0" strokeWidth={1.5} />
                  <span className="leading-relaxed opacity-95">{item.text}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── Planos ───────────────────────────────────────────────────── */}
        <section id="planos" aria-labelledby="planos-titulo" className="border-t border-border">
          <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 md:py-20">
            <h2
              id="planos-titulo"
              className="text-center text-3xl font-bold tracking-tight md:text-4xl"
            >
              Planos simples, sem surpresa
            </h2>
            <p className="mx-auto mt-3 max-w-2xl text-center text-text-2">
              Teste grátis de 14 dias em qualquer plano — o cartão é pedido no
              checkout e a primeira cobrança só acontece quando o teste termina.
              Secretárias não pagam.
            </p>

            <div className="mx-auto mt-6 max-w-2xl rounded-lg border border-primary/30 bg-sec-container/30 p-4 text-center text-sm">
              <p>
                <span className="font-bold">Oferta de fundador:</span> quem veio da
                lista de espera usa o cupom{" "}
                <code className="rounded bg-surface px-1.5 py-0.5 font-mono font-bold">
                  FUNDADOR
                </code>{" "}
                no checkout — 50% de desconto por 3 meses, em qualquer plano.
              </p>
            </div>

            <div className="mt-10">
              <Pricing />
            </div>
          </div>
        </section>

        {/* ── FAQ ──────────────────────────────────────────────────────── */}
        <section id="faq" aria-labelledby="faq-titulo" className="border-t border-border bg-surface">
          <div className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6 md:py-20">
            <h2
              id="faq-titulo"
              className="text-center text-3xl font-bold tracking-tight md:text-4xl"
            >
              Perguntas frequentes
            </h2>
            <div className="mt-8 flex flex-col gap-3">
              {[
                {
                  q: "Preciso de certificado digital?",
                  a: "Não para começar: os documentos saem em PDF com identificação do médico (nome e CRM). A assinatura digital ICP-Brasil (validável no ITI) está chegando — você conectará seu certificado em nuvem, como o Bird ID, direto na Zyma.",
                },
                {
                  q: "Como ficam meus dados e os dos pacientes?",
                  a: "Cada clínica é isolada no banco de dados (isolamento garantido também na camada do banco), o tráfego é criptografado e o áudio das consultas é descartado após a transcrição. O acesso do paciente a documentos exige um segundo fator e expira sozinho.",
                },
                {
                  q: "E se a IA errar?",
                  a: "Nada vai para o prontuário sem a sua aprovação. O rascunho estruturado é totalmente editável, marca o que você alterou e só vira registro definitivo — imutável e auditável — quando você aprova.",
                },
                {
                  q: "Funciona no celular?",
                  a: "Sim. O app é responsivo e o celular tem um papel especial: escaneando um QR, ele vira o microfone da consulta — melhor áudio, sem instalar aplicativo.",
                },
                {
                  q: "Como cancelo?",
                  a: "Direto no portal de assinatura, em Ajustes → Cobrança, sem falar com ninguém. Não há fidelidade nem multa; seus dados permanecem disponíveis para exportação.",
                },
                {
                  q: "Consigo migrar de outro sistema?",
                  a: "Sim — importe sua base de pacientes por planilha (CSV ou Excel) com pré-visualização e correção de erros linha a linha. Prontuários antigos podem ser anexados gradualmente ao histórico.",
                },
              ].map((item) => (
                <details
                  key={item.q}
                  className="group rounded-lg border border-border bg-bg p-4 open:border-primary/40"
                >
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
                  <p className="mt-3 text-sm leading-relaxed text-text-2">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ── CTA final ────────────────────────────────────────────────── */}
        <section aria-labelledby="cta-final" className="border-t border-border">
          <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-5 px-4 py-16 text-center sm:px-6 md:py-20">
            <h2 id="cta-final" className="max-w-2xl text-balance text-3xl font-bold tracking-tight md:text-4xl">
              Volte a olhar nos olhos do paciente.
            </h2>
            <a
              href={SIGNUP_URL}
              className="rounded-sm bg-primary px-6 py-3 font-semibold text-on-primary transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              Começar teste grátis de 14 dias
            </a>
            <p className="text-sm text-muted">Sem fidelidade · Cancele quando quiser</p>
          </div>
        </section>
      </main>

      {/* ── Footer ─────────────────────────────────────────────────────── */}
      <footer className="border-t border-border bg-surface">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-4 px-4 py-10 text-center sm:px-6 md:flex-row md:justify-between md:text-left">
          <div className="flex flex-col items-center gap-2 md:items-start">
            <ZymaLogo className="h-7 w-auto text-primary" title="Zyma" />
            <p className="text-xs text-muted">
              © 2026 Zyma. Menos tela, mais paciente.
            </p>
          </div>
          <nav aria-label="Rodapé" className="flex flex-wrap items-center justify-center gap-4 text-sm">
            <a
              href={PRIVACY_URL}
              className="rounded-sm font-semibold text-text-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              Privacidade
            </a>
            <a
              href={LOGIN_URL}
              className="rounded-sm font-semibold text-text-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              Entrar
            </a>
            <a
              href="mailto:contato@zyma.com.br"
              className="rounded-sm font-semibold text-text-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              contato@zyma.com.br
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
