import { Skeleton } from "@repo/ui/skeleton";

/**
 * Carregando o financeiro: skeleton, não spinner de tela cheia.
 *
 * A estrutura espelha a real — navegação de mês, três indicadores, os dois
 * relatórios lado a lado e o bloco de repasses — para o layout não "pular"
 * quando o dado chega. `FinanceiroPage` é `force-dynamic`, então este estado
 * aparece a cada navegação de mês.
 *
 * ⚠️ Os DOIS relatórios ficam aqui, ao contrário do que `/planos` fez com a
 * seção de cupons. A diferença é a fonte: lá o bloco de fora lê o STRIPE, uma
 * rede externa lenta que pode estar fora, e prender a página nela seria trocar
 * uma tela útil por uma tela travada. Aqui as duas montagens saem da MESMA
 * leitura do nosso banco — separá-las em `Suspense` daria dois esqueletos para
 * um único tempo de espera.
 */
export default function FinanceiroLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy>
      {/*
        ⚠️ `aria-live="polite"` JUNTO do `role="status"`, e o texto já nasce
        dentro. Região viva anuncia MUDANÇA de conteúdo; conteúdo presente na
        montagem costuma passar em silêncio, e era o caso aqui — a página é
        `force-dynamic`, então este estado aparece a CADA navegação de mês, que
        é o gesto principal da tela. O `aria-live` explícito faz o leitor de
        tela tratar a região como viva desde a inserção dela (B169).
      */}
      <span className="sr-only" role="status" aria-live="polite">
        Carregando o financeiro…
      </span>

      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Skeleton className="h-11 w-32" />
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-11 w-32" />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-32 rounded-lg" />
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {[0, 1].map((i) => (
          <Skeleton key={i} className="h-80 rounded-lg" />
        ))}
      </div>

      <Skeleton className="h-40 rounded-lg" />
    </div>
  );
}
