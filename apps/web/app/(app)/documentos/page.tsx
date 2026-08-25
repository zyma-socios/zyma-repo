import { Suspense } from "react";
import { redirect } from "next/navigation";
import { DocumentKindSchema, can } from "@repo/contracts";
import { prisma } from "@repo/db";
import { resolvePage } from "@repo/ui/pagination";
import { requireAppContext } from "@/lib/app-context";
import { zonedDayRange } from "@/lib/date-format";
import { tenantDb } from "@/lib/tenant";
import { DocumentsList, type DocumentRow } from "@/components/documents/documents-list";
import { PageBackdrop } from "@/components/dashboard/page-backdrop";
import { PageHeader } from "@/components/dashboard/page-header";
import { Reveal } from "@/components/dashboard/reveal";

export const dynamic = "force-dynamic";
export const metadata = { title: "Documentos" };

/** Documentos por página. */
const PER_PAGE = 25;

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
    p?: string;
  }>;
}) {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "document", "read")) redirect("/");

  const params = await searchParams;
  const kind = DocumentKindSchema.safeParse(params.tipo);
  // Filtro de/até no fuso da CLÍNICA (B9): `new Date("…T00:00:00")` era parseado
  // em UTC no servidor, então o intervalo começava/terminava 3h fora do dia civil.
  const deRange = params.de ? zonedDayRange(params.de) : null;
  const ateRange = params.ate ? zonedDayRange(params.ate) : null;

  const where = {
    ...(kind.success ? { kind: kind.data } : {}),
    ...(params.paciente ? { patientId: params.paciente } : {}),
    ...(deRange || ateRange
      ? {
          createdAt: {
            ...(deRange ? { gte: deRange.start } : {}),
            // `end` do dia é EXCLUSIVO (00:00 do dia seguinte) → cobre o dia
            // civil brasileiro inteiro sem depender de "23:59:59.999".
            ...(ateRange ? { lt: ateRange.end } : {}),
          },
        }
      : {}),
    ...(params.q
      ? { title: { contains: params.q, mode: "insensitive" as const } }
      : {}),
  };

  const db = await tenantDb();
  const total = await db.document.count({ where });

  /*
   * Paginação por OFFSET (Épico 20, Bloco 3). Aqui `createdAt` é IMUTÁVEL
   * (documento emitido não muda), então cursor também funcionaria e seria mais
   * estável. Escolhi offset assim mesmo por dois motivos:
   * 1. o `count` do total JÁ existia nesta tela (era o único do app que fazia
   *    certo), então o custo extra do offset é zero;
   * 2. documento é o caso em que a pessoa procura algo antigo por data, e
   *    "ir para a página 7" vale mais do que a estabilidade de um cursor.
   *
   * O que saiu: o padrão "carregar mais" por `?n=` crescente, que refazia a
   * consulta INTEIRA maior a cada clique (n=50, 100, 150...) e travava em 500
   * sem avisar.
   */
  const { page: currentPage, skip, take, totalPages } = resolvePage(
    params.p,
    total,
    PER_PAGE,
  );

  const [page, patients] = await Promise.all([
    db.document.findMany({
      where,
      // `id` como desempate: dois documentos emitidos no mesmo instante
      // trocariam de lugar entre páginas.
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take,
    }),
    db.patient.findMany({
      select: { id: true, name: true },
      orderBy: { name: "asc" },
      take: 1000,
    }),
  ]);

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
    /* Sprint 2 da SPEC-ICP-CERTILLION: qual adapter assinou, lido da COLUNA.
       É o que mantém o acervo do beta marcado como teste depois de a
       Certillion real entrar (AC-2.2.3) — a env muda, a linha não. */
    signatureAdapter: (doc as { signatureAdapter?: string | null }).signatureAdapter ?? null,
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
            total={total}
            page={currentPage}
            totalPages={totalPages}
          />
        </Suspense>
      </Reveal>
    </div>
  );
}
