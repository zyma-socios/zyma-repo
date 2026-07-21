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
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-6 md:py-16">
      <header>
        <h1 className="text-balance text-section text-text">{title}</h1>
        <p className="mt-3 text-small text-text-2">
          Versão {TERMS_VERSION} · atualizada em {TERMS_UPDATED_AT} · vigência a
          partir do aceite eletrônico no cadastro
        </p>
        <p className="mt-1 text-small text-text-2">
          A Política de Privacidade e os Termos de Uso e Consentimento formam,
          nesta versão, um documento único.
        </p>
      </header>

      {isDraft && (
        <p
          role="status"
          className="mt-5 flex items-start gap-2 rounded-md border border-warning/40 bg-surface-warning p-3 text-small text-text"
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
          <p key={p.slice(0, 24)} className="text-body text-text-2">
            {p}
          </p>
        ))}
      </div>

      <nav
        aria-label="Sumário"
        className="mt-8 rounded-lg border border-border bg-surface p-4"
      >
        <p className="text-overline uppercase text-muted">Sumário</p>
        {/* min-h-11: os 17 itens do sumário mediam 17px de altura no celular,
            colados uns nos outros. Era o pior alvo de toque do site. */}
        <ol className="mt-1 grid sm:grid-cols-2">
          {LEGAL_SECTIONS.map((section) => (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                className="flex min-h-11 items-center rounded-sm text-small font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
              className="scroll-mt-24 text-h2 text-text"
            >
              {section.title}
            </h2>
            <div className="mt-3 flex flex-col gap-3">
              {section.paragraphs.map((p) => (
                <p
                  key={p.slice(0, 32)}
                  className="text-body text-text-2"
                >
                  {p}
                </p>
              ))}
            </div>
          </section>
        ))}
      </div>

      <footer className="mt-12 border-t border-border pt-6 text-small text-text-2">
        <p>
          Dúvidas sobre privacidade e direitos do titular (LGPD):{" "}
          <a
            href={`mailto:${PRIVACY_CONTACT_EMAIL}`}
            className="rounded-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            {PRIVACY_CONTACT_EMAIL}
          </a>
        </p>
      </footer>
    </main>
  );
}
