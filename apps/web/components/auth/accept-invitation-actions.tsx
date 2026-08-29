"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleAlert } from "lucide-react";
import { Alert, AlertDescription } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import { CONTA_SEM_CONFIRMACAO } from "@repo/contracts";
import { authClient } from "@/lib/auth-client";
import { acceptInvitation } from "@/lib/actions/team";
import { chamarAction } from "@/lib/chamar-action";

/**
 * Ações do convite conforme a sessão:
 * - deslogado → login/signup com ?redirect de volta para cá;
 * - logado com OUTRO e-mail → aviso + trocar de conta;
 * - logado com o e-mail do convite → aceitar (action server-side).
 */
export function AcceptInvitationActions({
  invitationId,
  invitedEmail,
  sessionEmail,
  redirectTo,
}: {
  invitationId: string;
  invitedEmail: string;
  sessionEmail: string | null;
  redirectTo: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const redirect = encodeURIComponent(redirectTo);

  if (!sessionEmail) {
    return (
      <div className="flex flex-col gap-3">
        <Button asChild className="w-full">
          <Link href={`/login?redirect=${redirect}`}>Entrar para aceitar</Link>
        </Button>
        <Button asChild variant="secondary" className="w-full">
          <Link href={`/signup?redirect=${redirect}`}>Criar conta com {invitedEmail}</Link>
        </Button>
        <p className="text-center text-xs text-text-2">
          O convite vale para {invitedEmail}. Use esse e-mail ao entrar.
        </p>
      </div>
    );
  }

  if (sessionEmail.toLowerCase() !== invitedEmail.toLowerCase()) {
    return (
      <div className="flex flex-col gap-3">
        <Alert>
          <CircleAlert aria-hidden />
          <AlertDescription>
            Você está conectado(a) como <strong>{sessionEmail}</strong>, mas o
            convite é para <strong>{invitedEmail}</strong>. Troque de conta para
            aceitar.
          </AlertDescription>
        </Alert>
        <Button
          variant="secondary"
          className="w-full"
          loading={loading}
          onClick={async () => {
            setLoading(true);
            await authClient.signOut();
            router.push(`/login?redirect=${redirect}`);
          }}
        >
          Sair e entrar com {invitedEmail}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {/*
        ☠️ **B446, fatia 8 — arrow `async` inline numa PROP**, uma das formas que
        escaparam da contagem por leitura de handler. A promessa era descartada
        e o `setLoading(false)` ficava depois do `await`: na rejeição o botão
        travava em "Carregando…" e o Alert de erro nunca era preenchido — quem
        acabou de clicar no link do convite ficava sem clínica e sem explicação.

        ✅ **CONVERGE**, e a guarda é do plugin de organização, lida no pacote
        instalado (`better-auth@1.6.25`): `acceptInvitation` exige convite
        `pending` e não expirado, senão lança `INVITATION_NOT_FOUND` — traduzido
        para *"Convite não encontrado."*. Não nasce um segundo `member`, e
        portanto o `afterAcceptInvitation → syncSeats` (que é o que cobra o
        assento) não roda de novo.
      */}
      <Button
        className="w-full"
        loading={loading}
        onClick={async () => {
          setError(null);
          setLoading(true);
          const res = await chamarAction(() => acceptInvitation(invitationId), {
            semResposta: CONTA_SEM_CONFIRMACAO,
            rotulo: "convite-aceitar",
          });
          setLoading(false);
          if (!res) return;
          if (!res.ok) {
            setError(res.error);
            return;
          }
          router.push("/");
          router.refresh();
        }}
      >
        Entrar na clínica
      </Button>
    </div>
  );
}
