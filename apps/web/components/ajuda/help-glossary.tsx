import type { GlossaryEntry } from "./help-content";

/**
 * Glossário financeiro como lista de definição: termo em destaque, explicação
 * logo abaixo. Uma coluna no celular, duas a partir de lg.
 */
export function HelpGlossary({ entries }: { entries: readonly GlossaryEntry[] }) {
  return (
    <dl className="grid gap-4 lg:grid-cols-2">
      {entries.map((entry) => (
        <div
          key={entry.term}
          className="rounded-md border border-border bg-surface-2 p-4"
        >
          <dt className="text-label text-text">{entry.term}</dt>
          <dd className="mt-1 text-small text-text-2">{entry.definition}</dd>
        </div>
      ))}
    </dl>
  );
}
