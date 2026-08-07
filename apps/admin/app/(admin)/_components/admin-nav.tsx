"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Building2,
  CreditCard,
  LifeBuoy,
  Megaphone,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@repo/ui/cn";

/**
 * Navegação interativa do shell do Admin (Fase 0 do redesign).
 *
 * É o ÚNICO pedaço interativo da moldura, por isso vive num Client Component
 * separado: o estado ativo depende da URL (`usePathname`), e o layout pai
 * PRECISA continuar server-side para rodar o gate `requireAdminContext()`.
 *
 * `orientation` reaproveita a mesma lista e a mesma lógica de "ativo" nas duas
 * formas do shell: sidebar vertical (desktop) e barra horizontal (mobile).
 * Uma fonte só para os itens evita a nav divergir entre as duas telas.
 */

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Ativo quando esta função casa com o pathname atual. */
  isActive: (pathname: string) => boolean;
};

const NAV_ITEMS: readonly NavItem[] = [
  {
    href: "/",
    label: "Início",
    icon: LayoutDashboard,
    isActive: (p) => p === "/",
  },
  {
    href: "/clientes",
    label: "Clientes",
    icon: Building2,
    isActive: (p) => p.startsWith("/clientes"),
  },
  {
    href: "/planos",
    label: "Planos",
    icon: CreditCard,
    isActive: (p) => p.startsWith("/planos"),
  },
  // Sprint 3: "Suporte" entra ANTES de "Avisos", e a ordem é por frequência de
  // uso, não por data de entrega. A fila de suporte é rotina diária enquanto
  // houver chamado; publicar aviso é evento.
  {
    href: "/suporte",
    label: "Suporte",
    icon: LifeBuoy,
    isActive: (p) => p.startsWith("/suporte"),
  },
  // Sprint 2: o nav vai de 3 para 4 itens. "Avisos" fica por último porque é a
  // tela de menor frequência — o dia a dia do painel é Início, Clientes e agora
  // Suporte, e publicar aviso é evento, não rotina.
  {
    href: "/avisos",
    label: "Avisos",
    icon: Megaphone,
    isActive: (p) => p.startsWith("/avisos"),
  },
];

export function AdminNav({
  orientation = "vertical",
}: {
  orientation?: "vertical" | "horizontal";
}) {
  const pathname = usePathname();
  const vertical = orientation === "vertical";

  return (
    <nav
      aria-label="Navegação principal"
      className={cn(
        "flex",
        vertical ? "flex-col gap-[15px]" : "flex-wrap gap-2",
      )}
    >
      {NAV_ITEMS.map((item) => {
        const active = item.isActive(pathname);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center rounded-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
              vertical
                ? "h-[45px] gap-3 px-3 text-sm"
                : "min-h-11 gap-2 px-3 py-2 text-sm",
              active
                ? "bg-primary font-semibold text-on-primary"
                : "text-text-2 hover:bg-surface-2 hover:text-text",
            )}
          >
            <Icon
              aria-hidden
              strokeWidth={active ? 2 : 1.75}
              className={vertical ? "size-6 shrink-0" : "size-5 shrink-0"}
            />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
