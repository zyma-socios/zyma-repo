"use client";

import * as React from "react";
import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "./cn";

/*
 * Select — DS §2.2 (shadcn). Mesmo tratamento do Input: fundo input-bg,
 * borda verde, foco com anel; conteúdo flutuante em surface (DS §2.8).
 */

const Select = SelectPrimitive.Root;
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

/**
 * ☠️ B63 — O `Select` ABERTO DEIXAVA O FUNDO `aria-hidden` E AINDA FOCÁVEL.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ACONTECIA
 *
 * O Radix esconde o resto da página com `aria-hidden="true"` (o `hideOthers` do
 * pacote `aria-hidden`) e **não** torna esse resto INERTE. O conteúdo continua
 * focável dentro de uma região marcada como invisível para tecnologia assistiva
 * — que é literalmente a regra `aria-hidden-focus` do axe, impacto `serious`.
 *
 * Medido no navegador pelo gate `acessibilidade` do sprint 3: **6 nós** em
 * `/suporte` e **7** em `/avisos`. ⚠️ Não é defeito daquele sprint: é do
 * COMPONENTE, e vale para as 6 telas do painel desde o sprint 1. Contraprova do
 * próprio gate: com o `AlertDialog` aberto, na mesma tela, o axe dá **zero** —
 * o `Dialog` do Radix trata o fundo e o `Select` não.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O CONSERTO, E O QUE ELE NÃO É
 *
 * `inert` nos elementos que o Radix marcou. `inert` é a forma padrão de dizer
 * "isto não recebe foco nem interação" — e é o que faltava para o
 * `aria-hidden` daquele fundo ser verdade em vez de promessa.
 *
 * ⛔ **Os `[data-radix-focus-guard]` ficam DE FORA, e isso não é descuido.**
 * Eles são as sentinelas com `tabindex="0"` que o Radix usa para prender o foco
 * dentro do popover; torná-las inertes quebraria o próprio laço de foco — o
 * conserto de acessibilidade destruiria um comportamento de acessibilidade.
 * ⚠️ **Consequência declarada**: as sentinelas continuam `aria-hidden` e
 * focáveis, então um axe em navegador pode seguir apontando ESSES nós. O que
 * este conserto tira do caminho é o conteúdo REAL da aplicação, que é onde
 * moravam os 6 e os 7 nós medidos.
 *
 * ⚠️ E a limpeza importa tanto quanto a marcação: o que já era inerte antes
 * **continua** inerte no fim; só o que este efeito marcou é desmarcado. Sem
 * isso, um `Select` dentro de um `Dialog` deixaria o diálogo inerte ao fechar,
 * e o sintoma seria uma tela viva que não aceita clique.
 */
function useFundoInerteEnquantoAberto() {
  React.useEffect(() => {
    /*
     * ⚠️ OBSERVAR, E NÃO TIRAR UM INSTANTÂNEO — a primeira versão deste efeito
     * fazia um `querySelectorAll` e pronto, e **não marcava nada**. Medido:
     * quando este efeito roda, `[data-aria-hidden]` no documento é **0**; a
     * marcação do Radix acontece DEPOIS, porque o conteúdo vai por `Portal` e
     * entra num commit posterior. Um instantâneo aqui é uma trava que não pega
     * nada e parece funcionar — o modo de falha desta casa.
     */
    const marcadosPorNos = new Set<HTMLElement>();

    const marcar = () => {
      for (const el of document.querySelectorAll<HTMLElement>('[data-aria-hidden="true"]')) {
        if (el.hasAttribute("data-radix-focus-guard")) continue;
        /* Já era inerte antes de nós: não tocamos, e principalmente NÃO
           desmarcamos na limpeza — é o caso do `Select` dentro de um `Dialog`. */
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
    };
  }, []);
}

function SelectContent({
  className,
  children,
  position = "popper",
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Content>) {
  /* Só monta quando o popover abre — então o ciclo do efeito É o ciclo do
     popover, sem precisar de estado espelhado que possa dessincronizar. */
  useFundoInerteEnquantoAberto();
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
