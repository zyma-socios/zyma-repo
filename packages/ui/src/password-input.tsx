"use client";

import * as React from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "./cn";
import { Input } from "./input";

/*
 * Input de senha com toggle mostrar/ocultar — handoff §Componentes.
 * O toggle é <button type="button"> com aria-label alternante e alvo 44px.
 */
export function PasswordInput({
  className,
  ...props
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [visible, setVisible] = React.useState(false);

  return (
    <div className="relative">
      <Input
        type={visible ? "text" : "password"}
        className={cn("pr-12", className)}
        {...props}
      />
      <button
        type="button"
        aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
        onClick={() => setVisible((v) => !v)}
        className="absolute inset-y-0 right-0 inline-flex w-11 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
      >
        {visible ? (
          <EyeOff aria-hidden className="size-5" strokeWidth={1.5} />
        ) : (
          <Eye aria-hidden className="size-5" strokeWidth={1.5} />
        )}
      </button>
    </div>
  );
}
