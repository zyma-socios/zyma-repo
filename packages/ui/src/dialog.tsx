"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "./cn";
import { useRestoreFocusOnClose } from "./use-restore-focus";

/* Dialog — DS §2.8: radius xl, sombra sutil, focus trap, Esc fecha. */

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogClose = DialogPrimitive.Close;
const DialogPortal = DialogPrimitive.Portal;

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      className={cn(
        "fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=open]:fade-in-0 motion-reduce:animate-none",
        className,
      )}
      {...props}
    />
  );
}

function DialogContent({
  className,
  children,
  onCloseAutoFocus,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content>) {
  const { capturaDoGatilho, onCloseAutoFocusRestore } = useRestoreFocusOnClose();
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        className={cn(
          "fixed left-1/2 top-1/2 z-50 flex max-h-[90dvh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-xl border border-border bg-surface p-6 text-text shadow-lg",
          className,
        )}
        // B36: devolve o foco a quem abriu (ver `use-restore-focus`).
        onCloseAutoFocus={(evento) => {
          onCloseAutoFocus?.(evento); // o caller decide primeiro
          onCloseAutoFocusRestore(evento);
        }}
        {...props}
      >
        {/* B75: primeiro filho de propósito — a captura precisa renderizar
            antes de qualquer `autoFocus` lá dentro. Ver `use-restore-focus`. */}
        {capturaDoGatilho}
        {children}
        <DialogPrimitive.Close
          aria-label="Fechar"
          className="absolute right-3 top-3 inline-flex size-11 items-center justify-center rounded-sm text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          <X aria-hidden className="size-5" strokeWidth={1.5} />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

function DialogHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col gap-1.5 pr-10", className)} {...props} />;
}

function DialogFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        /*
         * ⚠️ B270 — O RODAPÉ NÃO ROLA JUNTO, E ISSO É SOBRE FORMULÁRIO LONGO.
         *
         * Medido no diálogo de custos a 375×812 com cinco faixas: conteúdo de
         * **1.593px** contra 729px de janela ⇒ 864px de rolagem interna, com o
         * "Salvar" em y=1.514 — **785px abaixo da dobra**. A 320px vai a 1.089px
         * de rolagem. Somado ao erro global no topo, o ciclo de correção virava:
         * rolar até o fim para enviar → rolar até o topo para ler o erro →
         * rolar até o fim de novo.
         *
         * O `DialogContent` já é `flex-col` + `overflow-y-auto`, então o
         * `sticky` cola no rodapé da caixa de rolagem sem mudar mais nada. O
         * fundo e a margem negativa com padding devolvem a sangria do `p-6` do
         * container — sem eles o conteúdo passaria por baixo, translúcido.
         *
         * Diálogo curto não muda: `sticky` sem overflow é `static` na prática.
         */
        "sticky bottom-0 -mx-6 -mb-6 mt-2 flex flex-col-reverse gap-2 border-t border-border bg-surface px-6 py-4",
        "sm:flex-row sm:justify-end",
        className,
      )}
      {...props}
    />
  );
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      className={cn("text-lg font-bold leading-tight text-text", className)}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      className={cn("text-sm text-text-2", className)}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogTrigger,
  DialogClose,
  DialogPortal,
  DialogOverlay,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
