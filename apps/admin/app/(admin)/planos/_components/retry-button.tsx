"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { Button } from "@repo/ui/button";

/**
 * "Tentar de novo" do estado de erro da tela de planos (US7). `router.refresh()`
 * re-roda o server component (a mesma leitura auditada) sem recarregar a página.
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
