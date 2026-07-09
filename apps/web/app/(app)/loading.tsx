import { Skeleton } from "@repo/ui/skeleton";

/** Skeleton do Início (e fallback do grupo) — espelha a ordem das seções. */
export default function LoadingInicio() {
  return (
    <div aria-busy="true" aria-label="Carregando" className="flex flex-col gap-6">
      <div className="flex flex-col-reverse gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-9 w-64" />
          <Skeleton className="h-4 w-40" />
        </div>
        <Skeleton className="h-24 w-full rounded-lg md:w-52" />
      </div>
      <div className="flex gap-3">
        <Skeleton className="h-11 w-44 rounded-sm" />
        <Skeleton className="h-11 w-44 rounded-sm" />
      </div>
      <Skeleton className="h-72 w-full rounded-lg" />
      <Skeleton className="h-40 w-full rounded-lg" />
      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <Skeleton className="h-24 rounded-lg" />
        <Skeleton className="h-24 rounded-lg" />
      </div>
    </div>
  );
}
