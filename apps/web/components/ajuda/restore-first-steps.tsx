"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@repo/ui/button";
import { restoreFirstSteps } from "@/lib/actions/first-steps";

/**
 * A entrada PERMANENTE do checklist (Épico 22, §3): dispensar não pode ser
 * definitivo. Fica na /ajuda porque é onde a pessoa procura quando trava, e
 * porque o checklist ("o que fazer agora") complementa a ajuda ("o que isso
 * significa").
 *
 * Só aparece para quem dispensou — botão que não faz nada é ruído (mesma
 * regra do gatilho sem ação, Épico 20).
 */
export function RestoreFirstSteps({ dismissed }: { dismissed: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  if (!dismissed) return null;

  return (
    <Button
      type="button"
      variant="secondary"
      size="md"
      loading={pending}
      onClick={() =>
        startTransition(async () => {
          await restoreFirstSteps();
          toast.success("Checklist de volta na tela inicial.");
          router.refresh();
        })
      }
    >
      <RotateCcw aria-hidden className="size-4" strokeWidth={1.5} />
      Mostrar o checklist de novo
    </Button>
  );
}
