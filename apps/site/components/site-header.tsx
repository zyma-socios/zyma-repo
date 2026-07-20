import Link from "next/link";
import { ZymaLogo } from "@repo/ui/brand";
import { LOGIN_URL, SIGNUP_URL } from "@/lib/app-url";

/**
 * Header sticky do site institucional: navegação real (páginas + âncora) +
 * Entrar + CTA. Sem JS: o menu mobile é o CTA (links aparecem de md pra cima).
 */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-bg/85 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href="/"
          className="rounded-sm text-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          aria-label="Zyma, página inicial"
        >
          <ZymaLogo className="h-8 w-auto" />
        </Link>

        <nav aria-label="Principal" className="hidden items-center gap-6 md:flex">
          <Link
            href="/#funcionalidades"
            className="rounded-sm text-sm font-semibold text-text-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            Funcionalidades
          </Link>
          <Link
            href="/planos"
            className="rounded-sm text-sm font-semibold text-text-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            Planos
          </Link>
          <Link
            href="/sobre"
            className="rounded-sm text-sm font-semibold text-text-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            Sobre
          </Link>
          <Link
            href="/contato"
            className="rounded-sm text-sm font-semibold text-text-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            Contato
          </Link>
        </nav>

        <div className="flex items-center gap-2">
          <a
            href={LOGIN_URL}
            className="hidden rounded-sm px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring sm:block"
          >
            Entrar
          </a>
          <a
            href={SIGNUP_URL}
            className="rounded-sm bg-primary px-4 py-2 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            Testar grátis
          </a>
        </div>
      </div>
    </header>
  );
}
