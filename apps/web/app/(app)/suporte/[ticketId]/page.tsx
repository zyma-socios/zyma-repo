import { notFound } from "next/navigation";
import { prisma } from "@repo/db";
import { SupportCategorySchema } from "@repo/contracts";
import { Badge } from "@repo/ui/badge";
import { getSupportThread } from "@/lib/support-service";
import { formatClinicDayMonthTime } from "@/lib/date-format";
import { PageBackdrop } from "@/components/dashboard/page-backdrop";
import { PageHeader } from "@/components/dashboard/page-header";
import { Reveal } from "@/components/dashboard/reveal";
import {
  TicketThread,
  type ThreadMessageVM,
} from "@/components/suporte/ticket-thread";
import {
  SUPPORT_CATEGORY_LABEL,
  SUPPORT_STATUS_BADGE,
  SUPPORT_STATUS_LABEL,
} from "@/components/suporte/support-labels";

export const dynamic = "force-dynamic";
export const metadata = { title: "Chamado" };

/** Nome de quem responde do outro lado. Nunca o nome pessoal do atendente. */
const AUTOR_SUPORTE = "Suporte Zyma";

/**
 * /suporte/{ticketId} — a thread de um chamado.
 *
 * ── O 404 é ÚNICO, e isso é a feature ─────────────────────────────────────
 * `getSupportThread` devolve `null` nos TRÊS casos: o chamado não existe, é de
 * outra clínica (o RLS o torna invisível) ou o papel não pode vê-lo (D45 — um
 * MEDICO abrindo por URL direta o chamado da SECRETARIA da MESMA clínica). Aqui
 * os três viram o mesmo `notFound()`. Um 403 em qualquer um deles confirmaria
 * que o recurso existe, que é exatamente o que um teste de IDOR procura.
 *
 * A regra NÃO é reavaliada nesta página: o gate é um só, em
 * `lib/support-service.ts`. Uma segunda cópia é a que vai divergir.
 *
 * ── Uma sessão por request ────────────────────────────────────────────────
 * A página não chama `requireAppContext`: quem abre a sessão é
 * `getSupportThread` (precisa dela para aplicar o gate e o `skipBillingGate` —
 * a lista abrir e o chamado não seria pior do que não ter suporte nenhum), e ele
 * devolve `viewerUserId` e `podeResponder` junto com a thread. Antes eram duas
 * resoluções de sessão no mesmo request, com a página e o serviço podendo
 * discordar sobre quem é o usuário.
 */
export default async function ChamadoPage({
  params,
}: {
  params: Promise<{ ticketId: string }>;
}) {
  const { ticketId } = await params;

  const thread = await getSupportThread(ticketId);
  if (!thread) notFound();

  /*
   * Nome dos autores. Mensagem de ADMIN nunca vira nome de pessoa: quem responde
   * é a Zyma, e o `authorId` dela é um `AdminUser` de outro domínio de auth —
   * o `apps/web` não o resolve nem deve.
   */
  const idsDaClinica = [
    ...new Set(
      thread.mensagens.filter((m) => m.authorType === "USUARIO").map((m) => m.authorId),
    ),
  ];
  const usuarios = idsDaClinica.length
    ? await prisma.user.findMany({
        where: { id: { in: idsDaClinica } },
        select: { id: true, name: true },
      })
    : [];
  const nomePorId = new Map(usuarios.map((u) => [u.id, u.name]));

  const mensagens: ThreadMessageVM[] = thread.mensagens.map((m) => ({
    id: m.id,
    authorType: m.authorType,
    body: m.body,
    quando: formatClinicDayMonthTime(new Date(m.createdAtISO)),
    autor:
      m.authorType === "ADMIN"
        ? AUTOR_SUPORTE
        : m.authorId === thread.viewerUserId
          ? "Você"
          : (nomePorId.get(m.authorId) ?? "Alguém da equipe"),
  }));

  // `category` volta do serviço como string crua; um valor fora do enum vira o
  // próprio código em vez de derrubar a página.
  const categoria = SupportCategorySchema.safeParse(thread.category);

  return (
    <div className="relative flex flex-col gap-6">
      <PageBackdrop />

      <Reveal>
        <PageHeader
          breadcrumbs={[
            { label: "Suporte", href: "/suporte" },
            { label: thread.subject },
          ]}
          title={thread.subject}
          description={
            <span className="flex flex-wrap items-center gap-2">
              <Badge variant={SUPPORT_STATUS_BADGE[thread.status]}>
                {SUPPORT_STATUS_LABEL[thread.status]}
              </Badge>
              <span>
                {categoria.success
                  ? SUPPORT_CATEGORY_LABEL[categoria.data]
                  : thread.category}{" "}
                · aberto em {formatClinicDayMonthTime(new Date(thread.createdAtISO))}
              </span>
            </span>
          }
        />
      </Reveal>

      <Reveal index={1}>
        <TicketThread
          ticketId={thread.id}
          status={thread.status}
          mensagens={mensagens}
          podeResponder={thread.podeResponder}
        />
      </Reveal>
    </div>
  );
}
