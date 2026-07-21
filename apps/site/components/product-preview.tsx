import { CheckCheck, FileText, Lock, MicOff } from "lucide-react";

const FIELDS: { label: string; lines: string[] }[] = [
  {
    label: "Queixa principal",
    lines: [
      "Cefaleia há 5 dias, pior ao acordar,",
      "sem melhora com analgésico comum.",
    ],
  },
  {
    label: "História",
    lines: [
      "Nega febre e alterações visuais.",
      "Refere sono irregular e mais estresse.",
    ],
  },
  {
    label: "Conduta",
    lines: [
      "Oriento diário de cefaleia e ajusto a analgesia.",
      "Retorno em 14 dias para reavaliação.",
    ],
  },
];

const WAVE_BARS = [14, 26, 18, 34, 22, 38, 16, 30, 20, 34, 24, 16];

/**
 * Prévia do produto: um prontuário sendo preenchido, dentro de um frame de
 * navegador. Mock ESTÁTICO em HTML/CSS (nada de screenshot), com só três
 * animações leves de opacity/transform: ponto de gravação, onda sonora e
 * pulso do botão de aprovar. CSS em app/product-preview.css (prefixo pv-),
 * que já desliga tudo com prefers-reduced-motion.
 */
export function ProductPreview() {
  return (
    <div className="relative">
      <div
        role="img"
        aria-label="Prévia da Zyma: durante a consulta, os campos do prontuário (queixa principal, história e conduta) aparecem preenchidos, receita e atestado ficam prontos e o profissional revisa, aprova e assina."
        className="overflow-hidden rounded-lg border border-border bg-surface shadow-lift"
      >
        {/* Barra do navegador. */}
        <div className="flex items-center gap-2 border-b border-border bg-surface-2 px-4 py-3">
          <span className="h-2.5 w-2.5 rounded-full bg-border" />
          <span className="h-2.5 w-2.5 rounded-full bg-border" />
          <span className="h-2.5 w-2.5 rounded-full bg-border" />
          <span className="ml-2 inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 text-overline normal-case text-muted">
            <Lock className="h-3 w-3" aria-hidden="true" />
            zyma.app/consulta
          </span>
        </div>

        <div aria-hidden="true" className="p-5 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-small font-semibold text-text">
              <span className="pv-rec-dot h-2 w-2 rounded-full bg-mint" />
              Documentando a consulta
            </span>
            <span className="rounded-full bg-sec-container px-2.5 py-0.5 text-overline normal-case text-on-sec-container">
              Rascunho, você revisa
            </span>
          </div>

          {/* Onda sonora. */}
          <div className="mt-4 flex h-10 items-center gap-1.5">
            {WAVE_BARS.map((height, i) => (
              <span
                key={i}
                className="pv-wave-bar w-1.5 rounded-full bg-primary/70"
                style={{ height, animationDelay: `${i * 0.08}s` }}
              />
            ))}
          </div>

          {/* Campos do rascunho. */}
          <div className="mt-5 flex flex-col gap-3">
            {FIELDS.map((field) => (
              <div
                key={field.label}
                className="rounded-md border border-border bg-bg p-3.5"
              >
                <p className="text-overline uppercase text-muted">{field.label}</p>
                <div className="mt-1.5">
                  {field.lines.map((line) => (
                    <p key={line} className="text-small text-text-2">
                      {line}
                    </p>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Documentos prontos + aprovar. */}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <span className="pv-approve inline-flex items-center gap-2 rounded-sm bg-primary px-4 py-2.5 text-small font-semibold text-on-primary">
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
              Aprovar e assinar
            </span>
            <span className="inline-flex items-center gap-2 rounded-sm border border-border bg-surface-2 px-3 py-2 text-small text-text-2">
              <FileText className="h-4 w-4 shrink-0 text-mint" aria-hidden="true" />
              Receita e atestado prontos
            </span>
          </div>
        </div>
      </div>

      {/* Selo flutuante: a âncora do áudio descartado, sempre à vista. */}
      <div
        aria-hidden="true"
        className="absolute -bottom-5 -left-3 hidden items-center gap-2 rounded-sm border border-border bg-surface px-3.5 py-2.5 text-small text-text-2 shadow-soft sm:inline-flex md:-left-6"
      >
        <MicOff className="h-4 w-4 shrink-0 text-mint" aria-hidden="true" />
        O áudio é descartado depois do processamento
      </div>
    </div>
  );
}
