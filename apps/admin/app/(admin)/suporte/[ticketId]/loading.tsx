import { Skeleton } from "@repo/ui/skeleton";

/**
 * Carregando um chamado: skeleton da thread, não spinner de tela cheia.
 *
 * A estrutura espelha a real (voltar, título com badges, dois seletores de ação,
 * três mensagens, campo de resposta e a caixa de contexto) para o layout não
 * "pular" quando o dado chega — e para a coluna do contexto não aparecer do nada
 * empurrando a conversa no desktop.
 */
export default function ChamadoLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy>
      <span className="sr-only" role="status">
        Carregando o chamado…
      </span>
      <Skeleton className="h-5 w-36" />

      <div className="flex flex-col gap-3">
        <Skeleton className="h-8 w-96 max-w-full" />
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-5 w-24 rounded-full" />
          <Skeleton className="h-5 w-20 rounded-full" />
          <Skeleton className="h-5 w-56 max-w-full" />
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Skeleton className="h-11 w-full sm:w-52" />
          <Skeleton className="h-11 w-full sm:w-56" />
        </div>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <div className="flex flex-col gap-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-24 w-full rounded-lg" />
            ))}
          </div>
          <Skeleton className="h-36 w-full rounded-lg" />
        </div>
        <div className="w-full lg:w-72 lg:shrink-0">
          <Skeleton className="h-72 w-full rounded-lg" />
        </div>
      </div>
    </div>
  );
}
