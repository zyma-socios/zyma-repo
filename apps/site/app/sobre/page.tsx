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
    text: "A IA rascunha, você decide. Nada entra no prontuário sem a sua revisão.",
  },
  {
    icon: MicOff,
    title: "O áudio é descartado",
    text: "Guardamos o mínimo necessário, não o máximo possível.",
  },
  {
    icon: Lock,
    title: "LGPD desde a base",
    text: "Cada clínica isolada no banco, tráfego criptografado e trilha de auditoria.",
  },
  {
    icon: HeartHandshake,
    title: "Feita com quem atende",
    text: "Cada fluxo nasce da rotina real de consultório.",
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

      <main id="conteudo" tabIndex={-1} className="flex-1">
        <section className="relative overflow-hidden">
          <HeroBackdrop />
          {/* Centralizado (Bloco 3): o hero da /planos já era, o da /sobre e o
              da /contato não. A mistura era a "falta de centralização" que o
              dono do produto viu no celular. */}
          <div className="relative mx-auto w-full max-w-3xl px-4 pb-16 pt-16 text-center sm:px-6 md:pt-20">
            <p className="text-overline uppercase text-primary">Sobre a Zyma</p>
            <h1 className="mt-5 text-balance text-hero text-text">
              Tempo é a parte mais cara da consulta.
            </h1>
            <p className="mt-5 text-pretty text-lead text-text-2">
              Boa parte do atendimento se perde olhando para um formulário. O que
              sobra vira noite preenchendo prontuário atrasado.
            </p>
            <p className="mt-4 text-pretty text-lead text-text-2">
              A Zyma existe para inverter isso: a conversa vira registro, receita
              e atestado enquanto você cuida da pessoa que está ali.
            </p>
            <p className="mt-4 text-pretty text-lead text-text-2">
              Não somos um gravador esperto. Somos o software do consultório,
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
                sub="São decisões de produto, não texto de marketing. Cada uma custa alguma coisa."
              />
            </Reveal>

            <div className="mt-12 grid gap-6 sm:grid-cols-2">
              {PRINCIPLES.map((item, i) => (
                <Reveal key={item.title} index={i % 2}>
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
              className="inline-flex min-h-11 w-full items-center justify-center rounded-sm bg-primary px-6 py-3 font-semibold text-on-primary shadow-soft transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring sm:w-auto"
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
