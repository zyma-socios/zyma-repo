import { Skeleton } from "@repo/ui/skeleton";

/** Skeleton da Agenda: header + grade + painel do dia. */
export default function LoadingAgenda() {
  return (
    <div aria-busy="true" aria-label="Carregando agenda" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-9 w-36" />
        <Skeleton className="h-10 w-40 rounded-sm" />
        <Skeleton className="ml-auto h-10 w-52 rounded-sm" />
        <Skeleton className="h-11 w-44 rounded-sm" />
        <Skeleton className="h-11 w-48 rounded-sm" />
      </div>
      <div className="grid gap-4 xl:grid-cols-[1fr_21rem]">
        <Skeleton className="h-[30rem] w-full rounded-lg" />
        <Skeleton className="h-72 w-full rounded-lg" />
      </div>
    </div>
  );
}
