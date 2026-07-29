"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, LogOut, UserRound } from "lucide-react";
import { Button } from "@repo/ui/button";
import { authClient } from "@/lib/auth-client";
import { useClinicSwitch } from "@/components/dashboard/use-clinic-switch";

export interface SwitchableClinic {
  id: string;
  name: string;
}

/**
 * Saídas reais da tela de assinatura bloqueada para quem NÃO administra a
 * clínica (B4). Antes o ramo não-ADMIN da cobrança era um <Alert> sem ação:
 * qualquer navegação voltava para cá pelo gate, e deslogar reescolhia a mesma
 * clínica. Aqui a pessoa tem para onde ir — trocar para outra clínica onde tem
 * acesso, abrir o próprio perfil, ou sair.
 *
 * A troca usa o mesmo `useClinicSwitch` do shell (navegação dura, ação 2): um
 * só comportamento de troca no app todo.
 */
export function BlockedBillingActions({
  otherClinics,
}: {
  otherClinics: SwitchableClinic[];
}) {
  const router = useRouter();
  const { switching, targetId, switchTo } = useClinicSwitch();
  const [signingOut, startSignOut] = useTransition();
  const busy = switching || signingOut;

  function signOut() {
    startSignOut(async () => {
      await authClient.signOut();
      router.push("/login");
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {otherClinics.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-text">Ir para outra clínica</p>
          {otherClinics.map((c) => (
            <Button
              key={c.id}
              type="button"
              variant="secondary"
              size="md"
              loading={switching && targetId === c.id}
              disabled={busy}
              onClick={() => switchTo(c.id)}
              className="justify-start"
            >
              <Building2 strokeWidth={1.5} />
              {c.name}
            </Button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button asChild variant="secondary" size="md">
          <Link href="/ajustes/perfil">
            <UserRound strokeWidth={1.5} />
            Meu perfil
          </Link>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="md"
          loading={signingOut}
          disabled={busy}
          onClick={signOut}
        >
          <LogOut strokeWidth={1.5} />
          Sair
        </Button>
      </div>
    </div>
  );
}
