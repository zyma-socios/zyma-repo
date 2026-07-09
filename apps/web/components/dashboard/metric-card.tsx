import { Card } from "@repo/ui/card";
import { cn } from "@repo/ui/cn";

/** Metric card — ícone + label + número grande (handoff §5 + feedback). */
export function MetricCard({
  label,
  value,
  icon,
  className,
}: {
  label: string;
  value: number | string;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <Card
      className={cn(
        "group flex flex-col gap-2 p-5 transition-[transform,box-shadow,border-color] duration-150 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-sm motion-reduce:hover:translate-y-0",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-text-2">{label}</span>
        {icon && (
          <span
            aria-hidden
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-sec-container text-on-sec-container transition-transform duration-150 group-hover:scale-110 motion-reduce:group-hover:scale-100 [&_svg]:size-4"
          >
            {icon}
          </span>
        )}
      </div>
      <span className="text-3xl font-bold tabular-nums text-text">{value}</span>
    </Card>
  );
}
