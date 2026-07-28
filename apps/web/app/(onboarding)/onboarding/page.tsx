"use client";

import { Suspense, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, Stethoscope } from "lucide-react";
import {
  CreateClinicOnboardingSchema,
  planQueryString,
  type ClinicProfile,
  type CreateClinicOnboardingInput,
} from "@repo/contracts";
import { Button } from "@repo/ui/button";
import { CardContent, CardDescription, CardHeader, CardTitle } from "@repo/ui/card";
import { Checkbox } from "@repo/ui/checkbox";
import { cn } from "@repo/ui/cn";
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
import { Label } from "@repo/ui/label";
import { authClient } from "@/lib/auth-client";
import { slugify } from "@/lib/slug";
import { completeOnboardingProfile } from "@/lib/actions/onboarding";
import { AuthCard } from "@/components/auth/auth-card";

/**
 * Onboarding em 2 passos (Passo 1 é o signup): perfil da conta (§3.0 das
 * regras) e criação da clínica. O perfil decide o papel do criador —
 * consultório próprio (ou clínica em que o criador atende) = ADMIN,MEDICO.
 */

const PROFILE_OPTIONS: {
  value: ClinicProfile;
  icon: typeof Stethoscope;
  title: string;
  description: string;
}[] = [
  {
    value: "CONSULTORIO",
    icon: Stethoscope,
    title: "Consultório próprio",
    description: "Atendo em consultório próprio, com ou sem apoio de recepção.",
  },
  {
    value: "CLINICA",
    icon: Building2,
    title: "Clínica com equipe",
    description: "Somos uma equipe: profissionais de saúde, recepção e gestão.",
  },
];

