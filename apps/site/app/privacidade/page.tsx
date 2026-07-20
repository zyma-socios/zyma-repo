import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { LegalDocument } from "@/components/legal-document";

export const metadata: Metadata = {
  title: "Política de Privacidade | Zyma",
  description:
    "Como a Zyma trata dados pessoais e dados sensíveis de saúde (LGPD): bases legais, finalidades, retenção e direitos do titular.",
  alternates: { canonical: "/privacidade" },
};

/** Canônica da Política de Privacidade (Épico 10). */
export default function PrivacidadePage() {
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      <SiteHeader />
      <LegalDocument title="Política de Privacidade" />
      <SiteFooter />
    </div>
  );
}
