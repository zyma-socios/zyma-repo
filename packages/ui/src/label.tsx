"use client";

import * as React from "react";
import * as LabelPrimitive from "@radix-ui/react-label";
import { cn } from "./cn";

/* Label — DS §1.2: 0.8125rem/600, sempre visível, ligada ao campo por htmlFor. */
export function Label({
  className,
  required,
  children,
  ...props
}: React.ComponentProps<typeof LabelPrimitive.Root> & {
  /**
   * Marca o campo como obrigatório VISUALMENTE (Épico 25, WCAG 3.3.2).
   *
   * O atributo `required` no input já cobre leitor de tela (vira
   * `aria-required`), mas não deixa sinal nenhum na tela: quem enxerga só
   * descobre que o campo era obrigatório ao enviar, pela bolha nativa do
   * navegador — que some sozinha, ignora zoom e aponta para um campo que pode
   * estar fora da viewport.
   *
   * O asterisco é `aria-hidden` de propósito: o leitor de tela já anuncia
   * "obrigatório" pelo `aria-required`, e ouvir "asterisco" junto é ruído.
   */
  required?: boolean;
}) {
  return (
    <LabelPrimitive.Root
      className={cn(
        "text-[0.8125rem] font-semibold leading-snug text-text-2 peer-disabled:cursor-not-allowed peer-disabled:opacity-40",
        className,
      )}
      {...props}
    >
      {children}
      {required && (
        <span aria-hidden className="ml-0.5 text-danger">
          *
        </span>
      )}
    </LabelPrimitive.Root>
  );
}
