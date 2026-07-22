import Link from "next/link";
import { ZymaLogo } from "@repo/ui/brand";
import { ThemeToggle } from "@repo/ui/theme";
import { MobileNav, type NavItem } from "@/components/mobile-nav";
import { LOGIN_URL, SIGNUP_URL } from "@/lib/app-url";

const NAV: NavItem[] = [
  { label: "O que faz", href: "/#funcionalidades" },
  { label: "Como funciona", href: "/#como-funciona" },
  { label: "Planos", href: "/planos" },
  { label: "Sobre", href: "/sobre" },
  { label: "Contato", href: "/contato" },
];

/**
 * Header sticky do site: navegação real (páginas + âncoras), Entrar e CTA.
 * De md pra cima os links ficam na barra; abaixo disso quem os serve é o
 * <MobileNav> (Épico 19, Bloco 4), que também carrega o "Entrar".
 *
 * O <header> é o ancestral posicionado do painel do menu: não troque o
 * `relative` por nada.
 */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-bg/85 backdrop-blur">
      {/*
        Pular para o conteúdo (WCAG 2.4.1). Primeiro focável da página, oculto
        até receber foco. O `<main>` de cada página carrega `id="conteudo"`.
      */}
      <a
        href="#conteudo"
        className="sr-only rounded-sm bg-primary px-4 py-3 text-on-primary focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50"
      >
        Pular para o conteúdo
      </a>
      <div className="relative mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link
          href="/"
          className="inline-flex min-h-11 shrink-0 items-center rounded-sm text-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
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

        <div className="flex items-center gap-1 sm:gap-2">
          <ThemeToggle />
          <a
            href={LOGIN_URL}
            className="hidden rounded-sm px-3 py-2 text-label text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring md:block"
          >
            Entrar
          </a>
          <a
            href={SIGNUP_URL}
            className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-sm bg-primary px-3 text-label text-on-primary transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring sm:px-4"
          >
            {/* Em 320px a barra tem logo (87px) + tema (44) + gatilho (44):
                "Testar grátis" por extenso estourava a largura e criava
                scroll horizontal. Abaixo de sm o rótulo encurta. */}
            <span className="sm:hidden">Testar</span>
            <span className="hidden sm:inline">Testar grátis</span>
          </a>
          <MobileNav items={NAV} loginUrl={LOGIN_URL} />
        </div>
      </div>
    </header>
  );
}
