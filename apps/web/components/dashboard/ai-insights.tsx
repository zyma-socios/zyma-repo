import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
import { cn } from "@repo/ui/cn";

export interface Insight {
  text: string;
  href?: string;
}

/**
 * Faixa "Zyma IA · leitura rápida": responde o que o médico quer saber ao
 * abrir a página, em uma linha por insight. Hoje é regra sobre os dados;
 * quando a LLM entrar, os mesmos slots recebem a análise dela.
 */
export function AiInsights({
  items,
  className,
}: {
  items: Insight[];
  className?: string;
}) {
  if (items.length === 0) return null;

  return (
    <section
      aria-label="Leitura rápida da Zyma IA"
      className={cn(
        "relative overflow-hidden rounded-lg border border-primary/25 bg-[linear-gradient(120deg,var(--sec-container)_0%,var(--surface)_45%)] p-4 dark:bg-[linear-gradient(120deg,color-mix(in_srgb,var(--sec-container)_55%,var(--surface))_0%,var(--surface)_50%)]",
        className,
      )}
    >
      <div className="flex flex-wrap items-start gap-3">
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary">
          <Sparkles aria-hidden className="size-4" strokeWidth={1.5} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-primary">
            Zyma IA · leitura rápida
          </p>
          <ul className="mt-1.5 flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:gap-x-5">
            {items.map((item, i) =>
              item.href ? (
                <li key={i}>
                  <Link
                    href={item.href}
                    className="group inline-flex items-center gap-1 rounded-sm text-sm text-text underline-offset-2 transition-colors hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                  >
                    {item.text}
                    <ArrowRight
                      aria-hidden
                      className="size-3.5 -translate-x-0.5 opacity-0 transition-[transform,opacity] group-hover:translate-x-0 group-hover:opacity-100 motion-reduce:transition-none"
                      strokeWidth={2}
                    />
                  </Link>
                </li>
              ) : (
                <li key={i} className="text-sm text-text">
                  {item.text}
                </li>
              ),
            )}
          </ul>
        </div>
      </div>
    </section>
  );
}
