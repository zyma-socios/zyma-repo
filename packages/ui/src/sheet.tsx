"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "./cn";
import { useRestoreFocusOnClose } from "./use-restore-focus";

/**
 * Sheet — painel que entra pela borda da tela. Mesma raiz do `Dialog` (Radix
 * Dialog), com foco preso, Esc, scroll travado atrás e devolução de foco.
 *
 * ## Por que existe, e por que não é "um Dialog com outra classe"
 *
 * O sprint 5 troca a navegação mobile do painel: abaixo de `lg` a sidebar virava
 * uma tira horizontal rolável, e com 5 itens ela nascia 181px fora da tela
 * (B50), num padrão que o dono reprovou (B57). A correção decidida é **drawer**,
 * não tab bar — o painel tem 5 telas e ganha a 6ª (Financeiro), e a régua
 * (`padroes-ui/shell-e-navegacao.md`) põe teto de 5 em tab bar mobile e
 * desaconselha a aba "Mais". Drawer não tem teto.
 *
 * Um `DialogContent` com classes de lado não serve: ele é centralizado com
 * `-translate-x-1/2 -translate-y-1/2`, e transform é justamente o que a animação
 * de entrada precisa usar. Sobrescrever no call-site deixaria a decisão de
 * moldura espalhada por quem usa.
 *
 * ## O que este arquivo NÃO reinventa
 *
 * A devolução de foco ao gatilho é a mesma do `Dialog`: `useRestoreFocusOnClose`,
 * com `capturaDoGatilho` renderizado como **PRIMEIRO FILHO** do conteúdo. Isso
 * não é estilo — é o B75: o `onOpenAutoFocus` do Radix nunca dispara quando algo
 * lá dentro tem `autoFocus`, então a captura precisa acontecer na fase de
 * render, antes de qualquer commit. Diálogo novo herda o mecanismo; quem mover
 * essa linha reabre o B36 nas telas que usarem este componente.
 */

const Sheet = DialogPrimitive.Root;
const SheetTrigger = DialogPrimitive.Trigger;
const SheetClose = DialogPrimitive.Close;
const SheetPortal = DialogPrimitive.Portal;

/** Lado da tela por onde o painel entra. */
type SheetSide = "left" | "right";

const SIDE_POSITION: Record<SheetSide, string> = {
  left: "left-0 border-r sheet-enter-left",
  right: "right-0 border-l sheet-enter-right",
};

function SheetOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      className={cn("fixed inset-0 z-50 bg-black/50 sheet-overlay-enter", className)}
      {...props}
    />
  );
}

function SheetContent({
  className,
  children,
  side = "left",
  onCloseAutoFocus,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  side?: SheetSide;
}) {
  const { capturaDoGatilho, onCloseAutoFocusRestore } = useRestoreFocusOnClose();
  return (
    <SheetPortal>
      <SheetOverlay />
      <DialogPrimitive.Content
        className={cn(
          // `h-dvh` e não `h-screen`: no celular a barra de endereço come parte
          // da `100vh` e o rodapé do drawer (onde vive o "Sair") fica atrás dela.
          "fixed inset-y-0 z-50 flex h-dvh w-[17rem] max-w-[85vw] flex-col overflow-y-auto",
          "border-border bg-surface text-text shadow-lg",
          SIDE_POSITION[side],
          className,
        )}
        // Mesma composição do Dialog: o caller decide primeiro, o restore depois.
        onCloseAutoFocus={(evento) => {
          onCloseAutoFocus?.(evento);
          onCloseAutoFocusRestore(evento);
        }}
        {...props}
      >
        {/* B75: primeiro filho de propósito. Ver `use-restore-focus`. */}
        {capturaDoGatilho}
        {children}
        <DialogPrimitive.Close
          aria-label="Fechar o menu"
          className="absolute right-2 top-2 inline-flex size-11 items-center justify-center rounded-sm text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          <X aria-hidden className="size-5" strokeWidth={1.5} />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </SheetPortal>
  );
}

function SheetHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("flex flex-col gap-1 border-b border-border px-4 py-4 pr-14", className)}
      {...props}
    />
  );
}

function SheetTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      className={cn("text-body font-semibold leading-tight text-text", className)}
      {...props}
    />
  );
}

function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      className={cn("text-small text-text-2", className)}
      {...props}
    />
  );
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetPortal,
  SheetOverlay,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
};
