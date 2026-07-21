/**
 * Cabeçalho de seção de marketing: sobrelinha (eyebrow) + h2 + subtítulo.
 * Usa os tokens de marketing text-overline e text-section (packages/ui), nunca
 * um text-xl escolhido no olho.
 */
export function SectionHeading({
  eyebrow,
  title,
  sub,
  id,
  align = "center",
  className = "",
}: {
  eyebrow?: string;
  title: string;
  sub?: string;
  /** Id do h2, para o aria-labelledby da <section>. */
  id?: string;
  align?: "center" | "start";
  className?: string;
}) {
  const centered = align === "center";

  return (
    <div
      className={`${centered ? "mx-auto max-w-2xl text-center" : "max-w-2xl"} ${className}`}
    >
      {eyebrow ? (
        <p className="text-overline uppercase text-primary">{eyebrow}</p>
      ) : null}
      <h2 id={id} className="mt-3 text-balance text-section text-text">
        {title}
      </h2>
      {sub ? (
        <p className="mt-4 text-pretty text-body-lg text-text-2">{sub}</p>
      ) : null}
    </div>
  );
}
