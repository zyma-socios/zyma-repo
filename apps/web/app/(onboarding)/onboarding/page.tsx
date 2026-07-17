"use client";

import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  CreateClinicOnboardingSchema,
  type CreateClinicOnboardingInput,
} from "@repo/contracts";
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
import { Input } from "@repo/ui/input";
import { authClient } from "@/lib/auth-client";
import { slugify } from "@/lib/slug";
import { AuthCard } from "@/components/auth/auth-card";

export default function OnboardingPage() {
  const router = useRouter();

  const form = useForm<CreateClinicOnboardingInput>({
    resolver: zodResolver(CreateClinicOnboardingSchema),
    defaultValues: { name: "", specialty: "" },
  });

  async function onSubmit(values: CreateClinicOnboardingInput) {
    const { data, error } = await authClient.organization.create({
      name: values.name,
      // Sufixo aleatório evita colisão de slug entre clínicas homônimas.
      slug: `${slugify(values.name)}-${Math.random().toString(36).slice(2, 7)}`,
      metadata: values.specialty ? { specialty: values.specialty } : undefined,
    });
    if (error || !data) {
      form.setError("root", {
        message: "Não foi possível criar a clínica. Tente novamente.",
      });
      return;
    }
    // Ativa o tenant na sessão (alimenta o RLS) antes de entrar no app.
    await authClient.organization.setActive({ organizationId: data.id });
    // Self-service pagante (M3): a clínica nasce e o checkout é OFERECIDO na
    // sequência — a criação da conta nunca fica bloqueada pelo pagamento.
    router.push("/ajustes/cobranca?novo=1");
    router.refresh();
  }

  return (
    <AuthCard>
      <CardHeader>
        <CardDescription className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
          Passo 2 de 2 · sua clínica
        </CardDescription>
        <CardTitle>Crie sua clínica</CardTitle>
        <CardDescription>
          É o espaço da sua equipe e dos seus pacientes. Você poderá convidar
          pessoas depois.
        </CardDescription>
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
                  <FormLabel>Nome da clínica</FormLabel>
                  <FormControl>
                    <Input
                      autoComplete="organization"
                      placeholder="Clínica Vida"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="specialty"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    Especialidade{" "}
                    <span className="font-normal text-muted">(opcional)</span>
                  </FormLabel>
                  <FormControl>
                    <Input placeholder="Ex.: Cardiologia" {...field} />
                  </FormControl>
                  <FormDescription>
                    Ajuda a personalizar seus modelos de prontuário.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Button
              type="submit"
              className="w-full"
              loading={form.formState.isSubmitting}
            >
              Criar clínica e entrar
            </Button>
          </form>
        </Form>

        <p className="mt-6 text-center text-sm text-text-2">
          <button
            type="button"
            onClick={async () => {
              await authClient.signOut();
              router.push("/login");
            }}
            className="rounded-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            Sair e entrar com outra conta
          </button>
        </p>
      </CardContent>
    </AuthCard>
  );
}
