"use client";

import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "./cn";

/*
 * Button — DS §2.1 / §7. Variantes primary/secondary/ghost/destructive/link.
 * Loading: spinner sobreposto ao rótulo (rótulo fica invisível) — largura estável.
 */
const buttonVariants = cva(
  "relative inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-sm text-base font-semibold transition-[background-color,color,border-color,transform] duration-150 ease-out focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40 active:scale-[.98] motion-reduce:active:scale-100 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-primary text-on-primary hover:bg-primary-hover",
        // Tonal — ação secundária de destaque (DS §7): sec-container/on-sec-container.
        // Hover: escurece no claro, clareia no escuro (mesma direção do primário).
        tonal:
          "bg-sec-container text-on-sec-container hover:brightness-95 dark:hover:brightness-110",
        secondary:
          "border border-primary bg-transparent text-primary hover:bg-primary/10",
        ghost: "bg-transparent text-primary hover:bg-primary/10",
        // Token nos dois temas: --on-danger vira branco no claro e tinta escura
        // no escuro. Antes era `text-white` + um hex solto no dark (DS §5).
        destructive: "bg-danger text-on-danger hover:opacity-90",
        link: "h-auto rounded-none p-0 text-primary underline-offset-4 hover:underline",
      },
      size: {
        sm: "h-8 px-3 text-sm",
        md: "h-10 px-4 text-sm",
        lg: "h-11 px-5",
        icon: "size-11",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "lg",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
  /**
   * ⚠️ `ref` É PROP NORMAL (React 19), e existe por um motivo de uso.
   *
   * Quando um controle SOME da tela — a última faixa removível do editor de
   * custos, por exemplo —, o foco cai no `<body>` e quem navega por teclado
   * volta ao começo do diálogo sem entender o que aconteceu. Mandar o foco para
   * um irmão que continua existindo exige alcançá-lo, e sem esta prop não havia
   * como (o mesmo motivo que fez o `Alert` ganhar `ref` no sprint 9).
   */
  ref?: React.Ref<HTMLButtonElement>;
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  loading = false,
  disabled,
  children,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  /*
   * ⚠️ CARREGANDO usa `aria-disabled`, não `disabled` (Épico 25).
   *
   * `disabled` num botão que está com o foco tira o elemento da árvore de
   * acessibilidade, e o navegador joga o foco para o <body>. Isso acontecia em
   * TODO salvamento do app: login, cadastro, diálogos do financeiro, novo
   * paciente. A pessoa aperta Enter em "Salvar", o foco some para o topo do
   * documento, o "Carregando…" nunca é lido — e, ao terminar, ela precisa
   * tabular a página inteira para voltar de onde estava.
   *
   * `aria-disabled` anuncia o estado sem tirar o foco. Como ele não bloqueia
   * o clique por conta própria, o handler é neutralizado aqui.
   *
   * O `disabled` de verdade continua valendo quando quem chama pediu
   * `disabled` — aí a intenção é justamente remover o controle.
   */
  const carregando = loading && !disabled;
  return (
    <Comp
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled}
      aria-disabled={carregando || undefined}
      aria-busy={loading || undefined}
      {...props}
      onClick={carregando ? undefined : props.onClick}
    >
      {loading ? (
        <>
          <span aria-hidden className="invisible flex items-center gap-2">
            {children}
          </span>
          <span className="absolute inset-0 inline-flex items-center justify-center">
            <Loader2
              aria-hidden
              className="size-5 animate-spin motion-reduce:animate-none"
            />
            {/*
              `role="status"` para o estado ser ANUNCIADO, não só existir.
              Sem ele o texto está no DOM e nenhum leitor de tela o lê — o
              botão simplesmente emudece enquanto trabalha.
            */}
            <span role="status" className="sr-only">
              Carregando…
            </span>
          </span>
        </>
      ) : (
        children
      )}
    </Comp>
  );
}

export { buttonVariants };
