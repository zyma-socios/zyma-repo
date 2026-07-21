import Link from "next/link";
import { redirect } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { can } from "@repo/contracts";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { requireAppContext } from "@/lib/app-context";
import { getAiQuota } from "@/lib/ai-quota";
import { tenantDb } from "@/lib/tenant";
import { ensureTemplates } from "@/lib/actions/scribe";
import { PageBackdrop } from "@/components/dashboard/page-backdrop";
import { PageHeader } from "@/components/dashboard/page-header";
import { Reveal } from "@/components/dashboard/reveal";
import { NewConsultation } from "@/components/scribe/new-consultation";

export const dynamic = "force-dynamic";
export const metadata = { title: "Nova consulta" };

/** Entrada do scribe: consentimento (gate) + paciente. */
export default async function NovaConsultaPage({
  searchParams,
}: {
  searchParams: Promise<{ patient?: string; appointment?: string }>;
}) {
  const ctx = await requireAppContext();
  // RBAC no server: só quem cria prontuário grava (matriz §3.1 — MEDICO).
  if (!can(ctx.memberRole, "prontuario", "create")) redirect("/agenda");

  const { patient, appointment } = await searchParams;
  await ensureTemplates();

  const db = await tenantDb();
  const [patients, aiQuota] = await Promise.all([
    db.patient.findMany({
      select: { id: true, name: true },
      orderBy: { name: "asc" },
      take: 1000,
    }),
    getAiQuota(ctx.tenantId),
  ]);

  return (
    <div className="relative flex flex-col gap-6">
      <PageBackdrop />
      <Reveal>
        <PageHeader
          breadcrumbs={[
            { label: "Consultas", href: "/consultas" },
            { label: "Nova consulta" },
          ]}
          title="Nova consulta"
        />
      </Reveal>
      {aiQuota.exhausted && (
        <Reveal index={1}>
          <div className="mx-auto w-full max-w-xl">
            <Alert>
              <TriangleAlert strokeWidth={1.5} />
              <AlertTitle>Franquia de consultas com IA do mês esgotada</AlertTitle>
              <AlertDescription>
                Você ainda pode registrar consultas no modo manual.{" "}
                {can(ctx.memberRole, "billing", "manage") ? (
                  <Link
                    href="/ajustes/cobranca"
                    className="font-semibold text-primary underline-offset-4 hover:underline"
                  >
                    Fazer upgrade do plano
                  </Link>
                ) : (
                  "Peça à gestão da clínica um upgrade do plano para liberar mais consultas com IA."
                )}
              </AlertDescription>
            </Alert>
          </div>
        </Reveal>
      )}
      <Reveal index={aiQuota.exhausted ? 2 : 1}>
        <NewConsultation
          patients={patients}
          initialPatientId={patient ?? null}
          appointmentId={appointment ?? null}
        />
      </Reveal>
    </div>
  );
}
