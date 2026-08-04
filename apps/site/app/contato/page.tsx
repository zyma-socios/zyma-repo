import type { Metadata } from "next";
import { Mail, ShieldCheck } from "lucide-react";
import { CONTACT_EMAIL, PRIVACY_CONTACT_EMAIL } from "@repo/contracts";
import {
  getContactFormSecret,
  signContactToken,
} from "@repo/contracts/contact-token";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { ContactForm } from "@/components/contact-form";
import { Reveal } from "@/components/reveal";

export const metadata: Metadata = {
  title: "Contato",
  description:
    "Fale com a Zyma sobre o produto, planos ou privacidade (LGPD). Respondemos por e-mail em até 1 dia útil.",
  alternates: { canonical: "/contato" },
};

/**
 * Render dinâmico por requisição (B45): o token anti-spam carimba o instante
 * do render, então NÃO pode ser estático — página cacheada no build serviria o
 * mesmo token velho a todo mundo, e toda mensagem real cairia em `expired`.
 */
export const dynamic = "force-dynamic";

const CHANNELS = [
  {
    icon: Mail,
    title: "Produto, planos e cobrança",
    text: "Dúvidas de uso, escolha de plano, faturas e parcerias.",
    email: CONTACT_EMAIL,
  },
  {
    icon: ShieldCheck,
    title: "Privacidade e LGPD",
    text: "Direitos do titular, incidentes e contato com o encarregado (DPO).",
    email: PRIVACY_CONTACT_EMAIL,
  },
];

/** Contato: formulário (Épico 19) mais os dois e-mails diretos. */
export default function ContatoPage() {
  // Token assinado no servidor (o segredo é server-only). O client component
  // apenas o carrega num campo hidden e o devolve no POST.
  const contactToken = signContactToken(Date.now(), getContactFormSecret());

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      <SiteHeader />

      <main id="conteudo" tabIndex={-1} className="mx-auto w-full max-w-3xl flex-1 px-4 py-16 sm:px-6 md:py-20">
        {/* Centralizado como /planos e /sobre: uma régua só de alinhamento. */}
        <div className="text-center">
          <p className="text-overline uppercase text-primary">Contato</p>
          <h1 className="mt-5 text-balance text-hero text-text">
            Fale com a gente.
          </h1>
          <p className="mt-5 text-pretty text-lead text-text-2">
            Respondemos por e-mail em até 1 dia útil.
          </p>
        </div>

        <div className="mt-10">
          <ContactForm token={contactToken} />
        </div>

        <h2 className="mt-14 text-center text-h3 text-text">
          Prefere escrever direto?
        </h2>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {CHANNELS.map((channel, i) => (
            <Reveal key={channel.email} index={i}>
              <a
                href={`mailto:${channel.email}`}
                className="group flex h-full flex-col rounded-lg border border-border bg-surface p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-soft focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <span className="inline-flex size-11 items-center justify-center rounded-md bg-sec-container text-on-sec-container">
                  <channel.icon aria-hidden className="size-5" strokeWidth={1.5} />
                </span>
                <p className="mt-4 text-label text-text">{channel.title}</p>
                <p className="mt-1.5 flex-1 text-small text-text-2">
                  {channel.text}
                </p>
                <span className="mt-3 break-words text-label text-primary underline-offset-4 group-hover:underline">
                  {channel.email}
                </span>
              </a>
            </Reveal>
          ))}
        </div>

        <p className="mt-8 text-center text-small text-muted">
          Ainda não publicamos telefone. Dúvida sobre uma consulta ou um
          paciente? Fale com o consultório: a Zyma não tem acesso clínico ao seu
          atendimento.
        </p>
      </main>

      <SiteFooter />
    </div>
  );
}
