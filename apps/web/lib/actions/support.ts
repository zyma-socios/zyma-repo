"use server";

import { revalidatePath } from "next/cache";
import { prisma, withTenant, type Prisma } from "@repo/db";
import { avancarLastMessageAt } from "@repo/db/support-reply";
import { resolvePage } from "@repo/ui/pagination";
import {
  CreateSupportTicketSchema,
  ListSupportTicketsSchema,
  ReplySupportTicketSchema,
  SUPPORT_CREATE_RATE_LIMIT,
  SUPPORT_FALHA_ABERTURA,
  SUPPORT_FALHA_RESPOSTA,
  SUPPORT_LIST_RATE_LIMIT,
  SUPPORT_PAGE_SIZE,
  SUPPORT_REPLY_RATE_LIMIT,
  aceitaRespostaDoUsuario,
  can,
  nextStatusAfterUserReply,
  supportVisibility,
  type ListSupportTicketsResult,
  type SupportErrorCode,
  type SupportSort,
  type SupportTicketRow,
} from "@repo/contracts";
import { requireAppContext } from "@/lib/app-context";
import { rateLimit } from "@/lib/rate-limit";
import { carregarChamadoVisivel } from "@/lib/support-service";
import { agendarAvisoDeAbertura } from "@/lib/support-inbox";

/**
 * Server actions do CANAL DE SUPORTE (SPEC-WEB-SITE sprint 4, D44/D45).
 *
 * Mesma anatomia das outras actions do app:
 *   1. `requireAppContext` resolve sessão/clínica/papel (RBAC no SERVIDOR);
 *   2. `can()` aplica a matriz de permissão;
 *   3. `rateLimit` põe o piso;
 *   4. Zod de `@repo/contracts` valida a borda (o mesmo schema do cliente);
 *   5. `withTenant` roda sob RLS, com AuditLog na mesma transação.
 *
 * Três coisas são específicas daqui e não se negociam:
 *
 * • **`skipBillingGate` + `allowInactiveSeat` em todas.** A SPEC é explícita:
 *   /suporte continua acessível com a assinatura inativa — é justamente quando a
 *   pessoa precisa falar com alguém. Um gate de cobrança na porta do suporte
 *   transforma um problema de pagamento em cliente sem canal. O mesmo vale para
 *   quem PERDEU O ASSENTO (BAIXA-3): "removeram meu acesso" é dos chamados mais
 *   comuns segundo a própria D45, e essa pessoa não conseguia abrir um. As duas
 *   opções são do suporte e de mais ninguém — ver `lib/app-context.ts`.
 *
 * • **404 idêntico nos três casos** (não existe · é de outra clínica · o papel
 *   não pode ver). 403 confirmaria que o recurso existe. O gate de visibilidade
 *   é um só: `carregarChamadoVisivel`.
 *
 * • **Corpo de mensagem nunca é logado.** Pode conter dado de paciente mesmo com
 *   o aviso na tela — o AuditLog leva ids, nunca texto.
 */

type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string; code: SupportErrorCode };

/**
 * Variante em que o sucesso SEMPRE carrega `data` — é o caso de uma leitura:
 * "deu certo e não veio nada" não existe, e quem consome não deveria precisar
 * de um `!` ou de um guard morto para provar isso ao compilador.
 */
type ActionResultCom<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code: SupportErrorCode };

/**
 * Chave de ordenação → `orderBy` do Prisma, SEMPRE com `id` como último
 * critério.
 *
 * Sem desempate, dois chamados com o mesmo `lastMessageAt` (duas mensagens no
 * mesmo segundo, que acontece) podem trocar de lugar entre a página 1 e a 2:
 * um aparece duas vezes e o outro nunca. Mesma lição de
 * `app/(app)/encontros/page.tsx`.
 */
const ORDENACAO: Record<SupportSort, Prisma.SupportTicketOrderByWithRelationInput[]> = {
  recentes: [{ lastMessageAt: "desc" }, { id: "desc" }],
  antigos: [{ lastMessageAt: "asc" }, { id: "asc" }],
  abertura: [{ createdAt: "desc" }, { id: "desc" }],
};

/* ── Abrir chamado ────────────────────────────────────────────────────────── */

