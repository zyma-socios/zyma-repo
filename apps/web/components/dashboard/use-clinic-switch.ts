"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";

/**
 * Troca a clínica ativa da sessão (B4, ação 2). Ponto ÚNICO de verdade para
 * todo seletor de clínica — o do shell e o da tela de cobrança bloqueada — para
 * os dois não divergirem.
 *
 * A navegação é DURA de propósito (`window.location`, não `router.push`+refresh):
 * `setActive` troca o tenant no cookie, e um soft push depois de trocar de
 * organização pode servir dados do tenant ANTERIOR (cache do router) ou travar
 * em "rendering" — o mesmo sintoma que derrubou a transição do onboarding (B33).
 * Recarregar do zero entra no app já no tenant novo, alimentando o RLS certo.
 *
 * `targetId` expõe qual clínica está sendo trocada, para o chamador mostrar o
 * spinner só naquele item.
 */
export function useClinicSwitch() {
  const [switching, startTransition] = useTransition();
  const [targetId, setTargetId] = useState<string | null>(null);

  function switchTo(organizationId: string, destination = "/") {
    setTargetId(organizationId);
    startTransition(async () => {
      const { error } = await authClient.organization.setActive({ organizationId });
      if (error) {
        toast.error("Não foi possível trocar de clínica. Tente novamente.");
        setTargetId(null);
        return;
      }
      window.location.assign(destination);
    });
  }

  return { switching, targetId, switchTo };
}
