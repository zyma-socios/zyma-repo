"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Building2,
  CreditCard,
  LifeBuoy,
  Megaphone,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { SheetClose } from "@repo/ui/sheet";
import { cn } from "@repo/ui/cn";

/**
 * Navegação interativa do shell do Admin.
 *
 * É o ÚNICO pedaço interativo da moldura, por isso vive num Client Component
 * separado: o estado ativo depende da URL (`usePathname`), e o layout pai
 * PRECISA continuar server-side para rodar o gate `requireAdminContext()`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * SPRINT 5 — A VARIANTE `horizontal` MORREU, E ISSO É O CONSERTO DO B50/B57
 *
 * Ela existia para o mobile: a mesma lista virava uma tira horizontal rolável no
 * topo (`overflow-x-auto` + `min-w-max`). O defeito não era de estilo, era de
 * TETO — a tira não quebra linha, então cada item novo empurra o último para
 * fora da tela. Medido no DOM: com 4 itens "Avisos" nascia ~78px fora (B50);
 * com o 5º ("Suporte") a tira foi a 524px contra 343px úteis em 375px, com
 * "Avisos" INTEIRO fora e ~20px de "Suporte" visíveis.
 *
 * O B57 reclassificou o fix sugerido no B50 — máscara de gradiente na borda —
 * como paliativo sobre o padrão errado, e ele está certo: não se acrescenta
 * pista de rolagem a uma tira que não deveria rolar. A decisão do sprint 5 é
 * DRAWER, e não tab bar de app: `padroes-ui/shell-e-navegacao.md` põe teto de 5
 * itens em tab bar mobile (e registra que a Apple desaconselha a aba "Mais"),
 * enquanto `design-dashboards/mobile.md` diz textualmente *drawer para admin
 * usado ocasionalmente no celular* — que é este painel, aberto pelos sócios no
 * computador. O painel já está nos 5 e ganha o 6º com a aba Financeiro.
 *
 * Uma fonte só para os itens continua valendo: a variante muda a FORMA, nunca a
 * lista. Nav que diverge entre duas telas é como um destino some sem ninguém
 * decidir.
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
  // Sprint 2: "Avisos" fica por último porque é a tela de menor frequência — o
  // dia a dia do painel é Início, Clientes e Suporte, e publicar aviso é evento.
  {
    href: "/avisos",
    label: "Avisos",
    icon: Megaphone,
    isActive: (p) => p.startsWith("/avisos"),
  },
  /*
   * Sprint 9: "Financeiro" é o SEXTO item, e entra depois de "Avisos" pela
   * mesma régua de frequência — fechar o mês é ritual mensal, não rotina.
   *
   * ⚠️ Ele é o item que o comentário do topo deste arquivo antecipava: o
   * painel estava nos 5 e a tira horizontal do mobile já estourava com o 5º. O
   * drawer que o sprint 5 escolheu absorve o 6º sem nenhum ajuste — que é
   * exatamente o argumento que a decisão registrou na época.
   */
  {
    href: "/financeiro",
    label: "Financeiro",
    icon: Wallet,
    isActive: (p) => p.startsWith("/financeiro"),
  },
];

export function AdminNav({
  variant = "sidebar",
}: {
  /**
   * `sidebar` = coluna fixa do desktop · `drawer` = dentro do `Sheet` do mobile.
   *
   * O drawer só é renderizado DENTRO de um `Sheet`, e é por isso que ele pode
   * envolver cada item num `SheetClose`: sem isso o painel ficaria aberto por
   * cima da tela recém-navegada, que é o defeito clássico de drawer feito com
   * estado próprio.
   */
  variant?: "sidebar" | "drawer";
}) {
  const pathname = usePathname();
  const drawer = variant === "drawer";

  return (
    <nav
      aria-label="Navegação principal"
      className={cn("flex flex-col", drawer ? "gap-1 p-2" : "gap-1.5")}
    >
      {NAV_ITEMS.map((item) => {
        const active = item.isActive(pathname);
        const Icon = item.icon;

        const link = (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex items-center gap-3 rounded-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
              // 48px no drawer: é alvo de TOQUE, e o piso de toque (44/48px) não
              // cede à densidade — 24px é piso de PONTEIRO (SC 2.5.8), outra
              // coisa. No desktop 44px basta e devolve altura à lista.
              drawer ? "min-h-12 px-3 text-body" : "h-11 px-3 text-small",
              active
                ? // FUNDO preenchido + peso, nunca só cor de texto: cor sozinha
                  // falha SC 1.4.1 e some para quem não distingue o verde.
                  "bg-primary font-semibold text-on-primary"
                : "text-text-2 hover:bg-surface-2 hover:text-text",
            )}
          >
            <Icon aria-hidden strokeWidth={active ? 2 : 1.75} className="size-5 shrink-0" />
            {item.label}
          </Link>
        );

        return drawer ? (
          <SheetClose key={item.href} asChild>
            {link}
          </SheetClose>
        ) : (
          link
        );
      })}
    </nav>
  );
}