/**
 * Abre um chamado com a primeira mensagem — os dois na MESMA transação.
 *
 * Ticket sem mensagem nenhuma seria um chamado vazio na fila do admin, sem
 * pergunta para responder: é a linha que existe só porque a segunda escrita
 * falhou. Por isso é uma transação, e não duas chamadas.
 *
 * Rate limit por USUÁRIO (5/hora, `SUPPORT_CREATE_RATE_LIMIT`), não por clínica:
 * uma clínica de cinco pessoas com um dia ruim tem cinco pessoas com direito a
 * chamado — o teto existe contra laço automatizado, não contra o cliente.
 */
export async function createSupportTicket(
  input: unknown,
): Promise<ActionResult<{ ticketId: string }>> {
  const ctx = await requireAppContext({
    skipBillingGate: true,
    allowInactiveSeat: true,
    allowSuspendedTenant: true,
  });
  if (!can(ctx.memberRole, "support", "create")) {
    return {
      ok: false,
      error: "Você não tem permissão para abrir chamados.",
      code: "SEM_PERMISSAO",
    };
  }
  if (!(await rateLimit(`suporte-abrir:${ctx.userId}`, SUPPORT_CREATE_RATE_LIMIT))) {
    return {
      ok: false,
      error:
        "Você abriu muitos chamados na última hora. Responda no chamado que já está aberto ou tente de novo mais tarde.",
      code: "LIMITE",
    };
  }

  const parsed = CreateSupportTicketSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Dados do chamado inválidos.",
      code: "INVALIDO",
    };
  }
  const { category, subject, body } = parsed.data;

  try {
    const ticketId = await withTenant(ctx.tenantId, async (tx) => {
      const ticket = await tx.supportTicket.create({
        data: {
          tenantId: ctx.tenantId,
          openedByUserId: ctx.userId,
          category,
          subject,
        },
      });
      const mensagem = await tx.supportMessage.create({
        data: {
          ticketId: ticket.id,
          authorType: "USUARIO",
          authorId: ctx.userId,
          body,
        },
      });
      /*
       * COMPARAÇÃO também na abertura: o default do ticket e o `createdAt` da
       * mensagem vêm de relógios que podem discordar por milissegundos.
       *
       * Aqui NÃO há concorrência — a linha acabou de nascer nesta transação e
       * ninguém mais conhece o id antes do commit. Ainda assim é a MESMA
       * chamada dos outros pontos, de propósito: ter uma forma só para o campo
       * é o que impede a próxima pessoa de copiar a versão em memória do
       * vizinho. Ver `avancarLastMessageAt` (B65).
       */
      await avancarLastMessageAt(tx, ticket.id, mensagem.createdAt);
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "support.ticket_created",
          // Sem assunto e sem corpo: os dois são texto livre do usuário.
          metadata: { ticketId: ticket.id, category },
        },
      });
      return ticket.id;
    });

    /*
     * O aviso para a Zyma vai DEPOIS da transação e DEPOIS da resposta HTTP.
     *
     * Depois da transação porque o chamado gravado é o que importa: e-mail é
     * acessório e não pode participar do rollback. E o agendamento não lança
     * por contrato (`agendarAvisoDeAbertura`), então ele fica fora do risco de
     * cair no `catch` abaixo e transformar "chamado aberto, aviso não saiu" em
     * "não conseguimos abrir o chamado" — que seria mentira, e a pessoa
     * reenviaria, duplicando.
     */
    await agendarAvisoDeAbertura({ tenantId: ctx.tenantId, ticketId, category });

    revalidatePath("/suporte");
    return { ok: true, data: { ticketId } };
  } catch {
    return { ok: false, error: SUPPORT_FALHA_ABERTURA, code: "FALHA" };
  }
}

/* ── Listar chamados ──────────────────────────────────────────────────────── */

/**
 * Lista os chamados VISÍVEIS para o papel (D45), com busca, filtros do domínio,
 * ordenação e paginação — tudo no servidor.
 *
 * ── Por que TUDO passa por aqui ────────────────────────────────────────────
 * Esta action é o endpoint da listagem na `api_spec`, e a página `/suporte` a
 * chama de dentro do RSC (server action chamada no servidor é uma chamada de
 * função, sem round-trip). A alternativa — a página montar o próprio `where` —
 * já esteve no código e é justamente o que não pode existir: seriam dois lugares
 * construindo o filtro de visibilidade da D45, e o segundo é o que diverge no
 * dia em que a matriz mudar.
 *
 * ── O filtro de visibilidade vai no `where` da QUERY ───────────────────────
 * Nunca em `.filter()` no componente. A diferença não é de estilo: com filtro no
 * cliente, os chamados dos outros ATRAVESSAM a rede e ficam legíveis no payload
 * do RSC antes de sumir da tela. O `escopo` volta junto para a UI ROTULAR o que
 * está mostrando sem recalcular a regra.
 *
 * ── A busca cobre o ASSUNTO, não o corpo ───────────────────────────────────
 * Decisão registrada no `ListSupportTicketsSchema`: o corpo pode conter dado de
 * paciente digitado apesar do aviso, e o produto não varre esse conteúdo. O
 * termo nunca entra em log — só no `where`.
 */
