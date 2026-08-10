import { Skeleton } from "@repo/ui/skeleton";

/**
 * Carregando o detalhe (US3): skeleton, não spinner de tela cheia.
 *
 * Reproduz a estrutura do sprint 5 — breadcrumb, hero com avatar, faixa de
 * quatro métricas, barra de abas e o conteúdo da visão geral em duas colunas.
 * Skeleton fiel não é capricho: o que ele desenha errado vira pulo de layout no
 * instante em que o dado chega, e o esqueleto antigo prometia quatro cards de
 * meia largura que esta tela não tem mais.
 */
export default function ClienteDetalheLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy>
      <span className="sr-only" role="status">
        Carregando detalhe do cliente…
      </span>

      {/* Breadcrumb + hero (avatar + nome + metadados) + ação no topo. */}
      <div className="flex flex-col gap-3">
        <Skeleton className="h-4 w-48" />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <Skeleton className="size-11 shrink-0 rounded-full" />
            <div className="flex flex-col gap-2">
              <Skeleton className="h-8 w-56 max-w-full" />
              <Skeleton className="h-4 w-72 max-w-full" />
            </div>
          </div>
          <Skeleton className="h-11 w-40" />
        </div>
      </div>

      {/* Faixa de métricas — os mesmos degraus do `KpiGrid columns={4}`. */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-36 w-full rounded-lg" />
        ))}
      </div>

      <Skeleton className="h-11 w-full max-w-md rounded-sm" />

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="flex flex-col gap-4">
          <Skeleton className="h-48 w-full rounded-lg" />
          <Skeleton className="h-48 w-full rounded-lg" />
        </div>
        <Skeleton className="h-56 w-full rounded-lg" />
      </div>
    </div>
  );
}
