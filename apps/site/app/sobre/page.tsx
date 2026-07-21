import type { Metadata } from "next";
import { FileCheck2, HeartHandshake, Lock, MicOff } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { HeroBackdrop } from "@/components/hero-backdrop";
import { Reveal } from "@/components/reveal";
import { SectionHeading } from "@/components/section-heading";
import { SIGNUP_URL } from "@/lib/app-url";

export const metadata: Metadata = {
  title: "Sobre a Zyma | Zyma",
  description:
    "A Zyma existe para devolver tempo a quem atende. A consulta vira prontuário, receita e atestado, e a autoria continua sendo do profissional de saúde.",
  alternates: { canonical: "/sobre" },
};

const PRINCIPLES = [
  {
    icon: FileCheck2,
    title: "Você é o autor",
    text: "A IA rascunha, você decide. Nada entra no prontuário sem a sua revisão, e o registro aprovado fica imutável e auditável.",
  },
  {
    icon: MicOff,
    title: "O áudio é descartado",
    text: "A gravação serve só para gerar o texto. Depois do processamento ela é apagada. Guardamos o mínimo necessário, não o máximo possível.",
  },
  {
    icon: Lock,
    title: "LGPD desde a base",
    text: "Cada clínica fica isolada no banco, o tráfego é criptografado e toda ação relevante deixa trilha de auditoria.",
  },
  {
    icon: HeartHandshake,
    title: "Feita com quem atende",
    text: "Cada fluxo nasce da rotina real de consultório. A prioridade é sempre o que rouba tempo de atendimento.",
  },
];

/**
 * Sobre. Regra dura: NADA inventado (sem história fictícia, número de
 * clientes, depoimento ou métrica). Só missão e princípios reais do produto.
 */
export default function SobrePage() {
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      <SiteHeader />

      <main className="flex-1">
        <section className="relative overflow-hidden">
          <HeroBackdrop />
          <div className="relative mx-auto w-full max-w-3xl px-4 pb-16 pt-16 sm:px-6 md:pt-20">
            <p className="text-overline uppercase text-primary">Sobre a Zyma</p>
            <h1 className="mt-5 text-balance text-hero text-text">
              Tempo é a parte mais cara da consulta.
            </h1>
            <p className="mt-6 text-pretty text-body-lg text-text-2">
              Boa parte do atendimento se perde olhando para um formulário. E o
              que sobra vira noite preenchendo prontuário atrasado. A Zyma nasceu
              para inverter isso: a conversa clínica vira registro estruturado,
              receita e atestado, enquanto você cuida da pessoa que está ali.
            </p>
            <p className="mt-4 text-pretty text-body-lg text-text-2">
              Não somos um gravador esperto. Somos o software do consultório:
              agenda, pacientes, prontuário e documentos no mesmo lugar, pensados
              para quem atende sozinho ou em clínica pequena no Brasil.
            </p>
            {/* TODO: história das pessoas fundadoras (aguardando conteúdo oficial). */}
          </div>
        </section>

        <section
          aria-labelledby="principios-titulo"
          className="border-t border-border bg-surface"
        >
          <div className="mx-auto w-full max-w-5xl px-4 py-20 sm:px-6">
            <Reveal>
              <SectionHeading
                id="principios-titulo"
                eyebrow="Nossos limites"
                title="Princípios que não negociamos."
                sub="São decisões de produto, não texto de marketing. Cada uma delas custa alguma coisa e vale a pena."
              />
            </Reveal>

            <div className="mt-12 grid gap-6 sm:grid-cols-2">
              {PRINCIPLES.map((item, i) => (
                <Reveal key={item.title} delay={(i % 2) * 0.07}>
                  <div className="h-full rounded-lg border border-border bg-bg p-6 transition-all duration-200 hover:border-primary/35 hover:shadow-soft">
                    <span className="inline-flex size-11 items-center justify-center rounded-md bg-sec-container text-on-sec-container">
                      <item.icon aria-hidden className="size-5" strokeWidth={1.5} />
                    </span>
                    <h3 className="mt-4 text-h3 text-text">{item.title}</h3>
                    <p className="mt-2 text-body text-text-2">{item.text}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="sobre-cta" className="border-t border-border">
          <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-5 px-4 py-20 text-center sm:px-6">
            <h2
              id="sobre-cta"
              className="max-w-2xl text-balance text-section text-text"
            >
              Sinta a diferença na sua próxima consulta.
            </h2>
            <a
              href={SIGNUP_URL}
              className="rounded-sm bg-primary px-6 py-3 font-semibold text-on-primary shadow-soft transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              Testar 14 dias grátis
            </a>
            <p className="text-small text-muted">
              Sem fidelidade. Cancele quando quiser.
            </p>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
