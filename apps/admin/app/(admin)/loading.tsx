import { Skeleton } from "@repo/ui/skeleton";

/**
 * Carregando o Dashboard "Início" (redesign, Fase 1): skeleton que espelha a
 * estrutura real (cabeçalho, grade de 4 KPIs, dois blocos maiores) para o
 * layout não "pular" quando o dado agregado chega. A rota é `force-dynamic`, então
 * este estado aparece a cada navegação até o server resolver as leituras.
 */
export default function AdminHomeLoading() {
  return (
    <div className="flex flex-col gap-8" aria-busy>
      <span className="sr-only" role="status">
        Carregando o painel…
      </span>

      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>

      {/* Grade de KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-6 shadow-soft"
          >
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="size-9 rounded-md" />
            </div>
            <Skeleton className="h-8 w-28" />
            <Skeleton className="h-4 w-32" />
          </div>
        ))}
      </div>

      {/* Blocos maiores */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        {Array.from({ length: 2 }).map((_, i) => (
          <div
            key={i}
            className="flex flex-col gap-5 rounded-lg border border-border bg-surface p-6 shadow-soft"
          >
            <div className="flex flex-col gap-2">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-4 w-56 max-w-full" />
            </div>
            <Skeleton className="h-40 w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}
