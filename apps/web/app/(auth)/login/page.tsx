"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CircleAlert } from "lucide-react";
import { LoginSchema, type LoginInput } from "@repo/contracts";
import { Alert, AlertDescription } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import { CardContent, CardDescription, CardHeader, CardTitle } from "@repo/ui/card";
import { Checkbox } from "@repo/ui/checkbox";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@repo/ui/form";
import { Input } from "@repo/ui/input";
import { PasswordInput } from "@repo/ui/password-input";
import { authClient } from "@/lib/auth-client";
import { safeInternalPath } from "@/lib/redirect";
import { AuthCard } from "@/components/auth/auth-card";
import { AuthDivider, GoogleButton } from "@/components/auth/google-button";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Destino pós-login (ex.: aceite de convite). Só paths internos.
  const redirectTo = safeInternalPath(searchParams.get("redirect")) ?? "/";
  // Falha no retorno do OAuth (errorCallbackURL) chega como ?error=google.
  const [formError, setFormError] = useState<string | null>(
    searchParams.get("error")
      ? "Não foi possível entrar com o Google. Tente novamente ou use e-mail e senha."
      : null,
  );

  const form = useForm<LoginInput>({
    resolver: zodResolver(LoginSchema),
    defaultValues: { email: "", password: "", remember: true },
  });

  async function onSubmit(values: LoginInput) {
    setFormError(null);
    const { error } = await authClient.signIn.email({
      email: values.email,
      password: values.password,
      rememberMe: values.remember ?? true,
    });
    if (error) {
      if (error.status === 403) {
        // Conta existe mas o e-mail ainda não foi verificado.
        setFormError(
          "Seu e-mail ainda não foi verificado. Enviamos um novo link de confirmação.",
        );
        await authClient.sendVerificationEmail({
          email: values.email,
          callbackURL: "/onboarding",
        });
        return;
      }
      setFormError("E-mail ou senha incorretos.");
      return;
    }
    // Sem organização, o guard do app manda para /onboarding.
    router.push(redirectTo);
  }

  return (
    <AuthCard>
      <CardHeader>
        <CardTitle as="h1">Entrar</CardTitle>
        <CardDescription>Acesse sua clínica na Zyma.</CardDescription>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            noValidate
            className="flex flex-col gap-4"
          >
            {formError && (
              <Alert variant="destructive">
                <CircleAlert aria-hidden />
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            )}

            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>E-mail</FormLabel>
                  <FormControl>
                    <Input
                      type="email"
                      autoComplete="email"
                      inputMode="email"
                      placeholder="voce@clinica.com.br"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <div className="flex items-center justify-between">
                    <FormLabel>Senha</FormLabel>
                    <Link
                      href="/forgot-password"
                      className="rounded-sm text-[0.8125rem] font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                    >
                      Esqueci minha senha
                    </Link>
                  </div>
                  <FormControl>
                    <PasswordInput autoComplete="current-password" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="remember"
              render={({ field }) => (
                <FormItem className="flex-row items-center gap-2">
                  <FormControl>
                    <Checkbox
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                  <FormLabel className="cursor-pointer font-normal text-text-2">
                    Manter conectado
                  </FormLabel>
                </FormItem>
              )}
            />

            <Button
              type="submit"
              className="w-full"
              loading={form.formState.isSubmitting}
            >
              Entrar
            </Button>
          </form>
        </Form>

        <AuthDivider />
        <GoogleButton label="Entrar com o Google" callbackURL={redirectTo} />

        <p className="mt-6 text-center text-sm text-text-2">
          Não tem conta?{" "}
          <Link
            href="/signup"
            className="rounded-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            Criar conta
          </Link>
        </p>
      </CardContent>
    </AuthCard>
  );
}

export default function LoginPage() {
  // useSearchParams exige Suspense no App Router.
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
