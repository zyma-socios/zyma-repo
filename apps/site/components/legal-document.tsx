import { TriangleAlert } from "lucide-react";
import {
  LEGAL_PREAMBLE,
  LEGAL_SECTIONS,
  PRIVACY_CONTACT_EMAIL,
  TERMS_UPDATED_AT,
  TERMS_VERSION,
} from "@repo/contracts";

const isDraft = process.env.NEXT_PUBLIC_TERMS_DRAFT === "1";

/**
 * Documento legal canônico (Épico 10): privacidade e termos são hoje UM
 * instrumento único (fonte: @repo/contracts/legal). As duas rotas renderizam
 * o mesmo conteúdo com título/canonical próprios.
 * TODO(advogado): dividir quando existirem textos separados.
 */
export function LegalDocument({ title }: { title: string }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
      <header>
        <h1 className="text-3xl font-bold leading-tight tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-text-2">
          Versão {TERMS_VERSION} · atualizada em {TERMS_UPDATED_AT} · vigência a
          partir do aceite eletrônico no cadastro
        </p>
        <p className="mt-1 text-sm text-text-2">
          A Política de Privacidade e os Termos de Uso e Consentimento formam,
          nesta versão, um documento único.
        </p>
      </header>

      {isDraft && (
        <p
          role="status"
          className="mt-5 flex items-start gap-2 rounded-lg border border-warning/40 bg-[color-mix(in_srgb,var(--warning)_10%,var(--surface))] p-3 text-sm text-text"
        >
          <TriangleAlert
            aria-hidden
            className="mt-0.5 size-4 shrink-0 text-warning"
            strokeWidth={1.5}
          />
          <span>
            <strong>Versão preliminar:</strong> este documento está em revisão
            jurídica e pode mudar antes da publicação final.
          </span>
        </p>
      )}

      <div className="mt-6 flex flex-col gap-3">
        {LEGAL_PREAMBLE.map((p) => (
          <p key={p.slice(0, 24)} className="text-sm leading-relaxed text-text-2">
            {p}
          </p>
        ))}
      </div>

      <nav
        aria-label="Sumário"
        className="mt-8 rounded-lg border border-border bg-surface p-4"
      >
        <p className="text-xs font-bold uppercase tracking-wide text-muted">Sumário</p>
        <ol className="mt-2 grid gap-1.5 sm:grid-cols-2">
          {LEGAL_SECTIONS.map((section) => (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                className="rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {section.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="mt-10 flex flex-col gap-10">
        {LEGAL_SECTIONS.map((section) => (
          <section key={section.id} id={section.id} aria-labelledby={`${section.id}-h`}>
            <h2
              id={`${section.id}-h`}
              className="scroll-mt-24 text-xl font-bold leading-snug"
            >
              {section.title}
            </h2>
            <div className="mt-3 flex flex-col gap-3">
              {section.paragraphs.map((p) => (
                <p
                  key={p.slice(0, 32)}
                  className="text-[0.9375rem] leading-relaxed text-text-2"
                >
                  {p}
                </p>
              ))}
            </div>
          </section>
        ))}
      </div>

      <footer className="mt-12 border-t border-border pt-6 text-sm text-text-2">
        <p>
          Dúvidas sobre privacidade e direitos do titular (LGPD):{" "}
          <a
            href={`mailto:${PRIVACY_CONTACT_EMAIL}`}
            className="font-semibold text-primary underline-offset-4 hover:underline"
          >
            {PRIVACY_CONTACT_EMAIL}
          </a>
        </p>
      </footer>
    </main>
  );
}
