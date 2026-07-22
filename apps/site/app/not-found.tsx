import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { HeroBackdrop } from "@/components/hero-backdrop";

/** 404 do site: mensagem curta e caminhos de volta. */
export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      <SiteHeader />
      <main id="conteudo" tabIndex={-1} className="relative flex flex-1 items-center justify-center overflow-hidden px-4 py-24">
        <HeroBackdrop />
        <div className="relative flex max-w-md flex-col items-center gap-4 text-center">
          <p className="text-overline uppercase text-primary">Erro 404</p>
          <h1 className="text-balance text-section text-text">
            Esta página não existe.
          </h1>
          <p className="text-body text-text-2">
            O endereço pode ter mudado. Volte para o início ou veja os planos.
          </p>
          <div className="mt-2 flex flex-wrap justify-center gap-3">
            <Link
              href="/"
              className="rounded-sm bg-primary px-5 py-2.5 text-label text-on-primary shadow-soft transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              Ir para o início
            </Link>
            <Link
              href="/planos"
              className="rounded-sm border border-primary px-5 py-2.5 text-label text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              Ver planos
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
