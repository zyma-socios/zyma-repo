"use client";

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
import type { Role } from "@repo/contracts";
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

export function AppShell({
  user,
  clinics,
  activeClinicId,
  notifications,
  children,
}: {
  user: ShellUser;
  clinics: ShellClinic[];
  activeClinicId: string;
  notifications: ShellNotifications;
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
  collapsed,
  onToggleCollapsed,
}: {
  user: ShellUser;
  clinics: ShellClinic[];
  activeClinicId: string;
  notifications: ShellNotifications;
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
        <NotificationsMenu notifications={notifications} />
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

function NotificationsMenu({ notifications }: { notifications: ShellNotifications }) {
  const router = useRouter();
  const { items, unread } = notifications;

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        // Abrir o sino marca tudo como lido (o badge some no próximo render).
        if (open && unread > 0) void markNotificationsRead();
      }}
    >
      <DropdownMenuTrigger
        aria-label={
          unread > 0 ? `Notificações: ${unread} não lida${unread > 1 ? "s" : ""}` : "Notificações"
        }
        className="relative inline-flex size-11 items-center justify-center rounded-sm text-text-2 transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring data-[state=open]:bg-surface-2"
      >
        <Bell aria-hidden className="size-4" strokeWidth={1.5} />
        {unread > 0 && (
          <span
            aria-hidden
            className="absolute right-2.5 top-2.5 flex size-4 items-center justify-center rounded-full bg-danger text-[0.625rem] font-bold leading-none text-white dark:text-[#4a1010]"
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel>Notificações</DropdownMenuLabel>
        {items.length === 0 ? (
          <div className="flex flex-col items-center gap-1.5 px-4 py-6 text-center">
            <BellOff aria-hidden className="size-5 text-muted" strokeWidth={1.5} />
            <p className="text-sm font-medium text-text">Tudo em dia</p>
            <p className="text-xs text-text-2">
              Avisamos aqui sobre as consultas do dia e retornos que se aproximam.
            </p>
          </div>
        ) : (
          <div className="max-h-80 overflow-y-auto">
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
                <span className="min-w-0">
                  <span className="block text-sm font-semibold leading-snug text-text">
                    {n.title}
                  </span>
                  <span className="mt-0.5 block text-xs leading-normal text-text-2">
                    {n.body}
                  </span>
                </span>
              </DropdownMenuItem>
            ))}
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
