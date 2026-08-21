"use client";

import * as React from "react";
import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "./cn";

/*
 * Select — DS §2.2 (shadcn). Mesmo tratamento do Input: fundo input-bg,
 * borda verde, foco com anel; conteúdo flutuante em surface (DS §2.8).
 */

/**
 * ☠️ B63 — O FUNDO ESCONDIDO PELO `Select` CONTINUAVA FOCÁVEL.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O DEFEITO, MEDIDO NO NAVEGADOR
 *
 * O Radix esconde o resto da página com `aria-hidden="true"` (o `hideOthers` do
 * pacote `aria-hidden`) e **não** a torna inerte: o conteúdo segue focável
 * dentro de uma região anunciada como invisível para tecnologia assistiva — a
 * regra `aria-hidden-focus` do axe, impacto `serious`.
 *
 * Medido em `/clientes` do painel, em 21/08/2026, com o popover ABERTO:
 * **18 nós focáveis e visíveis** dentro de 5 regiões `aria-hidden` (3 no
 * cabeçalho, 12 na lista de clientes). Com ele fechado: **zero**. Contraprova do
 * gate original: com o `AlertDialog` aberto o axe dá zero — o `Dialog` trata o
 * fundo, o `Select` não tratava.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⛔ DUAS TENTATIVAS ANTERIORES QUEBRARAM O PAINEL — leia antes de mexer (B401)
 *
 * O conserto é `inert`, e ele é simples. **O que é difícil é o CICLO DE VIDA**, e
 * é ali que as duas primeiras tentativas morreram:
 *
 *   1. efeito no corpo de `SelectContent` — **erra**: `SelectContent` é o NOSSO
 *      wrapper, e o React o monta junto com a árvore, SEMPRE. Num diálogo, o
 *      efeito rodava quando o DIÁLOGO abria e marcava o fundo dele; e como o
 *      wrapper nunca desmontava, a limpeza nunca rodava. Sintoma: sidebar morta
 *      ao abrir o diálogo, e diálogo morto **até recarregar a página**.
 *   2. componente filho de `SelectPrimitive.Content` — **erra igual**: medido
 *      por log de montagem, o `Content` do Radix renderiza os filhos **mesmo
 *      fechado**.
 *
 * ✅ O que funciona é amarrar o efeito ao estado de abertura DE VERDADE, que só o
 * `Root` conhece. Por isso `Select` deixou de ser um re-export e virou este
 * wrapper: ele compõe o `onOpenChange` (sem tirá-lo de quem chama) e serve os
 * dois modos, controlado e não controlado. Quando `aberto` vira `false`, o React
 * roda a limpeza do efeito — **essa é a garantia que faltava**.
 */
function useFundoInerteEnquantoAberto(aberto: boolean) {
  React.useEffect(() => {
    if (!aberto) return;

    /*
     * ⚠️ OBSERVAR, e não tirar um instantâneo: quando este efeito roda, o
     * `hideOthers` do Radix ainda NÃO marcou nada — o conteúdo vai por `Portal` e
     * entra num commit posterior. Medido: `[data-aria-hidden]` no documento é 0
     * neste ponto. Um `querySelectorAll` seco aqui é uma trava que não pega nada
     * e parece funcionar.
     */
    const marcadosPorNos = new Set<HTMLElement>();

    const marcar = () => {
      for (const el of document.querySelectorAll<HTMLElement>('[data-aria-hidden="true"]')) {
        /* As sentinelas de foco do Radix têm `tabindex="0"` e são o que prende o
           foco dentro do popover: torná-las inertes quebraria o laço de foco —
           o conserto de acessibilidade destruindo acessibilidade. */
        if (el.hasAttribute("data-radix-focus-guard")) continue;
        /* Já era inerte antes de nós (um `Select` dentro de um `Dialog` que já
           marcou o fundo): não tocamos, e principalmente NÃO desmarcamos na
           limpeza. Só sai o que ESTE efeito pôs. */
        if (el.hasAttribute("inert")) continue;
        el.setAttribute("inert", "");
        marcadosPorNos.add(el);
      }
    };

    marcar();
    const observador = new MutationObserver(marcar);
    observador.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-aria-hidden"],
    });

    return () => {
      observador.disconnect();
      for (const el of marcadosPorNos) el.removeAttribute("inert");
      marcadosPorNos.clear();
    };
  }, [aberto]);
}

