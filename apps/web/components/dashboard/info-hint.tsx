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
      {/*
        Épico 28 — o bug de contraste relatado na reunião ("fundo claro demais,
        ilegível").

        O que estava acontecendo: `TooltipContent` do DS é INVERTIDO — fundo
        `--text`, tinta `--surface`. Isso é correto para o rótulo de uma linha
        do menu lateral, que herda a tinta invertida. Mas o `body` aqui traz a
        própria cor, `text-text-2`, e o par que sobrava era text-2 sobre text:

          claro   #3f4943 sobre #181d1a → 1,83:1
          escuro  #bfc9c1 sobre #e3e8e4 → 1,37:1   (o "fundo claro demais")

        Os dois reprovam a WCAG 1.4.3, que pede 4,5:1. No escuro é pior porque
        `--text` é quase branco: texto cinza-claro sobre fundo branco.

        A correção é usar a SUPERFÍCIE, não a inversão. Isso conserta o
        contraste (9,35:1 no claro, 10,04:1 no escuro) e de quebra faz o
        desktop ficar idêntico ao Popover que o toque já recebia — o mesmo
        texto deixa de ter duas aparências.

        O `TooltipContent` genérico do @repo/ui continua invertido: lá o filho
        é string e herda `text-surface`, com 17,08:1 e 13,78:1. O token estava
        certo; o errado era misturar os dois sistemas.
      */}
      <TooltipContent className="max-w-xs whitespace-normal rounded-md border border-border bg-surface px-3 py-2 font-normal text-text shadow-lg">
        {body}
      </TooltipContent>
    </Tooltip>
  );
}
