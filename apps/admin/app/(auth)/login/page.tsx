"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert } from "lucide-react";
import { Alert, AlertDescription } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@repo/ui/card";
import { Input } from "@repo/ui/input";
import { Label } from "@repo/ui/label";
import { PasswordInput } from "@repo/ui/password-input";
import { signIn, twoFactor } from "@/lib/admin-auth-client";

/**
 * Login do Admin — duas etapas (US1): e-mail+senha e, quando a senha valida,
 * o segundo fator TOTP.
 *
 * Regras de segurança da tela (D1 / Feature 2.2):
 *   - Anti-enumeração: e-mail inexistente e senha errada devolvem a MESMA
 *     mensagem genérica de credenciais inválidas — a UI nunca revela qual dos
 *     dois falhou nem se a conta existe.
 *   - TOTP errado mantém a pessoa NA etapa de TOTP (não volta para a senha).
 *   - Lockout (5 erros → 15 min) vem do rate limit do servidor como 429; aqui
 *     ele vira uma mensagem clara de bloqueio temporário.
 *   - Loading é local ao botão (fica `loading`, não spinner de tela cheia).
 */

type Step = "credentials" | "totp";

const GENERIC_CREDENTIALS_ERROR = "E-mail ou senha incorretos.";
const LOCKOUT_ERROR =
  "Muitas tentativas seguidas. Por segurança, o acesso ficou bloqueado por 15 minutos. Tente novamente mais tarde.";

export default function LoginPage() {
  const router = useRouter();
  const emailId = useId();
  const passwordId = useId();
  const totpId = useId();

  const [step, setStep] = useState<Step>("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");

  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmitCredentials(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    setEmailError(null);
    setPasswordError(null);

    // Validação por campo (não confunde com a mensagem genérica de auth).
    let invalid = false;
    if (!email.trim()) {
      setEmailError("Informe o e-mail.");
      invalid = true;
    }
    if (!password) {
      setPasswordError("Informe a senha.");
      invalid = true;
    }
    if (invalid) return;

    setSubmitting(true);
    const { data, error } = await signIn.email({
      email: email.trim(),
      password,
    });
    setSubmitting(false);

    if (error) {
      // 429 = lockout do rate limit (5 erros em 15 min).
      setFormError(error.status === 429 ? LOCKOUT_ERROR : GENERIC_CREDENTIALS_ERROR);
      return;
    }

    // 2FA é obrigatório: o sign-in devolve twoFactorRedirect em vez de sessão.
    if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) {
      setCode("");
      setCodeError(null);
      setStep("totp");
      return;
    }

    // Caminho sem 2FA não deveria ocorrer (toda conta de Admin tem TOTP), mas
    // se ocorrer, a sessão já está criada. O gate `requireAdminContext` em
    // /clientes barra qualquer conta sem 2FA (F1-gate), então esse caminho não
    // vira porta de entrada sem segundo fator.
    router.push("/clientes");
  }

  async function onSubmitTotp(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    setCodeError(null);

    if (!code.trim()) {
      setCodeError("Informe o código do aplicativo autenticador.");
      return;
    }

    setSubmitting(true);
    const { error } = await twoFactor.verifyTotp({ code: code.trim() });
    setSubmitting(false);

    if (error) {
      // Permanece na etapa de TOTP com o erro no campo (não volta para a senha).
      setCodeError("Código inválido. Confira o aplicativo e tente de novo.");
      return;
    }

    router.push("/clientes");
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-bg px-6 py-12">
      <Card className="w-full max-w-sm">
        {step === "credentials" ? (
          <>
            <CardHeader>
              <CardTitle as="h1">Entrar no Zyma Admin</CardTitle>
              <CardDescription>
                Acesso restrito à operação da Zyma. É exigido segundo fator.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={onSubmitCredentials}
                noValidate
                className="flex flex-col gap-4"
              >
                {formError && (
                  <Alert variant="destructive">
                    <CircleAlert aria-hidden />
                    <AlertDescription>{formError}</AlertDescription>
                  </Alert>
                )}

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={emailId}>E-mail</Label>
                  <Input
                    id={emailId}
                    type="email"
                    autoComplete="email"
                    inputMode="email"
                    autoFocus
                    placeholder="voce@zyma.com.br"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    aria-invalid={emailError ? true : undefined}
                    aria-describedby={emailError ? `${emailId}-error` : undefined}
                  />
                  {emailError && (
                    <p id={`${emailId}-error`} className="text-sm text-danger">
                      {emailError}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={passwordId}>Senha</Label>
                  <PasswordInput
                    id={passwordId}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    aria-invalid={passwordError ? true : undefined}
                    aria-describedby={
                      passwordError ? `${passwordId}-error` : undefined
                    }
                  />
                  {passwordError && (
                    <p id={`${passwordId}-error`} className="text-sm text-danger">
                      {passwordError}
                    </p>
                  )}
                </div>

                <Button type="submit" className="w-full" loading={submitting}>
                  Continuar
                </Button>
              </form>
            </CardContent>
          </>
        ) : (
          <>
            <CardHeader>
              <CardTitle as="h1">Segundo fator</CardTitle>
              <CardDescription>
                Digite o código de 6 dígitos do seu aplicativo autenticador.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={onSubmitTotp}
                noValidate
                className="flex flex-col gap-4"
              >
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={totpId}>Código de verificação</Label>
                  <Input
                    id={totpId}
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    maxLength={6}
                    placeholder="000000"
                    value={code}
                    onChange={(e) =>
                      setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    aria-invalid={codeError ? true : undefined}
                    aria-describedby={codeError ? `${totpId}-error` : undefined}
                  />
                  {codeError && (
                    <p id={`${totpId}-error`} className="text-sm text-danger">
                      {codeError}
                    </p>
                  )}
                </div>

                <Button type="submit" className="w-full" loading={submitting}>
                  Entrar
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  className="w-full"
                  size="md"
                  disabled={submitting}
                  onClick={() => {
                    setStep("credentials");
                    setCode("");
                    setCodeError(null);
                    setFormError(null);
                  }}
                >
                  Voltar
                </Button>
              </form>
            </CardContent>
          </>
        )}
      </Card>
    </main>
  );
}
