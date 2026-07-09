import { Skeleton } from "@repo/ui/skeleton";

/** Skeleton da ficha do paciente. */
export default function LoadingFicha() {
  return (
    <div aria-busy="true" aria-label="Carregando ficha" className="flex flex-col gap-6">
      <Skeleton className="h-5 w-24" />
      <Skeleton className="h-32 w-full rounded-lg" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24 rounded-lg" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="flex flex-col gap-4">
          <Skeleton className="h-6 w-52" />
          <Skeleton className="h-48 w-full rounded-lg" />
        </div>
        <Skeleton className="h-80 w-full rounded-lg" />
      </div>
    </div>
  );
}
