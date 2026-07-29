import { redirect } from "next/navigation";
import { TemplateSectionSchema, can } from "@repo/contracts";
import { requireAppContext } from "@/lib/app-context";
import { tenantDb } from "@/lib/tenant";
import { ensureTemplates } from "@/lib/actions/scribe";
import { PageBackdrop } from "@/components/dashboard/page-backdrop";
import { PageHeader } from "@/components/dashboard/page-header";
import { Reveal } from "@/components/dashboard/reveal";
import { NoteTemplates } from "@/components/ajustes/note-templates";

export const dynamic = "force-dynamic";
export const metadata = { title: "Modelos de nota" };

/**
 * Ajustes → Modelos de nota (B26): a UI que faltava para o `ProntuarioTemplate`,
 * que reagrupa os 13 campos canônicos em seções. Distinto de `/ajustes/prontuario`
 * (roteiros de anamnese, entrada) — aqui é a FORMA da nota aprovada.
 *
 * RBAC `prontuario:create` — a mesma concessão que as actions exigem: quem
 * atende decide como sua nota se organiza. Gate no servidor.
 */
export default async function ModelosNotaPage() {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "prontuario", "create")) redirect("/ajustes");

  // Semeia os modelos padrão (SOAP adaptado/clássico) na 1ª visita.
  await ensureTemplates();

  const db = await tenantDb();
  const rows = await db.prontuarioTemplate.findMany({
    orderBy: [{ isDefault: "desc" }, { name: "asc" }],
  });

  const templates = rows.map((t) => ({
    id: t.id,
    name: t.name,
    isDefault: t.isDefault,
    // JSON de coluna é promessa, não tipo: revalida na fronteira.
    sections: TemplateSectionSchema.array().parse(t.sections),
  }));

  return (
    <div className="relative flex flex-col gap-6">
      <PageBackdrop />
      <Reveal>
        <PageHeader
          breadcrumbs={[{ label: "Ajustes", href: "/ajustes" }, { label: "Modelos de nota" }]}
          title="Modelos de nota"
          description="Como o prontuário aprovado é organizado em seções (SOAP e variações)."
        />
      </Reveal>
      <Reveal index={1}>
        <NoteTemplates templates={templates} />
      </Reveal>
    </div>
  );
}
