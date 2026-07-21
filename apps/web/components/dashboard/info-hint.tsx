"use client";

import { useEffect, useState } from "react";
import { Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@repo/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@repo/ui/tooltip";

/**
 * Ajuda contextual de uma linha (Épico 16, Bloco 5.1).
 *
 * O app não tinha NENHUMA ajuda no produto: o vocabulário do financeiro
 * ("previsto", "líquido", "repasse", "bps") e várias regras de negócio
 * invisíveis só existiam na cabeça de quem construiu. Os empty states até
 * ensinavam algo, mas somem justamente quando a pessoa começa a usar.
 *
 * Por que dois comportamentos: tooltip não existe no toque (não há hover), e
 * um `title=` nativo é inacessível no celular. Então o mesmo texto vira
 * Popover (clique) em dispositivo de toque e Tooltip (hover + foco) no
 * desktop. Nos dois casos o gatilho é um botão real, com nome acessível.
 */
export function InfoHint({
  label,
  children,
}: {
  /** Nome acessível do gatilho, ex.: "O que é saldo consolidado". */
  label: string;
  children: React.ReactNode;
}) {
  // Detecta ponteiro grosso (dedo). Só no cliente: no server não há matchMedia.
  const [coarse, setCoarse] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(pointer: coarse)");
    setCoarse(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setCoarse(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const trigger = (
    <button
      type="button"
      aria-label={label}
      /* Alvo de 44px sem inchar o texto ao lado: ícone pequeno, área grande
         por ::after invisível (DS §4). */
      className="relative inline-flex size-4 shrink-0 items-center justify-center rounded-full align-[-2px] text-muted transition-colors after:absolute after:left-1/2 after:top-1/2 after:size-11 after:-translate-x-1/2 after:-translate-y-1/2 after:content-[''] hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Info aria-hidden className="size-4" strokeWidth={1.5} />
    </button>
  );

  const body = <div className="text-small leading-relaxed text-text-2">{children}</div>;

  if (coarse) {
    return (
      <Popover>
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        <PopoverContent className="max-w-xs">{body}</PopoverContent>
      </Popover>
    );
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>{trigger}</TooltipTrigger>
      <TooltipContent className="max-w-xs whitespace-normal">{body}</TooltipContent>
    </Tooltip>
  );
}
