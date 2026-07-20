import { ZymaLogo } from "@repo/ui/brand";
import { CONTACT_EMAIL } from "@repo/contracts";
import { LOGIN_URL, PRIVACY_URL, SIGNUP_URL, TERMS_URL } from "@/lib/app-url";

const COLUMNS: {
  title: string;
  links: { label: string; href: string; external?: boolean }[];
}[] = [
  {
    title: "Produto",
    links: [
      { label: "Funcionalidades", href: "/#funcionalidades" },
      { label: "Planos", href: "/planos" },
      { label: "Testar grátis", href: SIGNUP_URL, external: true },
      { label: "Entrar", href: LOGIN_URL, external: true },
    ],
  },
  {
    title: "Empresa",
    links: [
      { label: "Sobre a Zyma", href: "/sobre" },
      { label: "Contato", href: "/contato" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Política de Privacidade", href: PRIVACY_URL },
      { label: "Termos de Uso", href: TERMS_URL },
    ],
  },
];

/** Footer institucional (Épico 10): colunas + marca + e-mail de contato. */
export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 md:grid-cols-[1.2fr_repeat(3,1fr)]">
          <div className="flex flex-col items-start gap-3">
            <ZymaLogo className="h-7 w-auto text-primary" title="Zyma" />
            <p className="max-w-xs text-sm leading-relaxed text-text-2">
              Prontuário com IA para quem atende: menos tela, mais paciente.
            </p>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="rounded-sm text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              {CONTACT_EMAIL}
            </a>
          </div>

          {COLUMNS.map((col) => (
            <nav key={col.title} aria-label={col.title}>
              <p className="text-xs font-bold uppercase tracking-wide text-muted">
                {col.title}
              </p>
              <ul className="mt-3 flex flex-col gap-2">
                {col.links.map((link) => (
                  <li key={link.label}>
                    <a
                      href={link.href}
                      className="rounded-sm text-sm font-medium text-text-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <p className="mt-10 border-t border-border pt-6 text-xs text-muted">
          © 2026 Zyma. Menos tela, mais paciente.
          {/* TODO: CNPJ e endereço quando a empresa formalizar os dados públicos. */}
        </p>
      </div>
    </footer>
  );
}
