import { Suspense } from "react";
import { redirect } from "next/navigation";
import { DocumentKindSchema, can } from "@repo/contracts";
import { prisma } from "@repo/db";
import { requireAppContext } from "@/lib/app-context";
import { tenantDb } from "@/lib/tenant";
import { DocumentsList, type DocumentRow } from "@/components/documents/documents-list";
import { PageBackdrop } from "@/components/dashboard/page-backdrop";
import { PageHeader } from "@/components/dashboard/page-header";
import { Reveal } from "@/components/dashboard/reveal";

export const dynamic = "force-dynamic";
export const metadata = { title: "Documentos" };

/**
 * Documentos (Épico 4): lista global dos PDFs emitidos pela clínica com
 * filtros por tipo/paciente/período/busca (estado na URL) e download por URL
 * assinada. MEDICO/ADMIN (matriz §3.1 — SECRETARIA nem vê o item no nav).
 * Documento é IMUTÁVEL (trilha CFM): emitiu errado, emite outro.
 */
export default async function DocumentosPage({
  searchParams,
}: {
  searchParams: Promise<{
    tipo?: string;
    paciente?: string;
    de?: string;
    ate?: string;
    q?: string;
    n?: string;
  }>;
}) {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "document", "read")) redirect("/");

  const params = await searchParams;
  const kind = DocumentKindSchema.safeParse(params.tipo);
  const take = Math.min(500, Math.max(50, Number(params.n) || 50));
  const de = params.de ? new Date(`${params.de}T00:00:00`) : null;
  const ate = params.ate ? new Date(`${params.ate}T23:59:59.999`) : null;

  const where = {
    ...(kind.success ? { kind: kind.data } : {}),
    ...(params.paciente ? { patientId: params.paciente } : {}),
    ...(de || ate
      ? {
          createdAt: {
            ...(de && !Number.isNaN(de.getTime()) ? { gte: de } : {}),
            ...(ate && !Number.isNaN(ate.getTime()) ? { lte: ate } : {}),
          },
        }
      : {}),
    ...(params.q
      ? { title: { contains: params.q, mode: "insensitive" as const } }
      : {}),
  };

  const db = await tenantDb();
  const [docs, total, patients] = await Promise.all([
    db.document.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: take + 1, // +1 para saber se há mais
    }),
    db.document.count({ where }),
    db.patient.findMany({
      select: { id: true, name: true },
      orderBy: { name: "asc" },
      take: 1000,
    }),
  ]);

  const hasMore = docs.length > take;
  const page = docs.slice(0, take);

  // Enriquecimento: nome do paciente, emissor e sessão de origem (via draft).
  const patientName = new Map(patients.map((p) => [p.id, p.name]));
  const issuerIds = [...new Set(page.map((d) => d.createdBy))];
  const draftIds = [...new Set(page.map((d) => d.draftId).filter((v): v is string => !!v))];

  const [issuers, sessions] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: issuerIds } },
      select: { id: true, name: true },
    }),
    draftIds.length > 0
      ? db.consultationSession.findMany({
          where: { draftId: { in: draftIds } },
          select: { id: true, draftId: true },
        })
      : Promise.resolve([]),
  ]);
  const issuerName = new Map(issuers.map((u) => [u.id, u.name]));
  const sessionByDraft = new Map(sessions.map((s) => [s.draftId, s.id]));

  const rows: DocumentRow[] = page.map((doc) => ({
    id: doc.id,
    createdAtISO: doc.createdAt.toISOString(),
    kind: doc.kind,
    title: doc.title,
    patientId: doc.patientId,
    patientName: patientName.get(doc.patientId) ?? "Paciente",
    issuerName: issuerName.get(doc.createdBy) ?? "—",
    sessionId: doc.draftId ? (sessionByDraft.get(doc.draftId) ?? null) : null,
    // Épico 5 (feature-detect): badge quando a coluna existir e estiver setada.
    signed: !!(doc as { signedPdfKey?: string | null }).signedPdfKey,
  }));

  return (
    <div className="relative flex flex-col gap-6">
      <PageBackdrop />
      <Reveal>
        <PageHeader
          title="Documentos"
          description="Receitas, atestados e pedidos de exame emitidos pela clínica. Documentos são imutáveis: emitiu errado, emita outro na consulta."
        />
      </Reveal>
      <Reveal index={1}>
        {/* useSearchParams no client exige Suspense. */}
        <Suspense fallback={null}>
          <DocumentsList
            documents={rows}
            patients={patients}
            hasMore={hasMore}
            total={total}
          />
        </Suspense>
      </Reveal>
    </div>
  );
}
