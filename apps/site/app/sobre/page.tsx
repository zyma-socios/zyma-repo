import type { Metadata } from "next";
import { FileCheck2, HeartHandshake, Lock, Trash2 } from "lucide-react";
import { MolecularBackdrop } from "@repo/ui/brand";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { SIGNUP_URL } from "@/lib/app-url";

export const metadata: Metadata = {
  title: "Sobre a Zyma | Zyma",
  description:
    "A Zyma existe para devolver tempo de quem atende: a consulta vira prontuário, documentos e organização, com autoria sempre do profissional de saúde.",
  alternates: { canonical: "/sobre" },
};

/**
 * Sobre (Épico 10). Regra dura: NADA inventado (sem história fictícia,
 * números ou nomes). Missão + princípios reais do produto.
 */
export default function SobrePage() {
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      <SiteHeader />

      <main className="flex-1">
        <section className="relative overflow-hidden">
          <div aria-hidden className="absolute inset-0 text-primary">
            <MolecularBackdrop subtle />
          </div>
          <div className="relative mx-auto w-full max-w-3xl px-4 pb-14 pt-16 sm:px-6">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
              Sobre a Zyma
            </p>
            <h1 className="mt-3 text-balance text-4xl font-extrabold leading-[1.1] tracking-tight md:text-5xl">
              Menos tela, mais paciente.
            </h1>
            <p className="mt-5 text-lg leading-relaxed text-text-2">
              Boa parte da consulta se perde olhando para um formulário. A Zyma
              nasceu para inverter isso: a conversa clínica vira prontuário
              estruturado, receitas e atestados, e quem atende volta a olhar nos
              olhos de quem é atendido.
            </p>
            <p className="mt-4 text-lg leading-relaxed text-text-2">
              Somos uma plataforma de gestão clínica com IA feita com
              profissionais de saúde e para profissionais de saúde: cada fluxo
              foi desenhado a partir da rotina real de consultório.
            </p>
            {/* TODO: história dos fundadores (aguardando conteúdo oficial). */}
          </div>
        </section>

        <section aria-labelledby="principios-titulo" className="border-t border-border bg-surface">
          <div className="mx-auto w-full max-w-5xl px-4 py-14 sm:px-6">
            <h2 id="principios-titulo" className="text-center text-3xl font-bold tracking-tight">
              Princípios que não abrimos mão
            </h2>
            <div className="mt-9 grid gap-5 sm:grid-cols-2">
              {[
                {
                  icon: FileCheck2,
                  title: "A autoria é sempre do profissional",
                  text: "A IA rascunha, nunca decide: nada entra no prontuário sem revisão e aprovação humana. O registro aprovado é imutável e auditável.",
                },
                {
                  icon: Lock,
                  title: "LGPD by design",
                  text: "Dados isolados por clínica no banco de dados, criptografia no tráfego e trilha de auditoria em cada ação relevante.",
                },
                {
                  icon: Trash2,
                  title: "Áudio não é arquivo",
                  text: "A gravação da consulta existe só para gerar a transcrição. Depois disso, é descartada: não fica armazenada.",
                },
                {
                  icon: HeartHandshake,
                  title: "Feita com quem atende",
                  text: "Construímos com profissionais de saúde no dia a dia do consultório, priorizando o que tira tempo de atendimento.",
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="flex flex-col gap-2 rounded-xl border border-border bg-bg p-6"
                >
                  <item.icon aria-hidden className="size-5 text-primary" strokeWidth={1.5} />
                  <h3 className="font-bold">{item.title}</h3>
                  <p className="text-sm leading-relaxed text-text-2">{item.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="border-t border-border">
          <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-5 px-4 py-14 text-center sm:px-6">
            <h2 className="max-w-2xl text-balance text-3xl font-bold tracking-tight">
              Quer sentir isso na sua próxima consulta?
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
