import type { Role } from "@repo/contracts";
import {
  Home,
  Users,
  CalendarDays,
  Stethoscope,
  FileText,
  Settings,
  Wallet,
  Boxes,
  CircleQuestionMark,
  type LucideIcon,
} from "lucide-react";

/** Subitem de um grupo da sidebar (sem ícone — indenta sob o pai). */
export interface NavSubItem {
  href: string;
  label: string;
  /** Papéis que veem o subitem (RBAC — a UI esconde; o server revalida). */
  roles: readonly Role[];
}

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Papéis que veem o item (RBAC — a UI esconde; o server revalida). */
  roles: readonly Role[];
  /** Subpáginas: o item vira grupo accordion na sidebar (Épico 8). */
  children?: readonly NavSubItem[];
}

const ALL: readonly Role[] = ["MEDICO", "SECRETARIA", "ADMIN"];

/** Itens da navegação (sidebar + tab bar). Ordem = ordem visual. */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/", label: "Início", icon: Home, roles: ALL },
  { href: "/pacientes", label: "Pacientes", icon: Users, roles: ALL },
  { href: "/agenda", label: "Agenda", icon: CalendarDays, roles: ALL },
  // "Encontros" e não "Consultas" (Épico 29): consulta virou UM dos tipos de
  // encontro, ao lado de procedimento, exame e personalizado.
  { href: "/encontros", label: "Encontros", icon: Stethoscope, roles: ALL },
  { href: "/documentos", label: "Documentos", icon: FileText, roles: ["MEDICO", "ADMIN"] },
  // Financeiro (Épico 6): ADMIN gerencia, MEDICO vê o próprio, SECRETARIA lança.
  { href: "/financeiro", label: "Financeiro", icon: Wallet, roles: ALL },
  // Estoque (Épico 31): quem administra despesa. A rota tem gate próprio no
  // servidor (`financeiro:manage_expenses`) — este `roles` só decide o que o
  // menu mostra, nunca o que a pessoa alcança.
  { href: "/estoque", label: "Estoque", icon: Boxes, roles: ["ADMIN"] },
  {
    href: "/ajustes",
    label: "Ajustes",
    icon: Settings,
    roles: ["ADMIN"],
    children: [
      { href: "/ajustes/usuarios", label: "Usuários", roles: ["ADMIN"] },
      { href: "/ajustes/cobranca", label: "Cobrança", roles: ["ADMIN"] },
      // Existia como página e como card no hub, mas faltava no accordion
      // (Épico 16, Bloco 4.2) — a rota era inalcançável pela sidebar.
      { href: "/ajustes/financeiro", label: "Financeiro", roles: ["ADMIN"] },
    ],
  },
  // Ajuda por último: destino de consulta, não de trabalho (Épico 16, Bloco 5.2).
  { href: "/ajuda", label: "Ajuda", icon: CircleQuestionMark, roles: ALL },
];

export function navItemsFor(role: Role): NavItem[] {
  return NAV_ITEMS.filter((i) => i.roles.includes(role)).map((i) => {
    if (!i.children) return i;
    const children = i.children.filter((c) => c.roles.includes(role));
    return children.length > 0 ? { ...i, children } : { ...i, children: undefined };
  });
}

/**
 * Item (nível 1) ativo: rota exata ou qualquer subrota — "/ajustes" fica
 * ativo em "/ajustes/usuarios". O limite de segmento evita falso positivo
 * em prefixos ("/ajustes-x").
 */
export function isActivePath(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Subitem do accordion ativo: só na rota exata (o pai marca o restante). */
export function isActiveSubPath(pathname: string, href: string): boolean {
  return pathname === href;
}
