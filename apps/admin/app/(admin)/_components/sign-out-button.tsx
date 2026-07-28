"use client";

import { LogOut } from "lucide-react";
import { cn } from "@repo/ui/cn";
import { signOut } from "@/lib/admin-auth-client";

/**
 * Botão de logout do Admin (Fase 0 do redesign).
 *
 * Até aqui o Admin não tinha saída explícita. Chama o `signOut` do cliente
 * Better Auth isolado do Admin (`@/lib/admin-auth-client`) e manda o operador
 * para `/login` — que fica FORA do grupo `(admin)`, então o gate não o barra.
 *
 * `window.location.href` (e não `router.push`) força um reload completo: garante
 * que qualquer estado/sessão em memória seja descartado após encerrar a sessão.
 *
 * `compact` alterna entre o item de rodapé da sidebar (ícone + rótulo) e o botão
 * só-ícone da barra mobile, reaproveitando o mesmo comportamento.
 */
export function SignOutButton({ compact = false }: { compact?: boolean }) {
  async function handleSignOut() {
    await signOut();
    window.location.href = "/login";
  }

  if (compact) {
    return (
      <button
        type="button"
        onClick={handleSignOut}
        aria-label="Sair"
        className="inline-flex size-11 items-center justify-center rounded-sm text-text-2 transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
      >
        <LogOut aria-hidden strokeWidth={1.75} className="size-5" />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleSignOut}
      className={cn(
        "flex h-[45px] w-full items-center gap-3 rounded-sm px-3 text-sm font-medium text-text-2 transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
      )}
    >
      <LogOut aria-hidden strokeWidth={1.75} className="size-6 shrink-0" />
      Sair
    </button>
  );
}
