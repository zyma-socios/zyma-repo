import { Skeleton } from "@repo/ui/skeleton";

/**
 * Estado de carregamento de /suporte: cabeçalho, toolbar e CINCO cards — o
 * número que a SPEC pede. O esqueleto tem a forma da lista real (altura e
 * espaçamento iguais aos cards) para a tela não pular quando os dados chegam.
 */
export default function LoadingSuporte() {
  return (
    <div
      aria-busy="true"
      aria-label="Carregando chamados"
      className="flex flex-col gap-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-11 w-44 rounded-sm" />
      </div>

      <div className="flex flex-col gap-3">
        <Skeleton className="h-11 w-full rounded-sm" />
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-24 rounded-full" />
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-24 w-full rounded-lg" />
        ))}
      </div>
    </div>
  );
}
