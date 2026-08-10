"use client";

import * as React from "react";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  BellOff,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  UserRound,
  X,
} from "lucide-react";
import type { AnnouncementForBell, Role } from "@repo/contracts";
import { AnnouncementItem } from "@repo/ui/announcement-item";
import { Avatar, AvatarFallback } from "@repo/ui/avatar";
import { initials } from "@repo/ui/initials";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@repo/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@repo/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@repo/ui/tooltip";
import { cn } from "@repo/ui/cn";
import { authClient } from "@/lib/auth-client";
import { markNotificationsRead } from "@/lib/actions/notifications";
import { dismissAnnouncementAction } from "@/lib/actions/announcements";
import { ZymaIcon, ZymaLogo } from "@/components/brand/zyma-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { navItemsFor, isActivePath, isActiveSubPath, type NavItem } from "./nav";
import { useClinicSwitch } from "./use-clinic-switch";

const COLLAPSE_KEY = "zyma.sidebar-collapsed";
/** Grupos accordion expandidos, por href do pai (JSON Record<string, boolean>). */
const NAV_EXPANDED_KEY = "zyma.nav-expanded";

export interface ShellUser {
  name: string;
  email: string;
  clinicName: string;
  role: Role;
}

/** Uma clínica onde o usuário tem assento ativo — opção do seletor de troca. */
export interface ShellClinic {
  id: string;
  name: string;
}

export interface ShellNotification {
  id: string;
  title: string;
  body: string;
  href: string | null;
  read: boolean;
  createdAtISO: string;
}

export interface ShellNotifications {
  items: ShellNotification[];
  unread: number;
}

/**
 * Avisos de PLATAFORMA (SPEC-ADMIN-OPERACAO 2.3) — comunicados da Zyma para as
 * clínicas, resolvidos por `lib/announcements.ts`.
 *
 * Entram no MESMO sino das notificações da clínica, e não num segundo canal: um
 * segundo sino seria mais um lugar para a pessoa lembrar de olhar. Mas aparecem
 * ABAIXO e com visual distinto — a notificação da clínica ("você tem 4
 * consultas hoje") é operacional e urgente; a novidade do produto não é.
 */
export interface ShellAnnouncements {
  items: AnnouncementForBell[];
  naoLidos: number;
}

export function AppShell({
  user,
  clinics,
  activeClinicId,
  notifications,
  announcements,
  children,
}: {
  user: ShellUser;
  clinics: ShellClinic[];
  activeClinicId: string;
  notifications: ShellNotifications;
  announcements: ShellAnnouncements;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  // Evita mismatch de hidratação: o estado persistido só entra após montar.
  useEffect(() => {
    setCollapsed(localStorage.getItem(COLLAPSE_KEY) === "1");
  }, []);

  function toggleCollapsed() {
    setCollapsed((c) => {
      localStorage.setItem(COLLAPSE_KEY, c ? "0" : "1");
      return !c;
    });
  }

  // Clicar num grupo com a sidebar colapsada reabre a sidebar (Épico 8).
  function expandSidebar() {
    localStorage.setItem(COLLAPSE_KEY, "0");
    setCollapsed(false);
  }

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex min-h-dvh bg-bg text-text">
        {/*
          Pular para o conteúdo (WCAG 2.4.1). Invisível até receber foco, e é a
          PRIMEIRA coisa focável da página.

          Sem ele, quem navega por teclado atravessa a sidebar inteira — dez e
          poucos links — a cada troca de página, para todo o sempre. É o tipo
          de atrito que não aparece em teste automatizado e cansa a pessoa até
          ela desistir do teclado.
        */}
        <a
          href="#conteudo"
          className="sr-only rounded-sm bg-primary px-4 py-3 text-on-primary focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50"
        >
          Pular para o conteúdo
        </a>
        <Sidebar user={user} collapsed={collapsed} onExpandSidebar={expandSidebar} />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar
            user={user}
            clinics={clinics}
            activeClinicId={activeClinicId}
            notifications={notifications}
            announcements={announcements}
            collapsed={collapsed}
            onToggleCollapsed={toggleCollapsed}
          />
          <main
            id="conteudo"
            /*
              `tabIndex={-1}` para o link acima poder mover o foco de verdade
              para cá: sem isso o navegador só rola a página e o foco continua
              na sidebar — o leitor de tela segue lendo o menu.
            */
            tabIndex={-1}
            className="flex-1 px-4 pb-24 pt-6 outline-none sm:px-6 lg:px-8 lg:pb-10"
          >
            <div className="mx-auto w-full max-w-[1200px]">{children}</div>
          </main>
        </div>
        <MobileTabBar user={user} />
      </div>
    </TooltipProvider>
  );
}

