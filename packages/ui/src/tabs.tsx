"use client";

import * as React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { cn } from "./cn";

/* Tabs — DS §2.7. Trigger ativo: surface + texto primary + peso 600. */

const Tabs = TabsPrimitive.Root;

function TabsList({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn(
        /*
         * ⚠️ B327 — A CAIXA CRESCE PARA O GATILHO CABER EM 44px, NÃO O CONTRÁRIO.
         *
         * Era `h-11` com `p-1`: `44 − 4 − 4 = 36`, então o gatilho preenchia a
         * caixa de conteúdo e sobrava um anel MORTO de 4px em cima e embaixo,
         * mais os 4px de `gap`. Tocar nessas faixas acerta a `TabsList`, que não
         * é controle — o toque simplesmente não faz nada.
         *
         * 36px passa a SC 2.5.8 do WCAG 2.2 (piso de 24px) e reprova a régua do
         * projeto, que é 44 e está escrita no `admin-nav.tsx`: *"o piso de toque
         * não cede à densidade — 24px é piso de PONTEIRO, outra coisa"*.
         *
         * `h-auto` em vez de um número: a altura passa a sair do gatilho + o
         * padding, e não há mais dois valores para manter em acordo. No desktop
         * o gatilho encolhe (`sm:h-9`) e a lista acompanha sozinha.
         */
        "inline-flex h-auto items-center gap-1 rounded-sm bg-surface-2 p-1 text-text-2",
        className,
      )}
      {...props}
    />
  );
}

function TabsTrigger({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        /*
         * 44px no TOQUE, 36 no ponteiro (B327). O piso de 44 existe para o dedo;
         * `sm:` é a largura a partir da qual o painel assume mouse, e lá a
         * densidade volta — é a mesma troca que o resto do design system faz.
         */
        "inline-flex h-11 items-center justify-center whitespace-nowrap rounded-[6px] px-3 text-sm font-medium transition-colors duration-150 sm:h-9",
        "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
        "disabled:pointer-events-none disabled:opacity-40",
        "data-[state=active]:bg-surface data-[state=active]:font-semibold data-[state=active]:text-primary data-[state=active]:shadow-sm",
        className,
      )}
      {...props}
    />
  );
}

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      className={cn(
        "mt-4 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
        className,
      )}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent };
