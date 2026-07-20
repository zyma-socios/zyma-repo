import type { Role } from "@repo/contracts";
import {
  Home,
  Users,
  CalendarDays,
  Stethoscope,
  FileText,
  Settings,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Papéis que veem o item (RBAC — a UI esconde; o server revalida). */
  roles: readonly Role[];
}

const ALL: readonly Role[] = ["MEDICO", "SECRETARIA", "ADMIN"];

/** Itens da navegação (sidebar + tab bar). Ordem = ordem visual. */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/", label: "Início", icon: Home, roles: ALL },
  { href: "/pacientes", label: "Pacientes", icon: Users, roles: ALL },
  { href: "/agenda", label: "Agenda", icon: CalendarDays, roles: ALL },
  { href: "/consultas", label: "Consultas", icon: Stethoscope, roles: ALL },
  { href: "/documentos", label: "Documentos", icon: FileText, roles: ["MEDICO", "ADMIN"] },
  // Financeiro (Épico 6): ADMIN gerencia, MEDICO vê o próprio, SECRETARIA lança.
  { href: "/financeiro", label: "Financeiro", icon: Wallet, roles: ALL },
  { href: "/ajustes", label: "Ajustes", icon: Settings, roles: ["ADMIN"] },
];

export function navItemsFor(role: Role): NavItem[] {
  return NAV_ITEMS.filter((i) => i.roles.includes(role));
}

export function isActivePath(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}