function Select({
  open,
  defaultOpen,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Root>) {
  /* Espelho do estado só para o modo NÃO CONTROLADO. No controlado quem manda é
     a prop `open`, e este estado fica sem uso — de propósito, para não haver
     duas fontes de verdade. */
  const [abertoInterno, setAbertoInterno] = React.useState(defaultOpen ?? false);
  const aberto = open ?? abertoInterno;

  useFundoInerteEnquantoAberto(aberto);

  return (
    <SelectPrimitive.Root
      {...props}
      {...(open !== undefined ? { open } : { defaultOpen })}
      onOpenChange={(valor) => {
        setAbertoInterno(valor);
        /* O `onOpenChange` de quem chama continua sendo chamado, sempre e por
           último: este wrapper acrescenta comportamento, não substitui o de
           ninguém. */
        onOpenChange?.(valor);
      }}
    />
  );
}

const SelectGroup = SelectPrimitive.Group;
const SelectValue = SelectPrimitive.Value;

function SelectTrigger({
  className,
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Trigger>) {
  return (
    <SelectPrimitive.Trigger
      className={cn(
        "flex h-11 w-full items-center justify-between gap-2 rounded-sm border border-input-border bg-input-bg px-3 text-left text-base text-text",
        "transition-[border-color,box-shadow] duration-150 ease-out",
        "focus-visible:outline-none focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-ring",
        "disabled:cursor-not-allowed disabled:opacity-40",
        "aria-invalid:border-danger",
        "data-[placeholder]:text-muted [&>span]:truncate",
        className,
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <ChevronDown aria-hidden className="size-4 shrink-0 text-muted" strokeWidth={1.5} />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

function SelectContent({
  className,
  children,
  position = "popper",
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Content>) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        position={position}
        sideOffset={6}
        className={cn(
          "relative z-50 max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-md border border-border bg-surface text-text shadow-lg",
          "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 motion-reduce:animate-none",
          className,
        )}
        {...props}
      >
        <SelectPrimitive.ScrollUpButton className="flex h-6 items-center justify-center text-muted">
          <ChevronUp aria-hidden className="size-4" strokeWidth={1.5} />
        </SelectPrimitive.ScrollUpButton>
        <SelectPrimitive.Viewport className="p-1">{children}</SelectPrimitive.Viewport>
        <SelectPrimitive.ScrollDownButton className="flex h-6 items-center justify-center text-muted">
          <ChevronDown aria-hidden className="size-4" strokeWidth={1.5} />
        </SelectPrimitive.ScrollDownButton>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
}

function SelectItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      className={cn(
        "relative flex min-h-10 w-full cursor-pointer select-none items-center rounded-[6px] py-2 pl-2.5 pr-9 text-sm outline-none transition-colors",
        "focus:bg-surface-2 data-[disabled]:pointer-events-none data-[disabled]:opacity-40",
        className,
      )}
      {...props}
    >
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      <span className="absolute right-2.5 flex size-4 items-center justify-center">
        <SelectPrimitive.ItemIndicator>
          <Check aria-hidden className="size-4 text-primary" strokeWidth={2} />
        </SelectPrimitive.ItemIndicator>
      </span>
    </SelectPrimitive.Item>
  );
}

function SelectLabel({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Label>) {
  return (
    <SelectPrimitive.Label
      className={cn("px-2.5 py-1.5 text-xs font-semibold text-muted", className)}
      {...props}
    />
  );
}

export { Select, SelectGroup, SelectValue, SelectTrigger, SelectContent, SelectItem, SelectLabel };
