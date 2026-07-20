"use client";

import { useEffect } from "react";
import { RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@repo/ui/button";
import { EmptyState } from "@/components/dashboard/empty-state";

/** Error boundary do app: estado com retry (handoff §8) — nada de tela morta. */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[app] erro de rota:", error);
  }, [error]);

  return (
    <EmptyState
      icon={<TriangleAlert strokeWidth={1.5} />}
      title="Algo deu errado"
      description="Não conseguimos carregar esta tela. Tente novamente e, se persistir, saia e entre de novo."
      action={
        <Button onClick={reset} size="md">
          <RotateCcw aria-hidden className="size-4" strokeWidth={1.5} />
          Tentar novamente
        </Button>
      }
    />
  );
}
