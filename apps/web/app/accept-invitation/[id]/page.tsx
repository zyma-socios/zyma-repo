import type { Metadata } from "next";
import Link from "next/link";
import { CalendarX2, MailQuestion } from "lucide-react";
import { prisma } from "@repo/db";
import { memberRoleLabel } from "@repo/contracts";
import { Button } from "@repo/ui/button";
import { CardContent, CardDescription, CardHeader, CardTitle } from "@repo/ui/card";
import { getSession } from "@/lib/tenant";
import { AuthShell } from "@/components/auth/auth-shell";
import { AuthCard } from "@/components/auth/auth-card";
import { AcceptInvitationActions } from "@/components/auth/accept-invitation-actions";

export const dynamic = "force-dynamic";

// Página pública de convite: nunca indexar.
export const metadata: Metadata = {
  title: "Convite | Zyma",
  robots: { index: false, follow: false },
};

/**
 * Aceite de convite (Épico 1). Pública (fora do guard do proxy): o e-mail de
 * convite aponta para cá. Estados: pendente (logado certo / logado errado /
 * deslogado), expirado, cancelado, aceito, inexistente.
 */
export default async function AcceptInvitationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [invitation, session] = await Promise.all([
    prisma.invitation.findUnique({
      where: { id },
      include: {
        organization: { select: { name: true } },
        inviter: { select: { name: true } },
      },
    }),
    getSession(),
  ]);

  const redirectTo = `/accept-invitation/${id}`;

  function Shell({ children }: { children: React.ReactNode }) {
    return (
      <AuthShell>
        <AuthCard>{children}</AuthCard>
      </AuthShell>
    );
  }

  if (!invitation) {
    return (
      <Shell>
        <CardHeader>
          <MailQuestion className="size-8 text-muted" strokeWidth={1.5} />
          <CardTitle as="h1">Convite não encontrado</CardTitle>
          <CardDescription>
            O link pode estar incompleto ou o convite foi removido. Peça um novo
            para quem administra a clínica.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="secondary" className="w-full">
            <Link href="/login">Ir para o login</Link>
          </Button>
        </CardContent>
      </Shell>
    );
  }

  const expired =
    invitation.status === "pending" && invitation.expiresAt < new Date();
  const clinicName = invitation.organization.name;
  const roleLabel = memberRoleLabel(invitation.role ?? "SECRETARIA");

  if (invitation.status === "accepted") {
    return (
      <Shell>
        <CardHeader>
          <CardTitle as="h1">Convite já aceito</CardTitle>
          <CardDescription>
            Este convite para a clínica {clinicName} já foi utilizado. Entre com
            sua conta para acessar.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild className="w-full">
            <Link href="/login">Entrar</Link>
          </Button>
        </CardContent>
      </Shell>
    );
  }

  if (invitation.status !== "pending" || expired) {
    return (
      <Shell>
        <CardHeader>
          <CalendarX2 className="size-8 text-muted" strokeWidth={1.5} />
          <CardTitle as="h1">{expired ? "Convite expirado" : "Convite cancelado"}</CardTitle>
          <CardDescription>
            {expired
              ? `Este convite para a clínica ${clinicName} expirou.`
              : `Este convite para a clínica ${clinicName} foi cancelado.`}{" "}
            Peça um novo para quem administra a clínica.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="secondary" className="w-full">
            <Link href="/login">Ir para o login</Link>
          </Button>
        </CardContent>
      </Shell>
    );
  }

  return (
    <Shell>
      <CardHeader>
        <CardDescription className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
          Convite · {clinicName}
        </CardDescription>
        <CardTitle as="h1">Você recebeu um convite</CardTitle>
        <CardDescription>
          {invitation.inviter.name} convidou <strong>{invitation.email}</strong>{" "}
          para entrar na clínica <strong>{clinicName}</strong> como{" "}
          <strong>{roleLabel}</strong>.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <AcceptInvitationActions
          invitationId={invitation.id}
          invitedEmail={invitation.email}
          sessionEmail={session?.user.email ?? null}
          redirectTo={redirectTo}
        />
      </CardContent>
    </Shell>
  );
}
