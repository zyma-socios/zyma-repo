import * as React from "react";
import { cn } from "./cn";

/* Textarea — DS §2.2: mesmo tratamento do Input (borda verde, foco com anel). */
export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  /**
   * ⚠️ `ref` É PROP NORMAL (React 19), pelo mesmo motivo do `Button`: existe
   * quando alguém precisa MANDAR O FOCO para o campo.
   *
   * O caso que a criou: o painel do assistente abre e o foco tem de entrar nele
   * (B405). O painel é renderizado ANTES do gatilho no DOM, então sem isto
   * `Tab` saía do painel e alcançá-lo exigia `Shift+Tab`, andando para trás.
   */
  ref?: React.Ref<HTMLTextAreaElement>;
}

export function Textarea({ className, ...props }: TextareaProps) {
  return (
    <textarea
      className={cn(
        "min-h-20 w-full rounded-sm border border-input-border bg-input-bg px-3 py-2 text-base text-text placeholder:text-muted",
        "transition-[border-color,box-shadow] duration-150 ease-out",
        "focus-visible:outline-none focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-ring",
        "disabled:cursor-not-allowed disabled:opacity-40",
        // Mesma regra do `Input` (B204): "salvando" atenua o TEXTO, nunca a
        // borda — no tema claro ela é a única coisa que delimita o campo.
        "aria-busy:text-muted aria-busy:cursor-progress",
        "aria-invalid:border-danger",
        className,
      )}
      {...props}
    />
  );
}
