import { redirect } from "next/navigation";
import { AnamneseQuestionSchema, can } from "@repo/contracts";
import { withTenant } from "@repo/db";
import { requireAppContext } from "@/lib/app-context";
import { tenantDb } from "@/lib/tenant";
import { ensureAnamneseTemplates } from "@/lib/anamnese";
import { PageBackdrop } from "@/components/dashboard/page-backdrop";
import { PageHeader } from "@/components/dashboard/page-header";
import { Reveal } from "@/components/dashboard/reveal";
import { AnamneseTemplates } from "@/components/ajustes/anamnese-templates";

export const dynamic = "force-dynamic";
export const metadata = { title: "Prontuário" };

/**
 * Ajustes → Prontuário: modelos de anamnese dirigida (Épico 30).
 *
 * RBAC: `prontuario:create` — a MESMA concessão que `saveAnamneseTemplate`
 * exige no servidor. Anamnese é roteiro clínico, então quem monta é quem
 * atende; gestor puro não entra. Gate no servidor, não escondendo o link.
 */
export default async function AjustesProntuarioPage() {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "prontuario", "create")) redirect("/ajustes");

  await withTenant(ctx.tenantId, (tx) => ensureAnamneseTemplates(tx, ctx.tenantId));

  const db = await tenantDb();
  const rows = await db.anamneseTemplate.findMany({
    orderBy: [{ system: "desc" }, { name: "asc" }],
  });

  const templates = rows.map((t) => ({
    id: t.id,
    name: t.name,
    system: t.system,
    // JSON de coluna é promessa, não tipo: revalida na fronteira.
    questions: AnamneseQuestionSchema.array().parse(t.questions),
  }));

  return (
    <div className="relative flex flex-col gap-6">
      <PageBackdrop />
      <Reveal>
        <PageHeader
          breadcrumbs={[{ label: "Ajustes", href: "/ajustes" }, { label: "Prontuário" }]}
          title="Prontuário"
          description="Roteiros de anamnese dirigida usados durante o encontro."
        />
      </Reveal>
      <Reveal index={1}>
        <AnamneseTemplates templates={templates} />
      </Reveal>
    </div>
  );
}
