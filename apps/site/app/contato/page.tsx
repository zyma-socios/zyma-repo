import type { Metadata } from "next";
import { Mail, ShieldCheck } from "lucide-react";
import { CONTACT_EMAIL, PRIVACY_CONTACT_EMAIL } from "@repo/contracts";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Contato | Zyma",
  description:
    "Fale com a Zyma: dúvidas sobre o produto, planos e privacidade (LGPD). Respondemos em até 1 dia útil.",
  alternates: { canonical: "/contato" },
};

/** Contato v1 (Épico 10): e-mails diretos, sem formulário/backend por ora. */
export default function ContatoPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      <SiteHeader />

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-16 sm:px-6">
        <h1 className="text-4xl font-extrabold tracking-tight">Fale com a gente</h1>
        <p className="mt-3 max-w-xl text-lg text-text-2">
          Dúvidas sobre o produto, planos ou privacidade? Escreva para o canal
          certo e respondemos em até 1 dia útil.
        </p>

        <div className="mt-10 grid gap-5 sm:grid-cols-2">
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="group flex flex-col gap-2 rounded-xl border border-border bg-surface p-6 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            <Mail aria-hidden className="size-5 text-primary" strokeWidth={1.5} />
            <h2 className="font-bold">Produto e planos</h2>
            <p className="text-sm leading-relaxed text-text-2">
              Dúvidas de uso, planos, cobrança e parcerias.
            </p>
            <span className="mt-1 text-sm font-semibold text-primary underline-offset-4 group-hover:underline">
              {CONTACT_EMAIL}
            </span>
          </a>

          <a
            href={`mailto:${PRIVACY_CONTACT_EMAIL}`}
            className="group flex flex-col gap-2 rounded-xl border border-border bg-surface p-6 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            <ShieldCheck aria-hidden className="size-5 text-primary" strokeWidth={1.5} />
            <h2 className="font-bold">Privacidade (LGPD)</h2>
            <p className="text-sm leading-relaxed text-text-2">
              Direitos do titular, incidentes e encarregado de dados (DPO).
            </p>
            <span className="mt-1 text-sm font-semibold text-primary underline-offset-4 group-hover:underline">
              {PRIVACY_CONTACT_EMAIL}
            </span>
          </a>
        </div>

        <p className="mt-8 text-sm text-muted">
          Atendimento por e-mail em dias úteis. Ainda não temos telefone
          publicado.
          {/* TODO: formulário de contato com backend (v2). */}
        </p>
      </main>

      <SiteFooter />
    </div>
  );
}
