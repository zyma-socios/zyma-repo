"use client";

import Link from "next/link";
import { Info, Mic } from "lucide-react";
import { Button, type ButtonProps } from "@repo/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@repo/ui/popover";

/**
 * new-encounter-button.tsx — CTA "Novo encontro" com o gate de papel embutido.
 *
 * PAPEL: ponto único do botão que abre o registro de encontro. Registrar é do
 * profissional de saúde (matriz §3.1); a gestão vê um chip DESABILITADO (cinza,
 * bem visível) com um ícone de informação que explica e aponta para Ajustes ›
 * Usuários — em vez de o botão sumir sem explicação ou de um redirect mudo (B29).
 * CUIDADO: o chip é neutro de propósito (não herda a cor do botão ativo, que a
 * 40% de opacidade ainda parece clicável); a explicação vive no popover do
 * ícone, tocável no mobile — botão desabilitado não dispara tooltip no toque.
 */
export function NewEncounterButton({
  canRecord,
  href,
  label = "Novo encontro",
  variant,
  size,
  className,
}: {
  canRecord: boolean;
  href: string;
  label?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  className?: string;
}) {
  if (canRecord) {
    return (
      <Button asChild variant={variant} size={size} className={className}>
        <Link href={href}>
          <Mic aria-hidden className="size-5" strokeWidth={1.5} />
          {label}
        </Link>
      </Button>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-disabled="true"
        className="inline-flex h-11 items-center gap-2 rounded-sm border border-border bg-surface-2 px-5 text-base font-semibold text-muted"
      >
        <Mic aria-hidden className="size-5" strokeWidth={1.5} />
        {label}
      </span>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Por que não posso registrar encontros?"
          >
            <Info aria-hidden className="size-5" strokeWidth={1.5} />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end">
          <p className="font-semibold">Seu papel é Gestão</p>
          <p className="mt-1.5 text-sm text-text-2">
            Registrar encontros é do profissional de saúde. Se você também
            atende, mude seu papel em{" "}
            <Link
              href="/ajustes/usuarios"
              className="font-semibold text-primary underline-offset-4 hover:underline"
            >
              Ajustes › Usuários
            </Link>
            .
          </p>
        </PopoverContent>
      </Popover>
    </span>
  );
}