/* ─────────────────────────────── Sidebar ─────────────────────────────── */

/** Classes da linha de item da sidebar (compartilhadas por link, grupo e botão). */
function navRowClass(active: boolean, collapsed: boolean, extra?: string) {
  return cn(
    "relative flex h-11 w-full items-center gap-3 rounded-sm px-3 text-sm transition-colors duration-150",
    "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
    active
      ? "bg-sec-container font-semibold text-on-sec-container"
      : "text-text-2 hover:bg-surface-2 hover:text-text",
    collapsed && "justify-center px-0",
    extra,
  );
}

/** Cue não-cromático do item ativo: barrinha à esquerda. */
function ActiveCue() {
  return (
    <span
      aria-hidden
      className="absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-primary"
    />
  );
}

function Sidebar({
  user,
  collapsed,
  onExpandSidebar,
}: {
  user: ShellUser;
  collapsed: boolean;
  onExpandSidebar: () => void;
}) {
  const pathname = usePathname();
  const items = navItemsFor(user.role);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  // Evita mismatch de hidratação: o estado persistido só entra após montar.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(NAV_EXPANDED_KEY);
      if (raw) setExpanded(JSON.parse(raw) as Record<string, boolean>);
    } catch {
      // Estado corrompido: segue com tudo recolhido.
    }
  }, []);

  // Grupo com subrota ativa expande automático (sem persistir: navegar não é
  // escolha do usuário — recolher manualmente continua possível e persiste).
  useEffect(() => {
    setExpanded((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const item of navItemsFor(user.role)) {
        if (item.children?.length && isActivePath(pathname, item.href) && !next[item.href]) {
          next[item.href] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [pathname, user.role]);

  function setGroup(href: string, open: boolean) {
    setExpanded((prev) => {
      const next = { ...prev, [href]: open };
      localStorage.setItem(NAV_EXPANDED_KEY, JSON.stringify(next));
      return next;
    });
  }

  return (
    <aside
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-border bg-surface transition-[width] duration-200 motion-reduce:transition-none lg:flex",
        collapsed ? "w-16" : "w-[210px]",
      )}
    >
      <div className="flex h-16 items-center px-4">
        <Link
          href="/"
          aria-label="Zyma, Início"
          className="rounded-sm text-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          {collapsed ? (
            <ZymaIcon className="h-8 w-8" />
          ) : (
            <ZymaLogo className="-ml-2 h-8 w-auto" />
          )}
        </Link>
      </div>

      <nav aria-label="Navegação principal" className="flex flex-1 flex-col gap-1 px-2 pt-2">
        {items.map((item) => {
          if (item.children?.length) {
            return (
              <SidebarGroup
                key={item.href}
                item={item}
                pathname={pathname}
                collapsed={collapsed}
                open={!!expanded[item.href]}
                onOpenChange={(open) => setGroup(item.href, open)}
                onExpandSidebar={onExpandSidebar}
              />
            );
          }
          const active = isActivePath(pathname, item.href);
          const link = (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={navRowClass(active, collapsed)}
            >
              {active && <ActiveCue />}
              <item.icon aria-hidden className="size-5 shrink-0" strokeWidth={1.5} />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </Link>
          );
          return collapsed ? (
            <Tooltip key={item.href}>
              <TooltipTrigger asChild>{link}</TooltipTrigger>
              <TooltipContent side="right">{item.label}</TooltipContent>
            </Tooltip>
          ) : (
            link
          );
        })}
      </nav>

      <SidebarFooter user={user} collapsed={collapsed} />
    </aside>
  );
}

/**
 * Grupo accordion da sidebar (Épico 8). A linha do pai segue navegando para a
 * página índice; o chevron (CollapsibleTrigger, com aria-expanded) expande e
 * recolhe. Teclado: Enter/Espaço no chevron (Radix), setas abrem/fecham e
 * Escape recolhe devolvendo o foco ao chevron. Colapsada, o clique reabre a
 * sidebar já com o grupo expandido (decisão documentada no relatório).
 */
