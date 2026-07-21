import { ZymaLogo } from "@repo/ui/brand";
import { CONTACT_EMAIL, PRIVACY_CONTACT_EMAIL } from "@repo/contracts";
import { LOGIN_URL, PRIVACY_URL, SIGNUP_URL, TERMS_URL } from "@/lib/app-url";

const COLUMNS: {
  title: string;
  links: { label: string; href: string }[];
}[] = [
  {
    title: "Produto",
    links: [
      { label: "O que faz", href: "/#funcionalidades" },
      { label: "Como funciona", href: "/#como-funciona" },
      { label: "Planos e preços", href: "/planos" },
      { label: "Testar 14 dias grátis", href: SIGNUP_URL },
      { label: "Entrar", href: LOGIN_URL },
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

/** Footer institucional: colunas, marca e os dois e-mails oficiais. */
export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 md:grid-cols-[1.2fr_repeat(3,1fr)]">
          <div className="flex flex-col items-start gap-2">
            <ZymaLogo className="h-7 w-auto text-primary" title="Zyma" />
            <p className="max-w-xs text-small text-text-2">
              Prontuário com IA para consultório. Você atende, a Zyma escreve,
              você aprova.
            </p>
            {/* min-h-11: os dois e-mails são alvos de toque, não legenda. */}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="inline-flex min-h-11 items-center break-all rounded-sm text-label text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              {CONTACT_EMAIL}
            </a>
            <a
              href={`mailto:${PRIVACY_CONTACT_EMAIL}`}
              className="inline-flex min-h-11 items-center break-all rounded-sm text-label text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              {PRIVACY_CONTACT_EMAIL}
            </a>
          </div>

          {COLUMNS.map((col) => (
            <nav key={col.title} aria-label={col.title}>
              <p className="text-overline uppercase text-muted">{col.title}</p>
              <ul className="mt-1 flex flex-col">
                {col.links.map((link) => (
                  <li key={link.label}>
                    <a
                      href={link.href}
                      className="inline-flex min-h-11 items-center rounded-sm text-small font-medium text-text-2 transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <p className="mt-10 border-t border-border pt-6 text-small text-muted">
          © 2026 Zyma. A IA rascunha, você aprova.
          {/* TODO: CNPJ e endereço quando a empresa formalizar os dados públicos. */}
        </p>
      </div>
    </footer>
  );
}
