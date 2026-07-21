import {
  CalendarDays,
  FileText,
  Mic,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { HelpStep } from "./help-content";

const ICONS: Record<string, LucideIcon> = {
  Agenda: CalendarDays,
  Pacientes: Users,
  Consultas: Mic,
  Documentos: FileText,
  Financeiro: Wallet,
};

/** Cartão por módulo: para que serve e o que fazer primeiro, em ordem. */
export function HelpFirstSteps({ modules }: { modules: readonly HelpStep[] }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {modules.map((mod) => {
        const Icon = ICONS[mod.module];
        return (
          <section
            key={mod.module}
            className="rounded-md border border-border bg-surface-2 p-4"
            aria-labelledby={`ajuda-modulo-${mod.module.toLowerCase()}`}
          >
            <div className="flex items-center gap-2">
              {Icon && <Icon aria-hidden className="size-4 text-primary" />}
              <h3
                id={`ajuda-modulo-${mod.module.toLowerCase()}`}
                className="text-h3 text-text"
              >
                {mod.module}
              </h3>
            </div>
            <p className="mt-1 text-small text-text-2">{mod.summary}</p>
            <ol className="mt-3 flex flex-col gap-2">
              {mod.steps.map((step, i) => (
                <li key={step} className="flex gap-3">
                  <span
                    aria-hidden
                    className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-sec-container text-overline text-on-sec-container"
                  >
                    {i + 1}
                  </span>
                  <span className="text-small text-text-2">{step}</span>
                </li>
              ))}
            </ol>
          </section>
        );
      })}
    </div>
  );
}
