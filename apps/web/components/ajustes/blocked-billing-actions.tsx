"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, LogOut, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@repo/ui/button";
import { authClient } from "@/lib/auth-client";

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
 */
export function BlockedBillingActions({
  otherClinics,
}: {
  otherClinics: SwitchableClinic[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [actingId, setActingId] = useState<string | null>(null);

  function switchTo(clinic: SwitchableClinic) {
    setActingId(clinic.id);
    startTransition(async () => {
      const { error } = await authClient.organization.setActive({
        organizationId: clinic.id,
      });
      if (error) {
        toast.error("Não foi possível trocar de clínica. Tente novamente.");
        setActingId(null);
        return;
      }
      // A clínica da sessão mudou: volta ao início já no novo tenant.
      router.push("/");
      router.refresh();
    });
  }

  function signOut() {
    setActingId("signout");
    startTransition(async () => {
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
              loading={pending && actingId === c.id}
              disabled={pending}
              onClick={() => switchTo(c)}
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
          loading={pending && actingId === "signout"}
          disabled={pending}
          onClick={signOut}
        >
          <LogOut strokeWidth={1.5} />
          Sair
        </Button>
      </div>
    </div>
  );
}
