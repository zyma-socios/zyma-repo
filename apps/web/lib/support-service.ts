import "server-only";
import { after } from "next/server";
import { withTenant, type Prisma } from "@repo/db";
import {
  AdminReplySupportTicketSchema,
  can,
  nextLastMessageAt,
  nextStatusAfterAdminReply,
  podeVerChamado,
  type SupportStatus,
} from "@repo/contracts";
import { requireAppContext } from "@/lib/app-context";
import { entregarAvisoDeRespostaDoSuporte } from "@/lib/support-notify";
import { log } from "@/lib/observability";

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
 *   3. `recordAdminSupportReply` — a PORTA que o painel admin (SPEC-ADMIN-
 *      OPERACAO sprint 3, ainda não construído) chama para responder um chamado.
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
 */
export async function carregarChamadoVisivel(
  tx: Prisma.TransactionClient,
  args: { ticketId: string; memberRole: string; userId: string },
): Promise<{
  id: string;
  status: SupportStatus;
  openedByUserId: string;
  lastMessageAt: Date;
} | null> {
  const ticket = await tx.supportTicket.findUnique({
    where: { id: args.ticketId },
    select: { id: true, status: true, openedByUserId: true, lastMessageAt: true },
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
  const ctx = await requireAppContext({ skipBillingGate: true, allowInactiveSeat: true });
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

export interface AdminSupportReplyResult {
  ok: boolean;
  /** `nao_encontrado` | `entrada_invalida` quando `ok` é false. */
  error?: "nao_encontrado" | "entrada_invalida";
  data?: {
    messageId: string;
    status: SupportStatus;
    /** O aviso in-app FOI gravado (na mesma transação da resposta). */
    avisoCriado: boolean;
    /** Havia aviso não lido antes desta resposta → e-mail agrupado. */
    avisoJaPendente: boolean;
  };
}

/**
 * PORTA DO PAINEL ADMIN: grava a resposta do suporte e avisa quem abriu.
 *
 * Assinatura estável, pensada para ser chamada de fora do `apps/web`:
 *
 *     recordAdminSupportReply(input: AdminReplySupportTicketInput)
 *       → Promise<AdminSupportReplyResult>
 *
 *     input = { tenantId, ticketId, adminUserId, body }
 *
 * `tenantId` é EXIGIDO porque o `apps/web` conecta como `zyma_app`, com RLS
 * FORÇADA: ele não consegue descobrir de que clínica é um `ticketId`. O admin
 * conecta com papel BYPASSRLS e já tem esse dado na fila. Passar o tenant errado
 * não é brecha — o RLS simplesmente não acha o chamado e a resposta é
 * `nao_encontrado`.
 *
 * O que acontece numa transação só (ou tudo, ou nada):
 *   mensagem ADMIN · `lastMessageAt` por COMPARAÇÃO · status → RESPONDIDO ·
 *   `Notification` do tipo `suporte_respondido` para o autor · AuditLog.
 *
 * O e-mail fica FORA da transação, e de propósito: provedor lento ou fora do ar
 * não pode segurar (nem desfazer) uma resposta já escrita. Ele é agendado com o
 * `after()` do Next — roda depois da resposta HTTP, sem bloquear o admin.
 */
export async function recordAdminSupportReply(
  input: unknown,
): Promise<AdminSupportReplyResult> {
  const parsed = AdminReplySupportTicketSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "entrada_invalida" };
  const { tenantId, ticketId, adminUserId, body } = parsed.data;

  const gravado = await withTenant(tenantId, async (tx) => {
    const ticket = await tx.supportTicket.findUnique({
      where: { id: ticketId },
      select: {
        id: true,
        status: true,
        category: true,
        openedByUserId: true,
        lastMessageAt: true,
      },
    });
    if (!ticket) return null;

    const mensagem = await tx.supportMessage.create({
      data: { ticketId, authorType: "ADMIN", authorId: adminUserId, body },
    });

    const status = nextStatusAfterAdminReply();
    await tx.supportTicket.update({
      where: { id: ticketId },
      data: {
        status,
        // COMPARAÇÃO, nunca sobrescrita cega: duas mensagens quase simultâneas
        // podem ser gravadas fora de ordem, e a thread não pode andar para trás.
        lastMessageAt: nextLastMessageAt(ticket.lastMessageAt, mensagem.createdAt),
      },
    });

    /*
     * AVISO IN-APP — a garantia. É gravado AQUI dentro, com a resposta: o e-mail
     * é que é best-effort.
     *
     * Uma linha por chamado (`dedupeKey`), recriada a cada resposta em vez de
     * atualizada: `Notification` não tem `updatedAt` e o sino ordena por
     * `createdAt`, então reaproveitar a linha antiga deixaria o aviso novo
     * enterrado no meio da lista. Apagar e recriar mantém um aviso por chamado,
     * sempre no topo, sem empilhar cinco avisos iguais.
     *
     * O estado ANTERIOR (havia aviso não lido?) é lido antes de mexer: é ele que
     * agrupa o e-mail lá fora.
     */
    const dedupeKey = `suporte_respondido|${ticketId}`;
    const anterior = await tx.notification.findUnique({
      where: {
        tenantId_userId_dedupeKey: {
          tenantId,
          userId: ticket.openedByUserId,
          dedupeKey,
        },
      },
      select: { id: true, readAt: true },
    });
    const avisoJaPendente = anterior !== null && anterior.readAt === null;
    if (anterior) await tx.notification.delete({ where: { id: anterior.id } });
    await tx.notification.create({
      data: {
        tenantId,
        userId: ticket.openedByUserId,
        type: "suporte_respondido",
        title: "O suporte respondeu seu chamado",
        // Sem trecho da resposta: o corpo pode ter dado de paciente, e o sino
        // aparece em tela compartilhada na recepção.
        body: "A resposta está no seu chamado. Abra para ler e continuar a conversa.",
        href: `/suporte/${ticketId}`,
        dedupeKey,
      },
    });

    await tx.auditLog.create({
      data: {
        tenantId,
        // Sem `userId`: quem agiu é um admin da Zyma, que não é membro da
        // clínica. A auditoria do lado do admin é a do próprio painel.
        action: "support.admin_replied",
        metadata: { ticketId, adminUserId, status },
      },
    });

    return {
      messageId: mensagem.id,
      status,
      avisoJaPendente,
      category: ticket.category,
      openedByUserId: ticket.openedByUserId,
    };
  });

  if (!gravado) return { ok: false, error: "nao_encontrado" };

  await agendarEnvioDoAviso({
    tenantId,
    ticketId,
    category: gravado.category,
    destinatarioUserId: gravado.openedByUserId,
    avisoNaoLidoPendente: gravado.avisoJaPendente,
  });

  return {
    ok: true,
    data: {
      messageId: gravado.messageId,
      status: gravado.status,
      avisoCriado: true,
      avisoJaPendente: gravado.avisoJaPendente,
    },
  };
}

/**
 * Agenda o e-mail para DEPOIS da resposta HTTP (`after()` do Next).
 *
 * Fora de um contexto de request — um script, um job — o `after()` lança; nesse
 * caso a entrega é AGUARDADA inline (o prazo do provedor já é limitado pelo
 * domínio). O que não existe em nenhum dos dois caminhos é promessa solta: em
 * serverless, `void fn()` sem `after()` morre quando a função congela, e o aviso
 * some sem rastro.
 */
async function agendarEnvioDoAviso(input: {
  tenantId: string;
  ticketId: string;
  category: string;
  destinatarioUserId: string;
  avisoNaoLidoPendente: boolean;
}): Promise<void> {
  const entregar = async () => {
    try {
      await entregarAvisoDeRespostaDoSuporte(input);
    } catch (erro) {
      // `entregarAvisoDeRespostaDoSuporte` não lança por contrato; se lançar,
      // o problema é a fiação — e mesmo assim não pode derrubar nada.
      log.suporte.error("entrega do aviso de suporte falhou fora do contrato", erro, {
        ticketId: input.ticketId,
      });
    }
  };
  try {
    after(entregar);
  } catch {
    await entregar();
  }
}
