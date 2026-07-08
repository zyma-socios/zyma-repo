import * as React from "react";
import { cn } from "./cn";

/*
 * Input — DS §7: fundo branco (claro) / transparente (escuro); a identidade do
 * campo é a borda verde. Altura 44px (alvo de toque). Erro via aria-invalid.
 */
export function Input({
  className,
  type,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      type={type}
      className={cn(
        "h-11 w-full rounded-sm border border-input-border bg-input-bg px-3 text-base text-text placeholder:text-muted",
        "transition-[border-color,box-shadow] duration-150 ease-out",
        "focus-visible:outline-none focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-ring",
        "disabled:cursor-not-allowed disabled:opacity-40",
        "aria-invalid:border-danger aria-invalid:focus-visible:ring-danger/20",
        className,
      )}
      {...props}
    />
  );
}
