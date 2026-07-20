"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { TriangleAlert } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ResetPasswordSchema, type ResetPasswordInput } from "@repo/contracts";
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
import { PasswordInput } from "@repo/ui/password-input";
import { authClient } from "@/lib/auth-client";
import { AuthCard } from "@/components/auth/auth-card";

/** Token inválido/expirado (ou ausente): oferecer novo link. */
function ExpiredLink() {
  return (
    <AuthCard>
      <CardHeader className="items-center text-center">
        <span
          aria-hidden
          className="mb-2 inline-flex size-12 items-center justify-center self-center rounded-full bg-danger/10 text-danger"
        >
          <TriangleAlert className="size-6" strokeWidth={1.5} />
        </span>
        <CardTitle as="h1" className="text-center">Link expirado</CardTitle>
        <CardDescription className="text-center">
          Este link de redefinição não é mais válido. Solicite um novo para
          continuar.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Button asChild className="w-full">
          <Link href="/forgot-password">Solicitar novo link</Link>
        </Button>
        <Button asChild variant="ghost" className="w-full">
          <Link href="/login">Voltar ao login</Link>
        </Button>
      </CardContent>
    </AuthCard>
  );
}

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const linkError = searchParams.get("error");
  const [tokenRejected, setTokenRejected] = useState(false);

  const form = useForm<ResetPasswordInput>({
    resolver: zodResolver(ResetPasswordSchema),
    defaultValues: { password: "", confirm: "" },
  });

  if (!token || linkError || tokenRejected) {
    return <ExpiredLink />;
  }

  async function onSubmit(values: ResetPasswordInput) {
    const { error } = await authClient.resetPassword({
      newPassword: values.password,
      token: token!,
    });
    if (error) {
      setTokenRejected(true);
      return;
    }
    toast.success("Senha alterada.");
    router.push("/login");
  }

  return (
    <AuthCard>
      <CardHeader>
        <CardTitle as="h1">Redefinir senha</CardTitle>
        <CardDescription>Crie uma nova senha para sua conta.</CardDescription>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            noValidate
            className="flex flex-col gap-4"
          >
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nova senha</FormLabel>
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
              name="confirm"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Confirmar nova senha</FormLabel>
                  <FormControl>
                    <PasswordInput autoComplete="new-password" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Button
              type="submit"
              className="w-full"
              loading={form.formState.isSubmitting}
            >
              Redefinir senha
            </Button>
          </form>
        </Form>
      </CardContent>
    </AuthCard>
  );
}

export default function ResetPasswordPage() {
  // useSearchParams exige Suspense no App Router.
  return (
    <Suspense fallback={null}>
      <ResetPasswordForm />
    </Suspense>
  );
}
