"use client";

import * as React from "react";
import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu";
import { cn } from "./cn";

/* DropdownMenu — DS §2.8: surface flutuante, sombra sutil, radius md. */

const DropdownMenu = DropdownMenuPrimitive.Root;
const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger;
const DropdownMenuGroup = DropdownMenuPrimitive.Group;
const DropdownMenuPortal = DropdownMenuPrimitive.Portal;

function DropdownMenuContent({
  className,
  sideOffset = 6,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Content>) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        sideOffset={sideOffset}
        className={cn(
          "z-50 min-w-44 overflow-hidden rounded-md border border-border bg-surface p-1 text-text shadow-lg",
          "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 motion-reduce:animate-none",
          className,
        )}
        {...props}
      />
    </DropdownMenuPrimitive.Portal>
  );
}

function DropdownMenuItem({
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Item>) {
  return (
    <DropdownMenuPrimitive.Item
      className={cn(
        "relative flex min-h-10 cursor-default select-none items-center gap-2 rounded-[6px] px-2.5 py-2 text-sm outline-none transition-colors",
        "focus:bg-surface-2 focus:text-text data-[disabled]:pointer-events-none data-[disabled]:opacity-40",
        /*
         * ⚠️ `[&>svg]`, FILHO DIRETO — não `[&_svg]` (B51).
         *
         * O seletor DESCENDENTE tem especificidade (0,1,1) e vencia o
         * `size-3.5`/`currentColor` aplicado no PRÓPRIO ícone de qualquer
         * conteúdo composto posto dentro do item (0,1,0). O `AnnouncementItem`
         * saía cinza e 16px no sino e colorido e 14px na prévia do painel — o
         * mesmo componente com dois desenhos, quebrando a invariante do sprint 2
         * de que a prévia É a entrega.
         *
         * O sintoma estava espalhado: cinco call-sites escrevem
         * `[&_svg]:text-primary`/`text-danger` só para vencer este `text-muted`.
         * Eles continuam funcionando (filho direto também é descendente), e
         * viram redundância a limpar, não regressão.
         *
         * O escopo certo é o ícone do PRÓPRIO item — que é o que o padrão
         * pretendia. Ícone dentro de componente aninhado passa a mandar em si.
         */
        "[&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted",
        className,
      )}
      {...props}
    />
  );
}

function DropdownMenuSeparator({
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Separator>) {
  return (
    <DropdownMenuPrimitive.Separator
      className={cn("-mx-1 my-1 h-px bg-border", className)}
      {...props}
    />
  );
}

function DropdownMenuLabel({
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Label>) {
  return (
    <DropdownMenuPrimitive.Label
      className={cn("px-2.5 py-1.5 text-xs font-semibold text-muted", className)}
      {...props}
    />
  );
}

export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
  DropdownMenuGroup,
  DropdownMenuPortal,
};
