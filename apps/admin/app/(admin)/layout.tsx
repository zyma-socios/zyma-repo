import Link from "next/link";
import { requireAdminContext } from "@/lib/admin-context";

/**
 * Gate de TODO o painel do Admin (Sprint 4, `file_structure`).
 *
 * `requireAdminContext()` no topo é a única barreira de entrada das telas
 * autenticadas: sem sessão ou sem 2FA ele já faz `redirect("/login")` antes de
 * qualquer render. O `login` fica FORA deste grupo `(admin)`, por isso não é
 * gateado. Route groups não adicionam segmento de URL, então `(admin)/page.tsx`
 * resolve em `/` (e redireciona para `/clientes`), e `(admin)/clientes` em
 * `/clientes`.
 *
 * O shell é enxuto de propósito — ferramenta interna: uma barra com a marca, a
 * navegação ("Clientes" e "Planos") e a identidade do operador logado.
 */
export default async function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const ctx = await requireAdminContext();

  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-6">
            <Link
              href="/clientes"
              className="rounded-sm text-sm font-semibold text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              Zyma Admin
            </Link>
            <nav aria-label="Navegação principal" className="flex items-center gap-4">
              <Link
                href="/clientes"
                className="rounded-sm px-1 py-1 text-sm font-medium text-text-2 transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                Clientes
              </Link>
              <Link
                href="/planos"
                className="rounded-sm px-1 py-1 text-sm font-medium text-text-2 transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                Planos
              </Link>
            </nav>
          </div>
          <p className="truncate text-sm text-muted" title={ctx.adminUser.email}>
            {ctx.adminUser.email}
          </p>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {children}
      </main>
    </div>
  );
}
