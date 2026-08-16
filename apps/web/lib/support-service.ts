import "server-only";
import { after } from "next/server";
import { withTenant, type Prisma } from "@repo/db";
import {
  recordAdminSupportReply as gravarRespostaDoAdmin,
  type AdminSupportReplyPorts,
  type AdminSupportReplyResult,
} from "@repo/db/support-reply";
import { can, podeVerChamado, type SupportStatus } from "@repo/contracts";
import { requireAppContext } from "@/lib/app-context";
import { sendEmail } from "@/lib/email";
import { captureIssue, log } from "@/lib/observability";

/**
 * DOMÍNIO DO CANAL DE SUPORTE no servidor (SPEC-WEB-SITE sprint 4).
 *
 * Três coisas moram aqui, e nenhuma delas em componente:
 *
 *   1. `carregarChamadoVisivel` — o ÚNICO gate de "este chamado existe para
 *      você" (D45). Leitura e resposta usam o mesmo, porque quem não vê não
 *      responde, e uma segunda cópia da regra é a que vai divergir.
 *   2. `getSupportThread` — a thread para a tela da 4.2, já filtrada, e o
 *      AuditLog de quem leu chamado de OUTRA pessoa (D45).
 *   3. `recordAdminSupportReply` — a resposta do painel admin, agora FIADA
 *      aqui em vez de implementada aqui (ver o bloco no fim do arquivo).
 *
 * O que NUNCA aparece em log, métrica ou e-mail daqui: o corpo das mensagens.
 * Ele pode conter dado de paciente mesmo com o aviso na tela.
 */

/** Uma mensagem da thread, pronta para a UI (sem Date cru atravessando RSC). */
export interface SupportThreadMessage {
  id: string;
  authorType: "USUARIO" | "ADMIN";
  authorId: string;
  body: string;
  createdAtISO: string;
}

export interface SupportThread {
  id: string;
  category: string;
  subject: string;
  status: SupportStatus;
  openedByUserId: string;
  abertoPorVoce: boolean;
  createdAtISO: string;
  lastMessageAtISO: string;
  mensagens: SupportThreadMessage[];
  /**
   * Quem está lendo, e o que essa pessoa pode fazer — resolvidos AQUI porque
   * esta função já abriu a sessão para aplicar o gate de visibilidade.
   *
   * A página precisava dos dois (rotular "Você" nas mensagens e habilitar o
   * campo de resposta) e chamava `requireAppContext` por conta própria: duas
   * resoluções de sessão no mesmo request, e duas chances de a página e o
   * serviço discordarem sobre quem é o usuário. `podeResponder` sai daqui já
   * decidido em vez de `memberRole` cru — devolver o papel só devolveria a
   * matriz de permissão para dentro da página.
   */
  viewerUserId: string;
  podeResponder: boolean;
}

/**
 * Carrega o chamado SE ele existir para este usuário — senão devolve `null`.
 *
 * `null` cobre os três casos de uma vez, e é de propósito: chamado inexistente,
 * chamado de outra clínica (o RLS já o torna invisível) e chamado que o papel
 * não pode ver (D45). Quem chama traduz os três no MESMO 404. Distinguir seria
 * confirmar que o recurso existe — é isso que um teste de IDOR procura.
 *
 * ⚠️ NÃO DEVOLVE `lastMessageAt`, e a ausência é a correção do B65. Este era o
 * valor que a resposta lia aqui, comparava em MEMÓRIA e regravava — e entre esta
 * leitura e aquela escrita cabe a transação de outra pessoa inteira. Hoje quem
 * compara é o banco, no `where` do `updateMany` (`avancarLastMessageAt`), então
 * ninguém precisa do valor antigo em mãos. Devolvê-lo de novo é oferecer de
 * volta o ingrediente do defeito.
 */
export async function carregarChamadoVisivel(
  tx: Prisma.TransactionClient,
  args: { ticketId: string; memberRole: string; userId: string },
): Promise<{
  id: string;
  status: SupportStatus;
  openedByUserId: string;
} | null> {
  const ticket = await tx.supportTicket.findUnique({
    where: { id: args.ticketId },
    select: { id: true, status: true, openedByUserId: true },
  });
  if (!ticket) return null;
  if (
    !podeVerChamado({
      memberRole: args.memberRole,
      userId: args.userId,
      openedByUserId: ticket.openedByUserId,
    })
  ) {
    return null;
  }
  return ticket;
}

/**
 * Thread completa de um chamado, em ordem cronológica — ou `null` (→ 404 na
 * página). Usa o mesmo gate de visibilidade da resposta.
 *
 * `skipBillingGate`: a SPEC é explícita — o suporte continua acessível com a
 * assinatura inativa. É exatamente quando a pessoa precisa falar com alguém.
 *
 * `allowInactiveSeat`: pela mesma razão, um degrau adiante (BAIXA-3). Quem
 * perdeu o assento também lê e responde os chamados que abriu — "removeram meu
 * acesso" é justamente um dos motivos mais comuns de abrir chamado (D45).
 */
