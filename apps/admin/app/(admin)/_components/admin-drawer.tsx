"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { ZymaIcon } from "@repo/ui/brand";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@repo/ui/sheet";
import { AdminNav } from "./admin-nav";
import { SignOutButton } from "./sign-out-button";

/**
 * O menu do mobile (sprint 5) — o que substitui a tira horizontal rolável.
 *
 * Ver o docblock de `admin-nav.tsx` para o porquê do drawer em vez de tab bar.
 * Aqui fica só a mecânica:
 *
 *   - o gatilho é um `<button>` de 44px com nome acessível e `aria-expanded`
 *     vindo do próprio Radix — hambúrguer sem nome é o alvo mais comum de
 *     auditoria de leitor de tela;
 *   - cada item da nav é um `SheetClose`, então navegar fecha o painel
 *     (`admin-nav.tsx`, variante `drawer`);
 *   - o `useEffect` de fechamento por `pathname` é o CINTO de segurança do
 *     caso que o `SheetClose` não cobre: voltar/avançar no navegador troca a
 *     rota sem passar por clique nenhum, e o drawer ficaria aberto sobre uma
 *     tela que o usuário já trocou.
 *
 * Foco, Esc, scroll travado e devolução do foco ao gatilho vêm do `Sheet` —
 * inclusive o mecanismo do B75, que este componente não pode desfazer.
 */
export function AdminDrawer({ email }: { email: string }) {
  const [aberto, setAberto] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    setAberto(false);
  }, [pathname]);

  return (
    <Sheet open={aberto} onOpenChange={setAberto}>
      <SheetTrigger
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-sm text-text-2 transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        aria-label="Abrir o menu de navegação"
      >
        <Menu aria-hidden className="size-6" strokeWidth={1.75} />
      </SheetTrigger>

      <SheetContent side="left" className="p-0">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <ZymaIcon aria-hidden className="size-6 text-primary" />
            Zyma Admin
          </SheetTitle>
        </SheetHeader>

        <AdminNav variant="drawer" />

        {/* Identidade e saída no pé, como na sidebar do desktop: um só lugar
            canônico para "quem sou eu" e "sair" nas duas formas do shell. */}
        <div className="mt-auto flex flex-col gap-2 border-t border-border p-3">
          <p className="truncate px-3 text-small text-muted" title={email}>
            {email}
          </p>
          <SignOutButton />
        </div>
      </SheetContent>
    </Sheet>
  );
}
