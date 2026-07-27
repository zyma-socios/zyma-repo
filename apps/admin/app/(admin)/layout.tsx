import Link from "next/link";
import { ZymaIcon } from "@repo/ui/brand";
import { ThemeToggle } from "@repo/ui/theme";
import { requireAdminContext } from "@/lib/admin-context";
import { AdminNav } from "./_components/admin-nav";
import { SignOutButton } from "./_components/sign-out-button";

/**
 * Gate e shell de TODO o painel do Admin (Sprint 4, `file_structure`).
 *
 * `requireAdminContext()` no topo é a única barreira de entrada das telas
 * autenticadas: sem sessão ou sem 2FA ele já faz `redirect("/login")` antes de
 * qualquer render. Por isso este layout PRECISA continuar server-side — nunca
 * `"use client"`. O `login` fica FORA deste grupo `(admin)`, então não é gateado.
 * Route groups não adicionam segmento de URL: `(admin)/page.tsx` resolve em `/`,
 * `(admin)/clientes` em `/clientes`.
 *
 * Ferramenta interna, moldura enxuta: uma sidebar vertical (desktop) com a
 * marca, a navegação e a identidade do operador; no mobile, a mesma coisa
 * colapsa numa barra superior compacta. O estado ativo da nav depende da URL,
 * então ele é o único pedaço interativo — isolado no Client Component
 * `AdminNav`, que este server component apenas renderiza.
 */
export default async function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const ctx = await requireAdminContext();
  const email = ctx.adminUser.email;

  return (
    <div className="flex min-h-dvh flex-col bg-bg lg:flex-row">
      {/* Barra superior — só mobile/tablet (< lg). */}
      <header className="flex flex-col gap-3 border-b border-border bg-surface px-4 py-3 lg:hidden">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 rounded-sm focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            <ZymaIcon aria-hidden className="size-6 text-primary" />
            <span className="text-sm font-semibold text-text">Zyma Admin</span>
          </Link>
          <p className="ml-auto min-w-0 truncate text-xs text-muted" title={email}>
            {email}
          </p>
          <div className="flex shrink-0 items-center gap-1">
            <ThemeToggle />
            <SignOutButton compact />
          </div>
        </div>
        <div className="-mx-4 overflow-x-auto px-4">
          <div className="min-w-max">
            <AdminNav orientation="horizontal" />
          </div>
        </div>
      </header>

      {/* Sidebar — desktop (lg+), 290px. */}
      <aside className="hidden w-[290px] shrink-0 flex-col border-r border-border bg-surface lg:flex">
        <div className="flex items-center justify-between gap-2 px-7 py-5">
          <Link
            href="/"
            className="flex items-center gap-2 rounded-sm focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            <ZymaIcon aria-hidden className="size-7 text-primary" />
            <span className="text-sm font-semibold text-text">Zyma Admin</span>
          </Link>
          <ThemeToggle />
        </div>

        <div className="px-4 py-2">
          <AdminNav orientation="vertical" />
        </div>

        {/* Rodapé: identidade do operador + logout, ancorados na base. */}
        <div className="mt-auto flex flex-col gap-2 border-t border-border px-4 py-4">
          <p className="truncate px-3 text-xs text-muted" title={email}>
            {email}
          </p>
          <SignOutButton />
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
          {children}
        </div>
      </main>
    </div>
  );
}
