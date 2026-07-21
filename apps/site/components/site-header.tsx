import Link from "next/link";
import { ZymaLogo } from "@repo/ui/brand";
import { ThemeToggle } from "@repo/ui/theme";
import { LOGIN_URL, SIGNUP_URL } from "@/lib/app-url";

const NAV = [
  { label: "O que faz", href: "/#funcionalidades" },
  { label: "Como funciona", href: "/#como-funciona" },
  { label: "Planos", href: "/planos" },
  { label: "Sobre", href: "/sobre" },
  { label: "Contato", href: "/contato" },
];

/**
 * Header sticky do site: navegação real (páginas + âncoras), Entrar e CTA.
 * Sem JS: o "menu mobile" é o próprio CTA, e os links aparecem de md pra cima.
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
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-sm text-label text-text-2 transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <a
            href={LOGIN_URL}
            className="hidden rounded-sm px-3 py-2 text-label text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring sm:block"
          >
            Entrar
          </a>
          <a
            href={SIGNUP_URL}
            className="rounded-sm bg-primary px-4 py-2 text-label text-on-primary transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            Testar grátis
          </a>
        </div>
      </div>
    </header>
  );
}
