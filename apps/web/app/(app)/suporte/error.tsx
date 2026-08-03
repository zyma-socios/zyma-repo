"use client";

import { useEffect } from "react";
import { RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@repo/ui/button";
import { EmptyState } from "@/components/dashboard/empty-state";

/**
 * ERRO COM RETRY de /suporte — boundary PRÓPRIA, e não a de `(app)`.
 *
 * A genérica manda "saia e entre de novo", que aqui é conselho ruim: se a pessoa
 * chegou ao suporte, alguma coisa já não está funcionando, e mandá-la para o
 * login pode ser exatamente o caminho que quebrou. O `reset()` do Next refaz a
 * query da lista sem recarregar o app inteiro.
 */
export default function SuporteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Nunca o corpo de mensagem nenhuma: erro carrega o que estava em mãos, e
    // aqui isso pode ser texto do usuário.
    console.error("[suporte] erro de rota:", error.digest ?? error.message);
  }, [error]);

  return (
    <EmptyState
      icon={<TriangleAlert strokeWidth={1.5} />}
      title="Não conseguimos carregar seus chamados"
      description="Pode ter sido uma falha momentânea de conexão. Tente de novo — nada do que você escreveu foi perdido."
      action={
        <Button onClick={reset} size="md">
          <RotateCcw aria-hidden className="size-4" strokeWidth={1.5} />
          Tentar novamente
        </Button>
      }
    />
  );
}