function SidebarGroup({
  item,
  pathname,
  collapsed,
  open,
  onOpenChange,
  onExpandSidebar,
}: {
  item: NavItem;
  pathname: string;
  collapsed: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onExpandSidebar: () => void;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const active = isActivePath(pathname, item.href);

  if (collapsed) {
    const button = (
      <button
        type="button"
        onClick={() => {
          onExpandSidebar();
          onOpenChange(true);
        }}
        aria-label={`${item.label} (expande o menu lateral)`}
        className={navRowClass(active, collapsed)}
      >
        {active && <ActiveCue />}
        <item.icon aria-hidden className="size-5 shrink-0" strokeWidth={1.5} />
      </button>
    );
    return (
      <Tooltip>
        <TooltipTrigger asChild>{button}</TooltipTrigger>
        <TooltipContent side="right">{item.label}</TooltipContent>
      </Tooltip>
    );
  }

  return (
    <Collapsible
      open={open}
      onOpenChange={onOpenChange}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          onOpenChange(false);
          triggerRef.current?.focus();
        }
      }}
    >
      <div className="relative">
        <Link
          href={item.href}
          aria-current={isActiveSubPath(pathname, item.href) ? "page" : undefined}
          className={navRowClass(active, collapsed, "pr-10")}
        >
          {active && <ActiveCue />}
          <item.icon aria-hidden className="size-5 shrink-0" strokeWidth={1.5} />
          <span className="truncate">{item.label}</span>
        </Link>
        <CollapsibleTrigger asChild>
          <button
            ref={triggerRef}
            type="button"
            aria-label={open ? `Recolher ${item.label}` : `Expandir ${item.label}`}
            onKeyDown={(e) => {
              if ((e.key === "ArrowDown" || e.key === "ArrowRight") && !open) {
                e.preventDefault();
                onOpenChange(true);
              } else if ((e.key === "ArrowUp" || e.key === "ArrowLeft") && open) {
                e.preventDefault();
                onOpenChange(false);
              }
            }}
            className={cn(
              "absolute right-1 top-1/2 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-sm transition-colors duration-150",
              "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
              active
                ? "text-on-sec-container hover:bg-primary/10"
                : "text-text-2 hover:bg-surface-2 hover:text-text",
            )}
          >
            <ChevronDown
              aria-hidden
              strokeWidth={1.5}
              className={cn(
                "size-4 transition-transform duration-200 motion-reduce:transition-none",
                open && "rotate-180",
              )}
            />
          </button>
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent
        className={cn(
          "overflow-hidden",
          "data-[state=open]:animate-[nav-collapse-down_0.2s_ease-out]",
          "data-[state=closed]:animate-[nav-collapse-up_0.2s_ease-out]",
          "motion-reduce:animate-none",
        )}
      >
        <ul className="flex flex-col gap-0.5 pt-1">
          {item.children?.map((child) => {
            const subActive = isActiveSubPath(pathname, child.href);
            return (
              <li key={child.href}>
                <Link
                  href={child.href}
                  aria-current={subActive ? "page" : undefined}
                  className={cn(
                    "relative flex h-10 items-center rounded-sm pl-11 pr-3 text-sm transition-colors duration-150",
                    "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                    subActive
                      ? "bg-sec-container font-semibold text-on-sec-container"
                      : "text-text-2 hover:bg-surface-2 hover:text-text",
                  )}
                >
                  {subActive && <ActiveCue />}
                  <span className="truncate">{child.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

function SidebarFooter({ user, collapsed }: { user: ShellUser; collapsed: boolean }) {
  return (
    <div className="flex flex-col gap-1 border-t border-border p-2">
      {/* Era um bloco morto (avatar + nome, sem clique). Agora é a entrada
          permanente do perfil no canto inferior — Épico 20, Bloco 2. */}
      <Link
        href="/ajustes/perfil"
        aria-label="Meu perfil"
        className={cn(
          "flex min-h-11 items-center gap-2.5 rounded-sm px-2 py-2 transition-colors duration-150 hover:bg-surface-2",
          "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
          collapsed && "justify-center px-0",
        )}
      >
        <Avatar className="size-8">
          <AvatarFallback className="text-xs">{initials(user.name)}</AvatarFallback>
        </Avatar>
        {!collapsed && (
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.clinicName}</p>
          </div>
        )}
      </Link>
      <SignOutButton collapsed={collapsed} />
    </div>
  );
}

function SignOutButton({ collapsed }: { collapsed: boolean }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function signOut() {
    setLoading(true);
    await authClient.signOut();
    router.push("/login");
  }

  const btn = (
    <button
      type="button"
      onClick={signOut}
      disabled={loading}
      aria-label={collapsed ? "Sair" : undefined}
      className={cn(
        "flex h-11 w-full items-center gap-3 rounded-sm px-3 text-sm text-text-2 transition-colors duration-150 hover:bg-surface-2 hover:text-danger",
        "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:opacity-40",
        collapsed && "justify-center px-0",
      )}
    >
      <LogOut aria-hidden className="size-5 shrink-0" strokeWidth={1.5} />
      {!collapsed && <span>Sair</span>}
    </button>
  );

  return collapsed ? (
    <Tooltip>
      <TooltipTrigger asChild>{btn}</TooltipTrigger>
      <TooltipContent side="right">Sair</TooltipContent>
    </Tooltip>
  ) : (
    btn
  );
}

/* ─────────────────────────────── Topbar ──────────────────────────────── */

function Topbar({
  user,
  clinics,
  activeClinicId,
  notifications,
  announcements,
  collapsed,
  onToggleCollapsed,
}: {
  user: ShellUser;
  clinics: ShellClinic[];
  activeClinicId: string;
  notifications: ShellNotifications;
  announcements: ShellAnnouncements;
  collapsed: boolean;
  onToggleCollapsed: () => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [scrolled, setScrolled] = useState(false);
  // No mobile a busca vira um ícone que expande o campo.
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    if (query.trim()) {
      router.push(`/pacientes?q=${encodeURIComponent(query.trim())}`);
      setSearchOpen(false);
    }
  }

  const searchInput = (
    <>
      <Search
        aria-hidden
        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
        strokeWidth={1.5}
      />
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Buscar paciente, consulta"
        placeholder="Buscar paciente, consulta…"
        className="h-11 w-full rounded-sm border border-transparent bg-surface-2 pl-9 pr-3 text-sm text-text placeholder:text-muted transition-colors focus-visible:border-primary focus-visible:bg-input-bg focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
      />
    </>
  );

  return (
    <header
      className={cn(
        "sticky top-0 z-30 flex h-16 items-center gap-2 border-b bg-surface px-4 transition-[border-color,box-shadow] sm:px-6 lg:px-8",
        scrolled ? "border-border shadow-sm" : "border-border/60",
      )}
    >
      {/* Logo no mobile (a sidebar some). */}
      <Link href="/" aria-label="Zyma, Início" className="mr-1 rounded-sm text-primary lg:hidden">
        <ZymaIcon className="h-7 w-7" />
      </Link>

      {/* Toggle de colapsar — à esquerda da busca (handoff §1). */}
      <button
        type="button"
        onClick={onToggleCollapsed}
        aria-label={collapsed ? "Expandir menu lateral" : "Recolher menu lateral"}
        className="hidden size-11 items-center justify-center rounded-sm text-text-2 transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring lg:inline-flex"
      >
        {collapsed ? (
          <PanelLeftOpen aria-hidden className="size-4" strokeWidth={1.5} />
        ) : (
          <PanelLeftClose aria-hidden className="size-4" strokeWidth={1.5} />
        )}
      </button>

      {/* ≥sm: campo de busca sempre visível. */}
      <form role="search" onSubmit={submitSearch} className="relative hidden flex-1 sm:block sm:max-w-md">
        {searchInput}
      </form>

      <div className="ml-auto flex items-center gap-0.5">
        {/* <sm: ícone de busca que expande o campo por cima do topbar. */}
        <button
          type="button"
          aria-label="Buscar"
          aria-expanded={searchOpen}
          onClick={() => setSearchOpen(true)}
          className="inline-flex size-11 items-center justify-center rounded-sm text-text-2 transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring sm:hidden"
        >
          <Search aria-hidden className="size-4" strokeWidth={1.5} />
        </button>
        <ThemeToggle />
        <NotificationsMenu notifications={notifications} announcements={announcements} />
        <UserMenu user={user} clinics={clinics} activeClinicId={activeClinicId} />
      </div>

      {searchOpen && (
        <form
          role="search"
          onSubmit={submitSearch}
          className="absolute inset-x-0 top-0 z-10 flex h-16 items-center gap-1 border-b border-border bg-surface px-3 sm:hidden"
        >
          <div className="relative flex-1">{searchInput}</div>
          <button
            type="button"
            aria-label="Fechar busca"
            onClick={() => setSearchOpen(false)}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-sm text-text-2 transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            <X aria-hidden className="size-4" strokeWidth={1.5} />
          </button>
        </form>
      )}
    </header>
  );
}

/**
 * Tempo relativo curto ("agora", "há 2h", "há 3d") — o baseline de
 * `tipo_ui=notificacoes` pede.
 *
 * Duração, não data de parede: por isso não passa pelos helpers de fuso da
 * clínica (`@/lib/date-format`). A diferença entre dois instantes é a mesma em
 * qualquer fuso, e a regra de ESLint da B9 existe para o caso oposto — formatar
 * um dia/hora no fuso do processo.
 *
 * Acima de uma semana volta à data absoluta: "há 34d" não é uma informação que
 * alguém use, e a data ainda dá contexto.
 */
function tempoRelativo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "agora";
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min}min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h}h`;
  const d = Math.floor(h / 24);
  if (d <= 7) return `há ${d}d`;
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" }).format(
    new Date(iso),
  );
}

function NotificationsMenu({
  notifications,
  announcements,
}: {
  notifications: ShellNotifications;
  announcements: ShellAnnouncements;
}) {
  const router = useRouter();
  const { items, unread } = notifications;
  const [avisos, setAvisos] = useState(announcements.items);
  const [dispensando, setDispensando] = useState<string | null>(null);
  const [erroDispensar, setErroDispensar] = useState<string | null>(null);
  /** Quantos avisos foram dispensados NESTA sessão do menu (ver `naoLidos`). */
  const [dispensadosAgora, setDispensadosAgora] = useState(0);

  // O servidor é a fonte: um aviso arquivado enquanto o menu estava aberto some
  // no próximo render, sem erro (caso alternativo da SPEC).
  useEffect(() => {
    setAvisos(announcements.items);
    setDispensadosAgora(0);
  }, [announcements.items]);

  /*
   * O badge soma as duas fontes, e o rótulo do gatilho também: para quem usa
   * leitor de tela, "3 não lidas" precisa bater com o número que aparece.
   *
   * A parcela dos avisos é `announcements.naoLidos`, do SERVIDOR — não
   * `avisos.length`. A lista é cortada em `ANNOUNCEMENT_BELL_LIMIT` (3) para
   * não empurrar as notificações da clínica para fora da vista, então
   * `avisos.length` diria "3" com dez avisos ativos. O que a pessoa precisa
   * saber é quantos existem, não quantos couberam.
   *
   * O desconto de `dispensadosAgora` é o que mantém o número honesto enquanto o
   * menu está aberto: `announcements` só muda no próximo render do servidor, e
   * até lá o badge continuaria contando o que ela acabou de dispensar.
   */
  const naoLidos = unread + Math.max(0, announcements.naoLidos - dispensadosAgora);

  function dispensar(id: string) {
    setDispensando(id);
    setErroDispensar(null);
    void dismissAnnouncementAction(id).then((r) => {
      setDispensando(null);
      // Otimista só no sucesso: se a gravação falhou, o aviso continua ali. Some
      // da tela sem ter sumido do banco seria a pior das duas saídas — ele
      // voltaria no próximo carregamento sem explicação nenhuma.
      if (r.ok) {
        setAvisos((atual) => atual.filter((a) => a.id !== id));
        setDispensadosAgora((n) => n + 1);
        return;
      }
      setErroDispensar(r.error ?? "Não foi possível dispensar o aviso agora.");
    });
  }

  const vazio = items.length === 0 && avisos.length === 0;

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        // Abrir o sino marca as notificações da CLÍNICA como lidas (o badge some
        // no próximo render). Os avisos de plataforma NÃO: eles saem por
        // dispensar explícito, que é o que grava `AnnouncementRead` e sustenta a
        // métrica de leitura. Marcar em massa ao abrir diria que todo mundo leu
        // todo aviso que já passou pela tela.
        if (open && unread > 0) void markNotificationsRead();
      }}
    >
      <DropdownMenuTrigger
        aria-label={
          naoLidos > 0
            ? `Notificações: ${naoLidos} não lida${naoLidos > 1 ? "s" : ""}`
            : "Notificações"
        }
        className="relative inline-flex size-11 items-center justify-center rounded-sm text-text-2 transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring data-[state=open]:bg-surface-2"
      >
        <Bell aria-hidden className="size-4" strokeWidth={1.5} />
        {naoLidos > 0 && (
          <span
            aria-hidden
            className="absolute right-2.5 top-2.5 flex size-4 items-center justify-center rounded-full bg-danger text-[0.625rem] font-bold leading-none text-white dark:text-[#4a1010]"
          >
            {naoLidos > 9 ? "9+" : naoLidos}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel>Notificações</DropdownMenuLabel>
        {vazio ? (
          <div className="flex flex-col items-center gap-1.5 px-4 py-6 text-center">
            <BellOff aria-hidden className="size-5 text-muted" strokeWidth={1.5} />
            <p className="text-sm font-medium text-text">Tudo em dia</p>
            {/* B52: corpo de texto vive no piso da escala (`small`/14px). O
                `overline`/12px é eyebrow em caixa alta, não parágrafo. */}
            <p className="text-small text-text-2">
              Avisamos aqui sobre as consultas do dia e retornos que se aproximam.
            </p>
          </div>
        ) : (
          <div className="max-h-80 overflow-y-auto">
            {/*
              As notificações da CLÍNICA vêm primeiro, sempre. Não é ordem
              cronológica: é hierarquia de urgência. "Você tem 4 consultas hoje"
              precisa ser vista antes de uma novidade do produto, e um aviso de
              plataforma recém-publicado no topo empurraria a agenda do dia para
              fora da dobra do menu.
            */}
            {items.map((n) => (
              <DropdownMenuItem
                key={n.id}
                className="items-start gap-2.5 py-2.5"
                onSelect={() => {
                  if (n.href) router.push(n.href);
                }}
              >
                <span
                  aria-hidden
                  className={cn(
                    "mt-1.5 size-2 shrink-0 rounded-full",
                    n.read ? "bg-border" : "bg-primary",
                  )}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-start justify-between gap-2">
                    <span className="block text-sm font-semibold leading-snug text-text">
                      {n.title}
                    </span>
                    <span className="shrink-0 text-xs text-muted">
                      {tempoRelativo(n.createdAtISO)}
                    </span>
                  </span>
                  {/*
                    B52 — a passada única nos DOIS itens do menu.

                    O corpo estava em `text-xs` (12px), fora da escala do DS: o
                    menor corpo é `small`/14px, e `overline`/12px é eyebrow em
                    caixa alta. O §4.1 nomeia o público como "médico de 50+,
                    alguns com baixa visão, no celular".

                    O bug avisava que meia correção é PIOR que nenhuma, e a
                    previsão se cumpriu: o `AnnouncementItem` (o aviso de
                    plataforma, logo abaixo neste mesmo menu) já entrega o corpo
                    em `text-small`, e esta notificação irmã ficou dois pixels
                    menor — divergência tipográfica a 40px de distância. O
                    carimbo de tempo continua em `text-xs` de propósito: ali o
                    papel É de metadado, e o `AnnouncementItem` faz igual.
                  */}
                  <span className="mt-0.5 block text-small leading-normal text-text-2">
                    {n.body}
                  </span>
                </span>
              </DropdownMenuItem>
            ))}

            {avisos.length > 0 && (
              <>
                {items.length > 0 && <DropdownMenuSeparator />}
                <DropdownMenuLabel className="text-xs font-medium text-muted">
                  Da Zyma
                </DropdownMenuLabel>
                {/*
                  CADA AVISO SÃO DOIS `DropdownMenuItem`, e a razão é de teclado.

                  A primeira versão punha o item num `<div>` solto, com o link e
                  o "Dispensar" dentro dele — raciocínio: o `DropdownMenuItem`
                  fecha o menu ao ser selecionado, e o aviso tem dois alvos. O
                  gate `acessibilidade` reprovou com impacto `critical`: este
                  conteúdo vive num `role="menu"`, o Radix faz `preventDefault`
                  no Tab e o `RovingFocusGroup` só percorre filhos registrados
                  como `MenuItem`. Nem Tab nem seta alcançavam o botão, e o axe
                  acusava `aria-required-children` (WCAG 1.3.1). Dispensar é
                  requisito da SPEC e só o mouse dispensava.

                  A saída não é abrir mão do menu, é usá-lo direito:

                  · o aviso INTEIRO vira um item — `asChild` sobre um `<a>`
                    quando há link (o Radix põe `role="menuitem"` na âncora, o
                    que é filho válido de menu), ou um item comum sem ação
                    quando não há;
                  · "Dispensar" vira um item IRMÃO, com `preventDefault` no
                    `onSelect` para o menu não fechar — que era a preocupação
                    original, resolvida sem sair da semântica.

                  `title` e `body` são texto puro e entram como filhos de JSX —
                  o escape do XSS (D56) mora no `AnnouncementItem`, que agora é
                  puramente apresentacional.
                */}
                {avisos.map((a) => {
                  /*
                   * O `id` do aviso (cuid) serve de prefixo dos `id` internos.
                   * `useId` não serve aqui — isto está dentro de um `map`, e
                   * hook em laço não existe.
                   */
                  const conteudo = (
                    <AnnouncementItem
                      idPrefix={`aviso-${a.id}`}
                      kind={a.kind}
                      title={a.title}
                      body={a.body}
                      linkLabel={a.linkUrl ? a.linkLabel : null}
                      meta={tempoRelativo(a.entregueEmISO)}
                    />
                  );
                  /*
                   * NOME acessível = título (+ rótulo do link). DESCRIÇÃO = o
                   * corpo.
                   *
                   * Sem isso, o nome do `menuitem` é todo o texto concatenado —
                   * e o corpo vai a 2.000 caracteres. `menuitem` é atômico: não
                   * dá para pausar, pular por frase nem reler, e cada seta relê
                   * o parágrafo inteiro do começo. Como descrição, o corpo é
                   * anunciado à parte e é interrompível.
                   */
                  const rotulado = {
                    "aria-labelledby": a.linkUrl
                      ? `aviso-${a.id}-titulo aviso-${a.id}-link`
                      : `aviso-${a.id}-titulo`,
                    "aria-describedby": `aviso-${a.id}-corpo`,
                  };
                  return (
                    <React.Fragment key={a.id}>
                      {a.linkUrl ? (
                        <DropdownMenuItem asChild className="items-start py-2.5">
                          <a
                            href={a.linkUrl}
                            target="_blank"
                            /* NUNCA remover: sem `noopener`, a página aberta
                               alcança o `window.opener` do app clínico e pode
                               redirecioná-lo — phishing sem nem precisar de
                               XSS. A URL já passou por `parseHttpsUrl` na
                               resolução (`lib/announcements.ts`). */
                            rel="noopener noreferrer"
                            {...rotulado}
                          >
                            {conteudo}
                          </a>
                        </DropdownMenuItem>
                      ) : (
                        /* Sem link não há para onde ir: o item existe para ser
                           lido e alcançado por teclado, e `preventDefault`
                           impede que Enter feche o menu sem fazer nada. */
                        <DropdownMenuItem
                          className="items-start py-2.5"
                          onSelect={(e) => e.preventDefault()}
                          {...rotulado}
                        >
                          {conteudo}
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem
                        // `min-h-11`: o base do item é 40px e o piso de toque
                        // do DS §4.1 é 44. O item do aviso é multilinha e já
                        // passa disso; só o Dispensar precisava da altura.
                        className="min-h-11 gap-1.5 py-2 pl-[1.375rem] text-small font-medium text-text-2"
                        aria-disabled={dispensando === a.id || undefined}
                        aria-busy={dispensando === a.id}
                        onSelect={(e) => {
                          // Dispensar NÃO fecha o sino: a pessoa costuma
                          // dispensar mais de um de uma vez, e reabrir o menu a
                          // cada um é atrito puro.
                          e.preventDefault();
                          if (dispensando === a.id) return;
                          dispensar(a.id);
                        }}
                      >
                        {dispensando === a.id ? (
                          <Loader2 aria-hidden className="size-3.5 animate-spin" />
                        ) : (
                          <X aria-hidden className="size-3.5" strokeWidth={2} />
                        )}
                        Dispensar{" "}
                        {/* O nome completo do alvo: numa lista de três avisos,
                            "Dispensar" três vezes não diz qual é qual. O
                            espaço antes do `sr-only` não é enfeite — sem ele o
                            nome computado sai "DispensarManutenção". */}
                        <span className="sr-only">{a.title}</span>
                      </DropdownMenuItem>
                    </React.Fragment>
                  );
                })}

                {/*
                  A falha do dispensar precisa APARECER. Antes, a action
                  devolvia `{ok:false, error}` e o shell apenas não removia o
                  item: a pessoa clicava e nada acontecia, sem nenhuma pista de
                  que a gravação tinha falhado.
                */}
                {erroDispensar && (
                  <p role="alert" className="px-2 py-1.5 text-small text-danger">
                    {erroDispensar}
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function UserMenu({
  user,
  clinics,
  activeClinicId,
}: {
  user: ShellUser;
  clinics: ShellClinic[];
  activeClinicId: string;
}) {
  const router = useRouter();
  const { switching, targetId, switchTo } = useClinicSwitch();
  // Só faz sentido oferecer troca para quem tem mais de uma clínica.
  const canSwitch = clinics.length > 1;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Menu do usuário"
        className="inline-flex size-11 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
      >
        <Avatar>
          <AvatarFallback>{initials(user.name)}</AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuLabel className="max-w-64">
          <span className="block truncate text-text">{user.name}</span>
          <span className="block truncate font-normal">{user.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {/*
          Troca de clínica (B4, ação 2). Aparece só para quem tem mais de um
          vínculo ativo. Item ativo fica desabilitado com um check; os demais
          trocam o tenant e recarregam (useClinicSwitch faz navegação dura). O
          preventDefault mantém o menu aberto para o spinner ser visto antes do
          reload.
        */}
        {canSwitch && (
          <>
            <DropdownMenuLabel className="font-normal text-muted">Clínica</DropdownMenuLabel>
            <DropdownMenuGroup>
              {clinics.map((c) => {
                const active = c.id === activeClinicId;
                const loading = switching && targetId === c.id;
                return (
                  <DropdownMenuItem
                    key={c.id}
                    disabled={active || switching}
                    className={active ? "[&_svg]:text-primary" : undefined}
                    onSelect={(e) => {
                      e.preventDefault();
                      if (!active && !switching) switchTo(c.id);
                    }}
                  >
                    {loading ? (
                      <Loader2 aria-hidden className="animate-spin" />
                    ) : (
                      <Building2 aria-hidden />
                    )}
                    <span className="flex-1 truncate">{c.name}</span>
                    {active && <Check aria-hidden />}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
          </>
        )}
        {/* Apontava para /ajustes, que não tinha nada de perfil (e é só de
            ADMIN). Agora leva ao lugar certo — Épico 20, Bloco 2. */}
        <DropdownMenuItem onSelect={() => router.push("/ajustes/perfil")}>
          <UserRound aria-hidden />
          Meu perfil
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="text-danger focus:text-danger [&_svg]:text-danger"
          onSelect={async () => {
            await authClient.signOut();
            router.push("/login");
          }}
        >
          <LogOut aria-hidden />
          Sair
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ─────────────────────────── Tab bar (mobile) ────────────────────────── */

function MobileTabBar({ user }: { user: ShellUser }) {
  const pathname = usePathname();
  const router = useRouter();
  const items = navItemsFor(user.role);
  const primary = items.slice(0, 4);
  const rest = items.slice(4);

  return (
    <nav
      aria-label="Navegação principal"
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {primary.map((item) => {
        const active = isActivePath(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-14 flex-col items-center justify-center gap-0.5 text-[0.6875rem] transition-colors",
              "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring",
              active ? "font-semibold text-primary" : "text-muted",
            )}
          >
            <item.icon aria-hidden className="size-5" strokeWidth={active ? 2 : 1.5} />
            {item.label}
          </Link>
        );
      })}
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="Mais opções"
          className="flex h-14 flex-col items-center justify-center gap-0.5 text-[0.6875rem] text-muted focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring"
        >
          <ChevronUp aria-hidden className="size-5" strokeWidth={1.5} />
          Mais
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top">
          {rest.map((item) => (
            <DropdownMenuItem key={item.href} onSelect={() => router.push(item.href)}>
              <item.icon aria-hidden />
              {item.label}
            </DropdownMenuItem>
          ))}
          {rest.length > 0 && <DropdownMenuSeparator />}
          {/* No celular a sidebar não existe, então este menu é o único
              caminho para o perfil além do avatar do topbar. */}
          <DropdownMenuItem onSelect={() => router.push("/ajustes/perfil")}>
            <UserRound aria-hidden />
            Meu perfil
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-danger focus:text-danger [&_svg]:text-danger"
            onSelect={async () => {
              await authClient.signOut();
              router.push("/login");
            }}
          >
            <LogOut aria-hidden />
            Sair
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </nav>
  );
}
