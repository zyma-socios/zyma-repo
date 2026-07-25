"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { Button } from "@repo/ui/button";

/**
 * "Tentar de novo" para os estados de erro (US2/US3). `router.refresh()` re-roda
 * o server component — a mesma leitura, sem recarregar a página inteira nem
 * perder o filtro da URL. Um `<a href>` para a mesma URL também funcionaria, mas
 * o refresh dá o loading local (fica `pending`) que a SPEC pede.
 */
export function RetryButton() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <Button
      variant="secondary"
      loading={isPending}
      onClick={() => startTransition(() => router.refresh())}
    >
      {!isPending && <RotateCcw aria-hidden />}
      Tentar de novo
    </Button>
  );
}
