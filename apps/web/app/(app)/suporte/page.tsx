import { redirect } from "next/navigation";
import { prisma, type Prisma } from "@repo/db";
import { SUPPORT_PAGE_SIZE, can, supportVisibility } from "@repo/contracts";
import { resolvePage } from "@repo/ui/pagination";
import { requireAppContext } from "@/lib/app-context";
import { tenantDb } from "@/lib/tenant";
import { formatClinicDayMonthTime, formatClinicRelative } from "@/lib/date-format";
import { PageBackdrop } from "@/components/dashboard/page-backdrop";
import {
  SupportPageClient,
  type SupportTicketCard,
} from "@/components/suporte/support-page-client";
import {
  parseSupportFilters,
  type SupportSearchParams,
  type SupportSort,
} from "@/components/suporte/support-filters";

export const dynamic = "force-dynamic";
export const metadata = { title: "Suporte" };

/**
 * ORDENAÇÃO — sempre com `id` como último critério.
 *
 * Sem desempate, dois chamados com o mesmo `lastMessageAt` (duas mensagens no
 * mesmo segundo, que acontece) podem trocar de lugar entre a página 1 e a 2 e
 * sumir da paginação. Mesma lição de `app/(app)/encontros/page.tsx`.
 */
const ORDENACAO: Record<SupportSort, Prisma.SupportTicketOrderByWithRelationInput[]> = {
  recentes: [{ lastMessageAt: "desc" }, { id: "desc" }],
  antigos: [{ lastMessageAt: "asc" }, { id: "asc" }],
  abertura: [{ createdAt: "desc" }, { id: "desc" }],
};

/**
 * /suporte — canal de suporte dentro do app (SPEC-WEB-SITE sprint 4, D44/D45).
 *
 * ── `skipBillingGate` ──────────────────────────────────────────────────────
 * Sem ele, a clínica com assinatura vencida cai em /ajustes/cobranca ao abrir
 * qualquer página de `(app)` — inclusive esta. Um gate de cobrança na porta do
 * suporte transforma um problema de pagamento em cliente sem canal, justamente
 * na hora em que ele mais precisa falar com alguém. Mesmo motivo de
 * `app/(app)/ajustes/perfil/page.tsx:19`.
 *
 * ── Por que a query mora AQUI ──────────────────────────────────────────────
 * Como em `encontros/page.tsx` (o espelho declarado na SPEC), a listagem é uma
 * query de RSC. A regra de visibilidade da D45 NÃO é reimplementada: ela vem
 * inteira de `supportVisibility()` (o helper puro de @repo/contracts) e vai
 * direto ao `where` — o mesmo helper que a server action `listSupportTickets`
 * usa. Chamado que o papel não pode ver não é buscado, então não atravessa a
 * rede nem fica legível no payload do RSC.
 *
 * ⚠️ DIVERGÊNCIA REPORTADA (não resolvida em silêncio): o baseline de
 * `tipo_ui=listagem` exige busca textual, filtro por categoria e ordenação, e o
 * contrato de `listSupportTicketsSchema` só aceita `status` e `page`. Passar por
 * ela deixaria três critérios de aceite sem como cumprir. A alternativa seria
 * mexer na camada de servidor, que está fora do escopo desta feature.
 */
export default async function SuportePage({
  searchParams,
}: {
  searchParams: Promise<SupportSearchParams>;
}) {
  const ctx = await requireAppContext({ skipBillingGate: true });
  // Fail-closed mesmo sem papel excluído hoje: a matriz muda, a porta fica.
  if (!can(ctx.memberRole, "support", "read_own")) redirect("/");

  const filtros = parseSupportFilters(await searchParams);
  const { escopo, filtroDoWhere } = supportVisibility(ctx.memberRole, ctx.userId);

  /*
   * O `where` COMPLETO: o RLS isola a clínica, `filtroDoWhere` isola o papel
   * dentro dela (D45), e o resto é o filtro que o usuário escolheu na URL.
   *
   * A busca cobre o ASSUNTO, não o corpo das mensagens. O corpo pode conter dado
   * de paciente digitado apesar do aviso — indexá-lo ou varrê-lo espalharia esse
   * dado por mais um caminho, e o teto de 5.000 caracteres deixaria de ser a
   * única superfície onde ele existe.
   */
  const where: Prisma.SupportTicketWhereInput = {
    tenantId: ctx.tenantId,
    ...filtroDoWhere,
    ...(filtros.status ? { status: filtros.status } : {}),
    ...(filtros.category ? { category: filtros.category } : {}),
    ...(filtros.q ? { subject: { contains: filtros.q, mode: "insensitive" } } : {}),
  };

  const db = await tenantDb();

  // A contagem é query PRÓPRIA sobre o filtro inteiro — `rows.length` contaria
  // a página, e a paginação passaria a mentir a partir do vigésimo primeiro.
  const total = await db.supportTicket.count({ where });
  const { page, skip, take, totalPages } = resolvePage(
    String(filtros.page),
    total,
    SUPPORT_PAGE_SIZE,
  );

  const tickets = await db.supportTicket.findMany({
    where,
    orderBy: ORDENACAO[filtros.ord],
    skip,
    take,
    include: { _count: { select: { messages: true } } },
  });

  /*
   * Nome de quem abriu — só no escopo `clinica`, e só para os ids desta página.
   * `user` é tabela da camada de auth (fora do RLS de domínio), então a consulta
   * é explícita por id: nunca "todos os usuários".
   */
  let nomePorUserId = new Map<string, string>();
  if (escopo === "clinica" && tickets.length > 0) {
    const ids = [...new Set(tickets.map((t) => t.openedByUserId))];
    const usuarios = await prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });
    nomePorUserId = new Map(usuarios.map((u) => [u.id, u.name]));
  }

  // Datas viram string AQUI, no servidor, pelo fuso da clínica (B9). No cliente
  // o relativo daria erro de hidratação (dois instantes diferentes) e o absoluto
  // voltaria ao fuso do navegador.
  const agora = new Date();
  const rows: SupportTicketCard[] = tickets.map((t) => ({
    id: t.id,
    subject: t.subject,
    category: t.category,
    status: t.status,
    mensagens: t._count.messages,
    abertoPorVoce: t.openedByUserId === ctx.userId,
    abertoPor: escopo === "clinica" ? (nomePorUserId.get(t.openedByUserId) ?? null) : null,
    ultimaMensagemRelativa: formatClinicRelative(t.lastMessageAt, agora),
    ultimaMensagemAbsoluta: formatClinicDayMonthTime(t.lastMessageAt),
  }));

  return (
    <div className="relative flex flex-col gap-6">
      <PageBackdrop />
      <SupportPageClient
        rows={rows}
        total={total}
        page={page}
        totalPages={totalPages}
        escopo={escopo}
        filtros={{ ...filtros, page }}
        podeAbrir={can(ctx.memberRole, "support", "create")}
      />
    </div>
  );
}
