import type { Metadata } from "next";
import { Mail, ShieldCheck } from "lucide-react";
import { CONTACT_EMAIL, PRIVACY_CONTACT_EMAIL } from "@repo/contracts";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Reveal } from "@/components/reveal";

export const metadata: Metadata = {
  title: "Contato | Zyma",
  description:
    "Fale com a Zyma sobre o produto, planos ou privacidade (LGPD). Respondemos por e-mail em até 1 dia útil.",
  alternates: { canonical: "/contato" },
};

const CHANNELS = [
  {
    icon: Mail,
    title: "Produto, planos e cobrança",
    text: "Dúvidas de uso, escolha de plano, faturas e parcerias. Se você já é assinante, conte qual é a clínica.",
    email: CONTACT_EMAIL,
  },
  {
    icon: ShieldCheck,
    title: "Privacidade e LGPD",
    text: "Direitos do titular, incidentes e contato com o encarregado de dados (DPO).",
    email: PRIVACY_CONTACT_EMAIL,
  },
];

/** Contato: e-mails diretos, sem formulário nem backend por ora. */
export default function ContatoPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      <SiteHeader />

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-16 sm:px-6 md:py-20">
        <p className="text-overline uppercase text-primary">Contato</p>
        <h1 className="mt-5 text-balance text-hero text-text">
          Fale com a gente.
        </h1>
        <p className="mt-6 max-w-xl text-pretty text-body-lg text-text-2">
          Escolha o canal certo e escreva. Respondemos em até 1 dia útil, em dias
          úteis, por e-mail.
        </p>

        <div className="mt-12 grid gap-6 sm:grid-cols-2">
          {CHANNELS.map((channel, i) => (
            <Reveal key={channel.email} delay={i * 0.07}>
              <a
                href={`mailto:${channel.email}`}
                className="group flex h-full flex-col rounded-lg border border-border bg-surface p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-soft focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <span className="inline-flex size-11 items-center justify-center rounded-md bg-sec-container text-on-sec-container">
                  <channel.icon aria-hidden className="size-5" strokeWidth={1.5} />
                </span>
                <h2 className="mt-4 text-h3 text-text">{channel.title}</h2>
                <p className="mt-2 flex-1 text-body text-text-2">{channel.text}</p>
                <span className="mt-4 text-label text-primary underline-offset-4 group-hover:underline">
                  {channel.email}
                </span>
              </a>
            </Reveal>
          ))}
        </div>

        <p className="mt-10 text-small text-muted">
          Ainda não publicamos telefone. Se a sua dúvida é sobre uma consulta ou
          um paciente, fale com o consultório: a Zyma não tem acesso clínico ao
          seu atendimento.
          {/* TODO: formulário de contato com backend (v2). */}
        </p>
      </main>

      <SiteFooter />
    </div>
  );
}
