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
        /*
         * ⚠️ B204 — "SALVANDO" É `aria-busy`, E ELE PRECISAVA DE UM TRATAMENTO
         * PRÓPRIO AQUI, PORQUE `<input>` É ELEMENTO VAZIO.
         *
         * O painel já tinha a receita para não usar `disabled={isPending}`
         * (`pendente.tsx`, com as duas razões medidas: o foco cai, e o
         * `disabled:opacity-40` leva a borda a 1,50:1 — a tela fica ilegível
         * justamente no instante em que a pessoa espera por ela). Mas aquela
         * constante é `aria-busy:[&>span]:opacity-70 aria-busy:[&>svg]:opacity-70`,
         * escrita para o `SelectTrigger`, que TEM filhos. Um `<input>` não tem
         * `[&>span]` nem `[&>svg]` para atenuar: os campos ficavam com
         * `aria-busy` correto para o leitor de tela e **sinal visual nenhum**.
         *
         * ⚠️ A BORDA NÃO ENTRA NA ATENUAÇÃO, e é o ponto inteiro. No tema claro
         * ela é a única coisa que diz onde o campo começa e termina. O que
         * atenua é o TEXTO; o cursor conta o resto.
         *
         * `cursor-progress` e não `wait`: o formulário continua utilizável — a
         * pessoa pode ler, selecionar e até corrigir. O que ela não deve é achar
         * que nada está acontecendo.
         */
        "aria-busy:text-muted aria-busy:cursor-progress",
        "aria-invalid:border-danger aria-invalid:focus-visible:ring-danger/20",
        className,
      )}
      {...props}
    />
  );
}