export async function listSupportTickets(
  input: unknown,
): Promise<ActionResultCom<ListSupportTicketsResult>> {
  const ctx = await requireAppContext({
    skipBillingGate: true,
    allowInactiveSeat: true,
    allowSuspendedTenant: true,
  });
  if (!can(ctx.memberRole, "support", "read_own")) {
    return {
      ok: false,
      error: "Você não tem permissão para ver chamados.",
      code: "SEM_PERMISSAO",
    };
  }
  if (!(await rateLimit(`suporte-listar:${ctx.userId}`, SUPPORT_LIST_RATE_LIMIT))) {
    return { ok: false, error: "Muitas consultas seguidas. Aguarde um instante.", code: "LIMITE" };
  }

  const parsed = ListSupportTicketsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Filtro inválido.", code: "INVALIDO" };
  }
  const { q, status, category, ord, page } = parsed.data;

  const { escopo, filtroDoWhere } = supportVisibility(ctx.memberRole, ctx.userId);
  /*
   * O `where` COMPLETO: o RLS isola a clínica, `filtroDoWhere` isola o papel
   * dentro dela (D45), e o resto é o que o usuário escolheu.
   *
   * `mode: "insensitive"` porque ninguém lembra a caixa com que digitou o
   * assunto três semanas atrás — busca sensível a maiúscula é busca que não acha.
   */
  const where: Prisma.SupportTicketWhereInput = {
    tenantId: ctx.tenantId,
    ...filtroDoWhere,
    ...(status ? { status } : {}),
    ...(category ? { category } : {}),
    ...(q ? { subject: { contains: q, mode: "insensitive" } } : {}),
  };

  try {
    const { rows, total, page: pagina, totalPages } = await withTenant(
      ctx.tenantId,
      async (tx) => {
        /*
         * A contagem vem ANTES e é query própria sobre o filtro inteiro:
         * `rows.length` contaria a página, e a paginação passaria a mentir a
         * partir do vigésimo primeiro chamado. É ela que permite limitar a
         * página pedida ao que existe (`resolvePage`), em vez de devolver uma
         * lista vazia para quem pediu `?p=9` num filtro com duas páginas.
         */
        const total = await tx.supportTicket.count({ where });
        const { page: pagina, skip, take, totalPages } = resolvePage(
          String(page),
          total,
          SUPPORT_PAGE_SIZE,
        );
        const linhas = await tx.supportTicket.findMany({
          where,
          orderBy: ORDENACAO[ord],
          skip,
          take,
          include: { _count: { select: { messages: true } } },
        });
        return { rows: linhas, total, page: pagina, totalPages };
      },
    );

    /*
     * Nome de quem abriu — só no escopo `clinica`, e só para os ids desta
     * página. `user` é tabela da camada de auth (fora do RLS de domínio), então
     * a consulta é explícita por id: nunca "todos os usuários".
     */
    let nomePorUserId = new Map<string, string>();
    if (escopo === "clinica" && rows.length > 0) {
      const ids = [...new Set(rows.map((t) => t.openedByUserId))];
      const usuarios = await prisma.user.findMany({
        where: { id: { in: ids } },
        select: { id: true, name: true },
      });
      nomePorUserId = new Map(usuarios.map((u) => [u.id, u.name]));
    }

    const linhas: SupportTicketRow[] = rows.map((t) => ({
      id: t.id,
      category: t.category,
      subject: t.subject,
      status: t.status,
      abertoPorVoce: t.openedByUserId === ctx.userId,
      abertoPor: escopo === "clinica" ? (nomePorUserId.get(t.openedByUserId) ?? null) : null,
      mensagens: t._count.messages,
      createdAtISO: t.createdAt.toISOString(),
      lastMessageAtISO: t.lastMessageAt.toISOString(),
    }));

    return {
      ok: true,
      data: {
        rows: linhas,
        total,
        page: pagina,
        pageSize: SUPPORT_PAGE_SIZE,
        totalPages,
        escopo,
        podeAbrir: can(ctx.memberRole, "support", "create"),
      },
    };
  } catch {
    return {
      ok: false,
      error: "Não foi possível carregar seus chamados. Tente de novo.",
      code: "FALHA",
    };
  }
}

