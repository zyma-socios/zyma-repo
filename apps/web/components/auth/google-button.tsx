"use client";

import { useState } from "react";
import { Button } from "@repo/ui/button";
import { authClient } from "@/lib/auth-client";

/** "G" oficial do Google (cores fixas de marca, não são tokens de UI). */
function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-5">
      <path
        fill="#4285F4"
        d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.53 5.53 0 0 1-2.4 3.62v3h3.88c2.26-2.09 3.58-5.17 3.58-8.81Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.88-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.13 0-5.78-2.11-6.72-4.95H1.27v3.11A11.99 11.99 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.28a7.2 7.2 0 0 1 0-4.56V6.61H1.27a11.99 11.99 0 0 0 0 10.78l4.01-3.11Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.35.61 4.6 1.8l3.44-3.44A11.53 11.53 0 0 0 12 0 11.99 11.99 0 0 0 1.27 6.61l4.01 3.11C6.22 6.88 8.87 4.77 12 4.77Z"
      />
    </svg>
  );
}

/**
 * Entrar/continuar com o Google. Em sucesso o navegador é redirecionado ao
 * OAuth (o loading fica ativo até sair da página); a raiz "/" despacha para
 * /onboarding ou /dashboard conforme a clínica. `callbackURL` aceita um
 * destino interno (ex.: volta ao aceite de convite).
 */
export function GoogleButton({
  label,
  callbackURL = "/",
  disabled = false,
  disabledHint,
}: {
  label: string;
  callbackURL?: string;
  /** Gate externo (ex.: aceite de termos no signup) — Épico 7. */
  disabled?: boolean;
  disabledHint?: string;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setLoading(true);
    setError(null);
    const { error } = await authClient.signIn.social({
      provider: "google",
      callbackURL,
      errorCallbackURL: "/login?error=google",
    });
    if (error) {
      setLoading(false);
      setError(
        "Não foi possível entrar com o Google. Tente novamente ou use e-mail e senha.",
      );
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {/* span wrapper: tooltip nativo funciona mesmo com o botão disabled. */}
      <span title={disabled ? disabledHint : undefined} className="block w-full">
        <Button
          type="button"
          variant="secondary"
          className="w-full border-border text-text hover:bg-surface-2"
          onClick={handleClick}
          loading={loading}
          disabled={disabled}
        >
          <GoogleMark />
          {label}
        </Button>
      </span>
      {error && (
        <p role="alert" className="text-xs leading-normal text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Divisor "ou" entre o form de e-mail e o login social. */
export function AuthDivider() {
  return (
    <div className="relative my-6" role="separator" aria-label="ou">
      <div className="border-t border-border" />
      <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-surface px-2 text-xs text-muted">
        ou
      </span>
    </div>
  );
}