export async function getSupportThread(ticketId: string): Promise<SupportThread | null> {
  const ctx = await requireAppContext({
    skipBillingGate: true,
    allowInactiveSeat: true,
    allowSuspendedTenant: true,
  });
  return withTenant(ctx.tenantId, async (tx) => {
    const visivel = await carregarChamadoVisivel(tx, {
      ticketId,
      memberRole: ctx.memberRole,
      userId: ctx.userId,
    });
    if (!visivel) return null;

    const [ticket, mensagens] = await Promise.all([
      tx.supportTicket.findUnique({ where: { id: ticketId } }),
      tx.supportMessage.findMany({
        where: { ticketId },
        orderBy: { createdAt: "asc" },
      }),
    ]);
    if (!ticket) return null;

    /*
     * LEITURA DE CHAMADO ALHEIO DEIXA RASTRO (achado MÉDIA-4 do gate de
     * segurança).
     *
     * Pela D45 o ADMIN lê os chamados que MEDICO e SECRETARIA abriram, e a
     * própria D45 aceita essa consequência por escrito. O acesso é legítimo e
     * decidido — o que faltava era o rastro: numa consulta da ANPD, "quem leu o
     * quê" sem resposta é o problema, não o acesso.
     *
     * Três escolhas, e nenhuma é detalhe:
     *
     *   • SÓ quando não é o próprio chamado. Auditar a pessoa lendo o que ela
     *     mesma escreveu não informa ninguém e transforma a trilha em ruído —
     *     trilha barulhenta é trilha que ninguém lê.
     *   • O metadata leva SÓ o id opaco. Sem assunto e sem corpo, os dois texto
     *     livre que podem carregar dado de paciente. Mesma regra do
     *     `support.ticket_created` em `lib/actions/support.ts`.
     *   • Depois da leitura ter acontecido, dentro da MESMA transação. Registrar
     *     antes gravaria um acesso que um erro adiante desfaria — a trilha não
     *     pode afirmar um ato que não houve (AGENTS, invariante 5).
     *
     * Uma linha por abertura da tela, inclusive nas re-renderizações: cada uma é
     * uma leitura de verdade, e é isso que a trilha se propõe a contar.
     */
    if (ticket.openedByUserId !== ctx.userId) {
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "support.ticket_read",
          metadata: { ticketId },
        },
      });
    }

    return {
      id: ticket.id,
      category: ticket.category,
      subject: ticket.subject,
      status: ticket.status,
      openedByUserId: ticket.openedByUserId,
      abertoPorVoce: ticket.openedByUserId === ctx.userId,
      createdAtISO: ticket.createdAt.toISOString(),
      lastMessageAtISO: ticket.lastMessageAt.toISOString(),
      viewerUserId: ctx.userId,
      // Quem não vê não responde; quem vê ainda precisa de `support:create`.
      podeResponder: can(ctx.memberRole, "support", "create"),
      mensagens: mensagens.map((m) => ({
        id: m.id,
        authorType: m.authorType,
        authorId: m.authorId,
        body: m.body,
        createdAtISO: m.createdAt.toISOString(),
      })),
    };
  });
}

/* ── Resposta do ADMIN da Zyma (feature 4.3) ──────────────────────────────── */

export type { AdminSupportReplyResult };

/**
 * As portas de infraestrutura do WEB para a resposta do suporte.
 *
 * O módulo compartilhado (`@repo/db/support-reply`) não pode conhecer Resend nem
 * o `after()` do Next — é o pacote de dados, e o `apps/site` o importa só para o
 * formulário de contato. Então ele recebe os quatro pontos de contato com
 * infraestrutura, e cada app preenche com o que já tem.
 *
 * ⚠️ `reason` e `attempt` em INGLÊS, e não `motivo`/`tentativa`: o scrub de PHI
 * (`SAFE_CONTEXT_KEYS` em packages/core/src/observability/scrub.ts) é uma
 * allowlist, então chave fora dela sai como "[removido]". Com `motivo` o log
 * saía sem o porquê — que é o AC "autor fora da clínica: não enviar, e registrar
 * o motivo" deixando de valer na prática, e a mesma falha silenciosa que o B1
 * corrigiu.
 */
const PORTAS_DO_WEB: AdminSupportReplyPorts = {
  enviarEmail: sendEmail,
  agendar: after,
  aoPular: (motivo, contexto) => {
    log.suporte.info("aviso de resposta sem e-mail", { ...contexto, reason: motivo });
  },
  aoFalhar: async (erro, { tentativas, ...contexto }) => {
    /*
     * Sentry, não console. Este e-mail falha CALADO por natureza: ninguém
     * reclama de um aviso que não chegou — a pessoa só acha que o suporte
     * sumiu. O contexto vai sem e-mail e sem corpo (o scrub do captureIssue
     * cobre PII, mas o melhor jeito de não vazar corpo é não passar corpo).
     */
    await captureIssue(
      log.suporte,
      "E-mail de resposta do suporte não foi entregue",
      erro,
      { ...contexto, attempt: tentativas },
    );
  },
};

/**
 * PORTA DO PAINEL ADMIN — hoje FIAÇÃO, não mais implementação.
 *
 * A transação (mensagem ADMIN · `lastMessageAt` por comparação · status ·
 * `Notification` · `AuditLog`) MUDOU DE CASA no sprint 3 do painel: mora em
 * `packages/db/src/support-reply.ts`. O motivo está no cabeçalho de lá, e o
 * resumo é: o admin precisa escrever `Notification` e `AuditLog` do tenant, que
 * são tabelas fora do allowlist do painel — e duplicar uma transação de cinco
 * escritas em dois apps é como a trilha de auditoria começaria a divergir.
 *
 * O que sobra aqui é o que é DO WEB: o provedor de e-mail, o `after()` e o
 * Sentry. A assinatura pública não mudou —
 * `recordAdminSupportReply({ tenantId, ticketId, adminUserId, body })` — e as
 * suítes que a exercitam continuam entrando por esta porta.
 */
export function recordAdminSupportReply(input: unknown): Promise<AdminSupportReplyResult> {
  return gravarRespostaDoAdmin(input, PORTAS_DO_WEB);
}
