import { redirect } from "next/navigation";
import { listSupportTickets } from "@/lib/actions/support";
import { formatClinicDayMonthTime, formatClinicRelative } from "@/lib/date-format";
import { PageBackdrop } from "@/components/dashboard/page-backdrop";
import {
  SupportPageClient,
  type SupportTicketCard,
} from "@/components/suporte/support-page-client";
import {
  parseSupportFilters,
  type SupportSearchParams,
} from "@/components/suporte/support-filters";

export const dynamic = "force-dynamic";
export const metadata = { title: "Suporte" };

/**
 * /suporte — canal de suporte dentro do app (SPEC-WEB-SITE sprint 4, D44/D45).
 *
 * ── Esta página NÃO consulta o banco ───────────────────────────────────────
 * Ela normaliza a URL e chama `listSupportTickets`, a server action que a
 * `api_spec` declara como o endpoint da listagem. Chamada de dentro de um RSC,
 * uma server action é só uma chamada de função no servidor — não há round-trip
 * nem custo de rede.
 *
 * A versão anterior montava o próprio `where` aqui, espelhando
 * `encontros/page.tsx`, e o resultado eram DOIS lugares construindo o filtro de
 * visibilidade da D45 — com a action, o endpoint da SPEC, sem chamador nenhum.
 * Duas cópias de uma regra de autorização não são redundância: são a segunda,
 * que ninguém lembra de mudar junto.
 *
 * ── O que sobrou aqui, e por quê ───────────────────────────────────────────
 * • `parseSupportFilters`: a URL é entrada hostil (`?status=FECHADOO`, `?p=-4`)
 *   e a tela de suporte é a última que pode dar 500. Ele normaliza para valores
 *   que o contrato aceita; o schema da action valida de novo, porque a action é
 *   um endpoint HTTP e não depende de quem a chama ter sido educado.
 * • A formatação de data, por `lib/date-format` (B9): a action devolve ISO, o
 *   fuso é o da clínica e a string tem que ser calculada no servidor — no
 *   cliente, "há 2 min" daria erro de hidratação e o absoluto voltaria ao fuso
 *   do navegador.
 *
 * ── `skipBillingGate` ──────────────────────────────────────────────────────
 * Mora dentro da action, junto com a sessão e o papel. Sem ele, a clínica com
 * assinatura vencida cairia em /ajustes/cobranca ao abrir esta página — um gate
 * de cobrança na porta do suporte transforma um problema de pagamento em cliente
 * sem canal, justamente quando ele mais precisa falar com alguém.
 */
export default async function SuportePage({
  searchParams,
}: {
  searchParams: Promise<SupportSearchParams>;
}) {
  const filtros = parseSupportFilters(await searchParams);

  const resultado = await listSupportTickets(filtros);
  if (!resultado.ok) {
    /*
     * Papel sem `support:read_own` (nenhum hoje — mas a matriz muda, e a porta
     * fica) sai para o Início. Qualquer outra falha vira `throw`, que é como o
     * App Router chega em `error.tsx` — o estado de erro COM RETRY que o
     * baseline de listagem exige. Renderizar uma lista vazia aqui seria mentir:
     * "você não tem chamados" e "não consegui buscar" não são a mesma tela.
     */
    if (resultado.code === "SEM_PERMISSAO") redirect("/");
    throw new Error(resultado.error);
  }

  const { rows, total, page, totalPages, escopo, podeAbrir } = resultado.data;

  const agora = new Date();
  const cards: SupportTicketCard[] = rows.map((t) => ({
    id: t.id,
    subject: t.subject,
    category: t.category,
    status: t.status,
    mensagens: t.mensagens,
    abertoPorVoce: t.abertoPorVoce,
    abertoPor: t.abertoPor,
    ultimaMensagemRelativa: formatClinicRelative(new Date(t.lastMessageAtISO), agora),
    ultimaMensagemAbsoluta: formatClinicDayMonthTime(new Date(t.lastMessageAtISO)),
  }));

  return (
    <div className="relative flex flex-col gap-6">
      <PageBackdrop />
      <SupportPageClient
        rows={cards}
        total={total}
        page={page}
        totalPages={totalPages}
        escopo={escopo}
        // A página EFETIVA vem da action (já limitada ao total): a toolbar e a
        // paginação precisam montar hrefs a partir de onde a lista realmente está.
        filtros={{ ...filtros, page }}
        podeAbrir={podeAbrir}
      />
    </div>
  );
}
