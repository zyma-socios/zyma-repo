"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Mail } from "lucide-react";
import { Button } from "@repo/ui/button";
import { CardContent, CardDescription, CardHeader, CardTitle } from "@repo/ui/card";
import { AuthCard } from "./auth-card";

const RESEND_COOLDOWN_S = 30;

/**
 * Estado "Verifique seu e-mail" (pós-signup e pós-forgot). O reenvio tem
 * cooldown de 30s e a tela é mostrada sempre — não vaza se o e-mail existe.
 */
export function CheckEmail({
  email,
  onResend,
}: {
  email: string;
  onResend: () => Promise<void>;
}) {
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_S);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  async function handleResend() {
    if (cooldown > 0 || resending) return;
    setResending(true);
    try {
      await onResend();
    } finally {
      setResending(false);
      setCooldown(RESEND_COOLDOWN_S);
    }
  }

  return (
    <AuthCard>
      <CardHeader className="items-center text-center">
        <span
          aria-hidden
          className="mb-2 inline-flex size-12 items-center justify-center self-center rounded-full bg-sec-container text-on-sec-container"
        >
          <Mail className="size-6" strokeWidth={1.5} />
        </span>
        <CardTitle as="h1" className="text-center">Verifique seu e-mail</CardTitle>
        <CardDescription className="text-center">
          Enviamos um link para <strong className="text-text">{email}</strong>.
          Abra a mensagem e siga o link para continuar.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Button
          type="button"
          variant="secondary"
          className="w-full"
          onClick={handleResend}
          loading={resending}
          disabled={cooldown > 0}
        >
          {cooldown > 0 ? `Reenviar em ${cooldown}s` : "Reenviar"}
        </Button>
        <Button asChild variant="ghost" className="w-full">
          <Link href="/login">
            <ArrowLeft aria-hidden className="size-4" strokeWidth={2} />
            Voltar ao login
          </Link>
        </Button>
      </CardContent>
    </AuthCard>
  );
}
