import { Skeleton } from "@repo/ui/skeleton";

/**
 * Carregando a fila de chamados: skeleton, não spinner de tela cheia.
 *
 * A estrutura espelha a real (cabeçalho, busca mais três seletores, cabeçalho da
 * tabela e cinco linhas) para o layout não "pular" quando o dado chega. As telas
 * do painel têm skeleton — a exceção é `/planos`, dívida a corrigir no sprint 4.
 */
export default function SuporteLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy>
      <span className="sr-only" role="status">
        Carregando a fila de chamados…
      </span>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
        <Skeleton className="h-11 w-full sm:w-72" />
        <Skeleton className="h-11 w-full sm:w-52" />
        <Skeleton className="h-11 w-full sm:w-52" />
        <Skeleton className="h-11 w-full sm:w-64" />
      </div>
      <div className="rounded-lg border border-border">
        <Skeleton className="h-11 w-full rounded-b-none" />
        <div className="flex flex-col gap-px">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full rounded-none" />
          ))}
        </div>
      </div>
    </div>
  );
}
