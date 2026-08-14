import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "./cn";

/* Alert — DS §2.9: aviso persistente. `destructive` para erro global de form. */
const alertVariants = cva(
  "relative w-full rounded-md border px-4 py-3 text-sm [&>svg]:absolute [&>svg]:left-4 [&>svg]:top-3.5 [&>svg]:size-4 [&>svg+div]:pl-7 [&>svg~*]:pl-7",
  {
    variants: {
      variant: {
        default: "border-border bg-surface-2 text-text",
        destructive:
          "border-danger/40 bg-danger/10 text-danger [&>svg]:text-danger",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

/**
 * ⚠️ `ref` É PROP NORMAL AQUI (React 19), e ela existe por um motivo de uso.
 *
 * `role="alert"` faz o leitor de tela FALAR a mensagem — e só isso. Num diálogo
 * rolável, quem apertou o botão do rodapé continua vendo o rodapé, com o erro
 * fora da viewport: o botão parece não ter feito nada. Os formulários do
 * financeiro focam este elemento depois de `setErro` justamente para o erro
 * chegar a quem enxerga também, e sem a `ref` isso não tinha como ser feito.
 *
 * `tabIndex={-1}` fica com o call-site: nem todo alerta precisa receber foco, e
 * um alerta focável na ordem de tabulação seria ruído.
 */
export function Alert({
  className,
  variant,
  ref,
  ...props
}: React.HTMLAttributes<HTMLDivElement> &
  VariantProps<typeof alertVariants> & { ref?: React.Ref<HTMLDivElement> }) {
  return (
    <div
      ref={ref}
      role="alert"
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  );
}

export function AlertTitle({
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h5 className={cn("mb-1 font-semibold leading-none", className)} {...props} />
  );
}

export function AlertDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return <div className={cn("text-sm leading-relaxed", className)} {...props} />;
}
