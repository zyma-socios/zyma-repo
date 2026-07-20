"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleAlert } from "lucide-react";
import { Alert, AlertDescription } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import { authClient } from "@/lib/auth-client";
import { acceptInvitation } from "@/lib/actions/team";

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
          O convite vale para {invitedEmail} — use esse e-mail ao entrar.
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
      <Button
        className="w-full"
        loading={loading}
        onClick={async () => {
          setError(null);
          setLoading(true);
          const res = await acceptInvitation(invitationId);
          setLoading(false);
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
