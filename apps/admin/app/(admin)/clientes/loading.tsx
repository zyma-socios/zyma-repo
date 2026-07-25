import { Skeleton } from "@repo/ui/skeleton";

/**
 * Carregando a lista (US2): skeleton, não spinner de tela cheia. Espelha a
 * estrutura real (cabeçalho, filtro e linhas) para o layout não "pular" quando
 * o dado chega.
 */
export default function ClientesLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy>
      <span className="sr-only" role="status">
        Carregando clientes…
      </span>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <Skeleton className="h-11 w-full sm:w-64" />
      <div className="rounded-lg border border-border">
        <Skeleton className="h-11 w-full rounded-b-none" />
        <div className="flex flex-col gap-px">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full rounded-none" />
          ))}
        </div>
      </div>
    </div>
  );
}
