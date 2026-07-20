import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@repo/ui/card";

/**
 * Card-destino reutilizável (ícone + título + descrição + chevron) usado em
 * hubs de navegação como /ajustes. Antes era markup ad-hoc repetido; extraído
 * no Épico 13 (Bloco 3). O título é h3 por default (CardTitle) — o h1 da
 * página é o PageHeader.
 */
export function LinkCard({
  href,
  icon: Icon,
  title,
  description,
}: {
  href: string;
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <Link
      href={href}
      className="group block h-full rounded-lg focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
    >
      <Card className="h-full cursor-pointer transition-colors hover:border-primary/40">
        <CardHeader>
          <div className="flex items-start gap-3">
            <Icon className="mt-0.5 size-5 shrink-0 text-primary" strokeWidth={1.5} />
            <div className="min-w-0 flex-1">
              <CardTitle className="text-base">{title}</CardTitle>
              <CardDescription className="mt-1">{description}</CardDescription>
            </div>
            <ChevronRight
              className="mt-0.5 size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5"
              strokeWidth={1.5}
            />
          </div>
        </CardHeader>
      </Card>
    </Link>
  );
}
