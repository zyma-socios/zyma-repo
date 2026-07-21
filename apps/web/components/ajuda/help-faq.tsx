import type { FaqItem } from "./help-content";

/**
 * FAQ com <details>/<summary> nativos: abre e fecha sem JavaScript, funciona
 * com teclado e leitor de tela de graça (mesmo padrão do site institucional).
 */
export function HelpFaq({ items }: { items: readonly FaqItem[] }) {
  return (
    <div className="flex flex-col gap-3">
      {items.map((item) => (
        <details
          key={item.question}
          className="group rounded-md border border-border bg-surface-2 p-4 open:border-primary/40"
        >
          <summary className="cursor-pointer list-none rounded-sm text-body font-semibold text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            <span className="flex items-start justify-between gap-3">
              {item.question}
              <span
                aria-hidden
                className="mt-0.5 shrink-0 text-primary transition-transform group-open:rotate-45"
              >
                +
              </span>
            </span>
          </summary>
          <div className="mt-3 flex flex-col gap-2">
            {item.answer.map((paragraph) => (
              <p key={paragraph} className="text-small text-text-2">
                {paragraph}
              </p>
            ))}
          </div>
        </details>
      ))}
    </div>
  );
}
