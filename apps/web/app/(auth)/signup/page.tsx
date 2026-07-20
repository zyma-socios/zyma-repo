"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { SignupSchema, planQueryString, type SignupInput } from "@repo/contracts";
import { Button } from "@repo/ui/button";
import { CardContent, CardDescription, CardHeader, CardTitle } from "@repo/ui/card";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@repo/ui/form";
import { Checkbox } from "@repo/ui/checkbox";
import { Input } from "@repo/ui/input";
import { PasswordInput } from "@repo/ui/password-input";
import { authClient } from "@/lib/auth-client";
import { safeInternalPath } from "@/lib/redirect";
import { TERMS_VERSION } from "@/lib/legal-terms";
import { AuthCard } from "@/components/auth/auth-card";
import { CheckEmail } from "@/components/auth/check-email";
import { AuthDivider, GoogleButton } from "@/components/auth/google-button";

function SignupForm() {
  const searchParams = useSearchParams();
  // Plano escolhido no site (?plano=&intervalo=) atravessa a verificação de
  // e-mail via callbackURL e chega à cobrança (Épico 10).
  const planQuery = planQueryString({
    plano: searchParams.get("plano"),
    intervalo: searchParams.get("intervalo"),
  });
  // Destino pós-verificação (ex.: aceite de convite). Default: onboarding.
  const baseRedirect =
    safeInternalPath(searchParams.get("redirect")) ?? "/onboarding";
  const redirectTo = planQuery
    ? `${baseRedirect}${baseRedirect.includes("?") ? "&" : "?"}${planQuery}`
    : baseRedirect;
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [emailTaken, setEmailTaken] = useState(false);

  const form = useForm<SignupInput>({
    resolver: zodResolver(SignupSchema),
    defaultValues: { name: "", email: "", password: "", acceptedTerms: false },
  });
  const acceptedTerms = form.watch("acceptedTerms");

  async function onSubmit(values: SignupInput) {
    setEmailTaken(false);
    const { error } = await authClient.signUp.email({
      name: values.name,
      email: values.email,
      password: values.password,
      // Evidência de aceite (Épico 7): o hook user.create.after converte em
      // TermsAcceptance com IP/UA. Sem a caixa marcada o Zod barra antes.
      acceptedTermsVersion: TERMS_VERSION,
      // Destino do link de verificação: já logado, cai no passo 2 (clínica)
      // — ou de volta ao convite, quando veio de lá.
      callbackURL: redirectTo,
    });
    if (error) {
      if (error.code === "USER_ALREADY_EXISTS") {
        setEmailTaken(true);
        form.setError("email", { message: "Este e-mail já tem conta." });
        return;
      }
      form.setError("root", {
        message: "Não foi possível criar a conta. Tente novamente.",
      });
      return;
    }
    // requireEmailVerification está ativo: a sessão só nasce após o clique no link.
    setSentTo(values.email);
  }

  if (sentTo) {
    return (
      <CheckEmail
        email={sentTo}
        onResend={async () => {
          await authClient.sendVerificationEmail({
            email: sentTo,
            callbackURL: redirectTo,
          });
        }}
      />
    );
  }

  return (
    <AuthCard>
      <CardHeader>
        <CardTitle as="h1">Criar sua conta</CardTitle>
        <CardDescription>Passo 1 de 2 · seus dados</CardDescription>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            noValidate
            className="flex flex-col gap-4"
          >
            {form.formState.errors.root && (
              <p role="alert" className="text-sm text-danger">
                {form.formState.errors.root.message}
              </p>
            )}

            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nome</FormLabel>
                  <FormControl>
                    <Input
                      autoComplete="name"
                      placeholder="Ana Souza"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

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
                  {emailTaken && (
                    <p className="text-xs">
                      <Link
                        href="/login"
                        className="rounded-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                      >
                        Entrar com este e-mail →
                      </Link>
                    </p>
                  )}
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Senha</FormLabel>
                  <FormControl>
                    <PasswordInput autoComplete="new-password" {...field} />
                  </FormControl>
                  <FormDescription>Mínimo 8 caracteres.</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="acceptedTerms"
              render={({ field }) => (
                <FormItem>
                  <div className="flex items-start gap-2">
                    <FormControl>
                      <Checkbox
                        checked={field.value}
                        onCheckedChange={(v) => field.onChange(v === true)}
                        aria-describedby="termos-desc"
                      />
                    </FormControl>
                    <FormLabel
                      id="termos-desc"
                      className="cursor-pointer text-sm font-normal leading-snug text-text-2"
                    >
                      Li e concordo com a{" "}
                      <Link
                        href="/privacidade"
                        target="_blank"
                        className="font-semibold text-primary underline-offset-4 hover:underline"
                      >
                        Política de Privacidade e os Termos de Uso e
                        Consentimento
                      </Link>
                      .
                    </FormLabel>
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Button
              type="submit"
              className="w-full"
              loading={form.formState.isSubmitting}
            >
              Criar conta
            </Button>
          </form>
        </Form>

        <AuthDivider />
        <GoogleButton
          label="Continuar com o Google"
          callbackURL={redirectTo}
          disabled={!acceptedTerms}
          disabledHint="Marque o aceite da Política e dos Termos para continuar com o Google."
        />

        <p className="mt-6 text-center text-sm text-text-2">
          Já tenho conta:{" "}
          <Link
            href="/login"
            className="rounded-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            Entrar
          </Link>
        </p>
      </CardContent>
    </AuthCard>
  );
}

export default function SignupPage() {
  // useSearchParams exige Suspense no App Router.
  return (
    <Suspense fallback={null}>
      <SignupForm />
    </Suspense>
  );
}
