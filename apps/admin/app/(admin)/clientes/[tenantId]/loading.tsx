import { Skeleton } from "@repo/ui/skeleton";

/**
 * Carregando o detalhe (US3): skeleton, não spinner de tela cheia. Reproduz a
 * grade de cards do detalhe para o layout não saltar quando o dado chega.
 */
export default function ClienteDetalheLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy>
      <span className="sr-only" role="status">
        Carregando detalhe do cliente…
      </span>
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-8 w-64 max-w-full" />
      <div className="grid gap-6 md:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-44 w-full rounded-lg" />
        ))}
      </div>
      <Skeleton className="h-64 w-full rounded-lg" />
    </div>
  );
}