function OnboardingFlow() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Plano vindo do site (Épico 10): segue até a cobrança pré-selecionado.
  const planQuery = planQueryString({
    plano: searchParams.get("plano"),
    intervalo: searchParams.get("intervalo"),
  });
  const [step, setStep] = useState<"perfil" | "clinica">("perfil");
  const [perfil, setPerfil] = useState<ClinicProfile | null>(null);
  const [atende, setAtende] = useState(true);
  const [crm, setCrm] = useState("");
  const [perfilError, setPerfilError] = useState<string | null>(null);
  // Guarda a clínica já criada: no retry após um erro, reaproveita em vez de
  // criar outra (senão cada clique gerava uma clínica órfã).
  const createdOrgIdRef = useRef<string | null>(null);

  const { data: session } = authClient.useSession();
  const userCrm =
    (session?.user as { crm?: string | null } | undefined)?.crm ?? null;

  const willBeMedico = perfil === "CONSULTORIO" || (perfil === "CLINICA" && atende);
  const needsCrm = willBeMedico && !userCrm;

  const form = useForm<CreateClinicOnboardingInput>({
    resolver: zodResolver(CreateClinicOnboardingSchema),
    defaultValues: { name: "", specialty: "" },
  });

  function continueToClinic() {
    setPerfilError(null);
    if (!perfil) {
      setPerfilError("Escolha como você vai usar a Zyma.");
      return;
    }
    if (needsCrm && crm.trim().length < 2) {
      setPerfilError("Informe seu CRM (ex.: CRM/SP 123456).");
      return;
    }
    setStep("clinica");
  }

  async function onSubmit(values: CreateClinicOnboardingInput) {
    if (!perfil) return;

    let organizationId = createdOrgIdRef.current;
    if (!organizationId) {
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
      createdOrgIdRef.current = data.id;
      organizationId = data.id;
    }

    // Ativa o tenant na sessão (alimenta o RLS) antes de entrar no app.
    await authClient.organization.setActive({ organizationId });

    // Papel do criador + CRM + metadata.perfil — decididos no SERVER.
    const res = await completeOnboardingProfile({
      organizationId,
      perfil,
      atende: willBeMedico,
      crm: needsCrm ? crm.trim() : undefined,
    });
    if (!res.ok) {
      form.setError("root", { message: res.error });
      return;
    }

    // Self-service (M3): a clínica nasce e o checkout é OFERECIDO na sequência,
    // nunca bloqueia a criação. Navegação DURA (não router.push+refresh): como
    // acabamos de trocar a clínica ativa (setActive) e cruzar de (onboarding)
    // para (app), o load completo evita a transição travar e entra já com o
    // novo tenant no cookie.
    window.location.href = `/ajustes/cobranca?novo=1${planQuery ? `&${planQuery}` : ""}`;
  }

  if (step === "perfil") {
    return (
      <AuthCard>
        <CardHeader>
          <CardDescription className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
            Passo 2 de 3 · seu perfil
          </CardDescription>
          <CardTitle as="h1">Como você vai usar a Zyma?</CardTitle>
          <CardDescription>
            Isso ajusta papéis e sugestões. Dá para mudar depois em Ajustes.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {perfilError && (
            <p role="alert" className="text-sm text-danger">
              {perfilError}
            </p>
          )}

          <div role="radiogroup" aria-label="Perfil da conta" className="flex flex-col gap-3">
            {PROFILE_OPTIONS.map((opt) => {
              const selected = perfil === opt.value;
              const Icon = opt.icon;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setPerfil(opt.value)}
                  className={cn(
                    "flex items-start gap-3 rounded-lg border p-4 text-left transition-colors",
                    "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                    selected
                      ? "border-primary bg-sec-container/40"
                      : "border-border hover:border-primary/40",
                  )}
                >
                  <Icon
                    className={cn("mt-0.5 size-5 shrink-0", selected ? "text-primary" : "text-muted")}
                    strokeWidth={1.5}
                  />
                  <span>
                    <span className="block font-semibold">{opt.title}</span>
                    <span className="block text-sm text-text-2">{opt.description}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {perfil === "CLINICA" && (
            <div className="flex items-center gap-2 rounded-lg border border-border p-3">
              <Checkbox
                id="atende"
                checked={atende}
                onCheckedChange={(v) => setAtende(v === true)}
              />
              <Label htmlFor="atende" className="cursor-pointer font-normal text-text-2">
                Eu também atendo pacientes
              </Label>
            </div>
          )}

          {needsCrm && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="crm">CRM</Label>
              <Input
                id="crm"
                value={crm}
                onChange={(e) => setCrm(e.target.value)}
                placeholder="CRM/SP 123456"
                maxLength={20}
              />
              <p className="text-sm text-muted">
                Obrigatório para quem atende: sai nos documentos emitidos.
              </p>
            </div>
          )}

          <Button type="button" className="w-full" onClick={continueToClinic}>
            Continuar
          </Button>

          <p className="text-center text-sm text-text-2">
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

  return (
    <AuthCard>
      <CardHeader>
        <CardDescription className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
          Passo 3 de 3 ·{" "}
          {perfil === "CONSULTORIO" ? "seu consultório" : "sua clínica"}
        </CardDescription>
        <CardTitle as="h1">
          {perfil === "CONSULTORIO" ? "Crie seu consultório" : "Crie sua clínica"}
        </CardTitle>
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
                  <FormLabel>
                    {perfil === "CONSULTORIO" ? "Nome do consultório" : "Nome da clínica"}
                  </FormLabel>
                  <FormControl>
                    <Input
                      autoComplete="organization"
                      placeholder={
                        perfil === "CONSULTORIO" ? "Consultório Silva" : "Clínica Vida"
                      }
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
              {perfil === "CONSULTORIO"
                ? "Criar consultório e entrar"
                : "Criar clínica e entrar"}
            </Button>
          </form>
        </Form>

        <p className="mt-6 text-center text-sm text-text-2">
          <button
            type="button"
            onClick={() => setStep("perfil")}
            className="rounded-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            Voltar ao passo anterior
          </button>
        </p>
      </CardContent>
    </AuthCard>
  );
}

export default function OnboardingPage() {
  // useSearchParams exige Suspense no App Router.
  return (
    <Suspense fallback={null}>
      <OnboardingFlow />
    </Suspense>
  );
}