/* ── Responder ────────────────────────────────────────────────────────────── */

/**
 * Responde num chamado — mesma regra de visibilidade da leitura: quem não vê,
 * não responde, e recebe o MESMO 404.
 *
 * Chamado FECHADO devolve 422 (`code: "FECHADO"`) para a UI oferecer "reabrir e
 * enviar"; com `reabrir: true` a mesma chamada reabre e devolve o chamado para a
 * fila do admin. Reabrir sem a pessoa pedir seria pior do que o 422: ela acha
 * que deu a última palavra e o chamado ressuscita.
 */
export async function replySupportTicket(
  input: unknown,
): Promise<ActionResult<{ status: string; reaberto: boolean }>> {
  const ctx = await requireAppContext({
    skipBillingGate: true,
    allowInactiveSeat: true,
    allowSuspendedTenant: true,
  });
  if (!can(ctx.memberRole, "support", "create")) {
    return {
      ok: false,
      error: "Você não tem permissão para responder chamados.",
      code: "SEM_PERMISSAO",
    };
  }
  if (!(await rateLimit(`suporte-responder:${ctx.userId}`, SUPPORT_REPLY_RATE_LIMIT))) {
    return {
      ok: false,
      error: "Muitas mensagens em sequência. Aguarde um instante e tente de novo.",
      code: "LIMITE",
    };
  }

  const parsed = ReplySupportTicketSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Mensagem inválida.",
      code: "INVALIDO",
    };
  }
  const { ticketId, body, reabrir } = parsed.data;

  try {
    const resultado = await withTenant(ctx.tenantId, async (tx) => {
      const ticket = await carregarChamadoVisivel(tx, {
        ticketId,
        memberRole: ctx.memberRole,
        userId: ctx.userId,
      });
      if (!ticket) return { tipo: "nao_encontrado" as const };
      if (!aceitaRespostaDoUsuario(ticket.status) && !reabrir) {
        return { tipo: "fechado" as const };
      }

      const mensagem = await tx.supportMessage.create({
        data: { ticketId, authorType: "USUARIO", authorId: ctx.userId, body },
      });
      const status = nextStatusAfterUserReply(ticket.status);
      const reaberto = ticket.status === "FECHADO";
      await tx.supportTicket.update({
        where: { id: ticketId },
        data: { status },
      });
      /*
       * O CARIMBO É ESCRITA À PARTE, E A COMPARAÇÃO É DO BANCO (B65).
       *
       * Este é o ponto sobreposto de verdade: a clínica responde enquanto o
       * admin responde, as duas transações leem o MESMO `ticket.lastMessageAt`
       * antes de qualquer uma escrever, e a última a commitar gravaria o máximo
       * que calculou com a leitura já obsoleta. A thread anda PARA TRÁS, e a
       * fila do painel ordena por este campo.
       *
       * `avancarLastMessageAt` põe a comparação no `where` do `updateMany`:
       * quem compara passa a ser o Postgres, no instante da escrita. O docblock
       * dela explica a mecânica sob READ COMMITTED — leia lá antes de mexer.
       * Vale para a resposta e para a REABERTURA: as duas passam por aqui.
       */
      await avancarLastMessageAt(tx, ticketId, mensagem.createdAt);
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: reaberto ? "support.ticket_reopened" : "support.ticket_replied",
          metadata: { ticketId, status },
        },
      });
      return { tipo: "ok" as const, status, reaberto };
    });

    if (resultado.tipo === "nao_encontrado") {
      return { ok: false, error: "Chamado não encontrado.", code: "NAO_ENCONTRADO" };
    }
    if (resultado.tipo === "fechado") {
      return {
        ok: false,
        error: "Este chamado está fechado. Reabra para enviar a sua resposta.",
        code: "FECHADO",
      };
    }

    revalidatePath("/suporte");
    revalidatePath(`/suporte/${ticketId}`);
    return { ok: true, data: { status: resultado.status, reaberto: resultado.reaberto } };
  } catch {
    return { ok: false, error: SUPPORT_FALHA_RESPOSTA, code: "FALHA" };
  }
}
