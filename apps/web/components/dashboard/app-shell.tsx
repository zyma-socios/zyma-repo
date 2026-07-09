"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  BellOff,
  ChevronUp,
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
import {
  DropdownMenu,
  DropdownMenuContent,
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
import { navItemsFor, isActivePath } from "./nav";

const COLLAPSE_KEY = "zyma.sidebar-collapsed";

export interface ShellUser {
  name: string;
  email: string;
  clinicName: string;
  role: Role;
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
  notifications,
  children,
}: {
  user: ShellUser;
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

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex min-h-dvh bg-bg text-text">
        <Sidebar user={user} collapsed={collapsed} />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar
            user={user}
            notifications={notifications}
            collapsed={collapsed}
            onToggleCollapsed={toggleCollapsed}
          />
          <main className="flex-1 px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-10">
            <div className="mx-auto w-full max-w-[1200px]">{children}</div>
          </main>
        </div>
        <MobileTabBar user={user} />
      </div>
    </TooltipProvider>
  );
}

/* ─────────────────────────────── Sidebar ─────────────────────────────── */

function Sidebar({ user, collapsed }: { user: ShellUser; collapsed: boolean }) {
  const pathname = usePathname();
  const items = navItemsFor(user.role);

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
          aria-label="Zyma — Início"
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
          const active = isActivePath(pathname, item.href);
          const link = (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex h-11 items-center gap-3 rounded-sm px-3 text-sm transition-colors duration-150",
                "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                active
                  ? "bg-sec-container font-semibold text-on-sec-container"
                  : "text-text-2 hover:bg-surface-2 hover:text-text",
                collapsed && "justify-center px-0",
              )}
            >
              {/* Cue não-cromático do item ativo: barrinha à esquerda. */}
              {active && (
                <span
                  aria-hidden
                  className="absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-primary"
                />
              )}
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

function SidebarFooter({ user, collapsed }: { user: ShellUser; collapsed: boolean }) {
  return (
    <div className="flex flex-col gap-1 border-t border-border p-2">
      <div className={cn("flex items-center gap-2.5 rounded-sm px-2 py-2", collapsed && "justify-center px-0")}>
        <Avatar className="size-8">
          <AvatarFallback className="text-xs">{initials(user.name)}</AvatarFallback>
        </Avatar>
        {!collapsed && (
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.clinicName}</p>
          </div>
        )}
      </div>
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
  notifications,
  collapsed,
  onToggleCollapsed,
}: {
  user: ShellUser;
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
      <Link href="/" aria-label="Zyma — Início" className="mr-1 rounded-sm text-primary lg:hidden">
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
        <UserMenu user={user} />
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
          unread > 0 ? `Notificações — ${unread} não lida${unread > 1 ? "s" : ""}` : "Notificações"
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

function UserMenu({ user }: { user: ShellUser }) {
  const router = useRouter();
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
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="max-w-56">
          <span className="block truncate text-text">{user.name}</span>
          <span className="block truncate font-normal">{user.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => router.push("/ajustes")}>
          <UserRound aria-hidden />
          Perfil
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
