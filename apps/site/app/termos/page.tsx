import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { LegalDocument } from "@/components/legal-document";

export const metadata: Metadata = {
  title: "Termos de Uso e Consentimento | Zyma",
  description:
    "Termos de Uso e Consentimento da plataforma Zyma: cadastro e aceite eletrônico, responsabilidades, pagamentos, propriedade intelectual e foro.",
  alternates: { canonical: "/termos" },
};

/** Canônica dos Termos de Uso: mesmo instrumento da Política de Privacidade. */
export default function TermosPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      <SiteHeader />
      <LegalDocument title="Termos de Uso e Consentimento" />
      <SiteFooter />
    </div>
  );
}
