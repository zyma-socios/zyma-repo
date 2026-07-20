import { ZymaLogo } from "@repo/ui/brand";
import { LOGIN_URL, SIGNUP_URL } from "@/lib/app-url";

/**
 * Header sticky da landing: âncoras + Entrar + CTA. Sem JS — o menu mobile é
 * só o CTA (as âncoras aparecem de md pra cima).
 */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-bg/85 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <a
          href="#topo"
          className="rounded-sm text-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          aria-label="Zyma — início da página"
        >
          <ZymaLogo className="h-8 w-auto" />
        </a>

        <nav aria-label="Seções" className="hidden items-center gap-6 md:flex">
          <a
            href="#como-funciona"
            className="rounded-sm text-sm font-semibold text-text-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            Como funciona
          </a>
          <a
            href="#funcionalidades"
            className="rounded-sm text-sm font-semibold text-text-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            Funcionalidades
          </a>
          <a
            href="#planos"
            className="rounded-sm text-sm font-semibold text-text-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            Planos
          </a>
          <a
            href="#faq"
            className="rounded-sm text-sm font-semibold text-text-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            FAQ
          </a>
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
