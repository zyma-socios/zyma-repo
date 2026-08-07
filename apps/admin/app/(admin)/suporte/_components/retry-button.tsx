"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { Button } from "@repo/ui/button";

/**
 * "Tentar de novo" do estado de erro. `router.refresh()` re-roda o server
 * component — a mesma leitura, sem recarregar a página inteira nem perder o
 * recorte da URL.
 *
 * ⚠️ TERCEIRA cópia idêntica no painel (clientes, avisos e agora suporte). Foi
 * mantida por simetria com as duas telas irmãs, mas três cópias é onde extrair
 * passa a valer: o lugar é `app/(admin)/_components/`, e a mudança toca telas de
 * outros sprints — cai no sprint 5, que já revisa as seis telas.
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
