"use server";

import { revalidatePath } from "next/cache";
import {
  AssignSupportTicketSchema,
  ChangeSupportStatusSchema,
  ListAdminSupportTicketsSchema,
  ReplyToTicketSchema,
  type AdminSupportTicketDetail,
  type ListAdminSupportTicketsResult,
  type SupportStatus,
} from "@repo/contracts";
import { requireAdminContext } from "@/lib/admin-context";
import {
  ADMIN_RATE_LIMIT_MSG,
  ADMIN_SUPPORT_LIST_LIMIT,
  ADMIN_SUPPORT_MUTATE_LIMIT,
  ADMIN_SUPPORT_REPLY_LIMIT,
  rateLimit,
} from "@/lib/rate-limit";
import {
  AdminUserNotFoundError,
  SupportTicketNotFoundError,
  readAdminUsers,
  readSupportTicketDetail,
  readSupportTickets,
  writeSupportAssignment,
  writeSupportReply,
  writeSupportStatus,
} from "@/lib/business-data-access";
import type { AdminActionResult } from "./clients";

/**
 * Server Actions do CONTROLE DE SUPORTE (Sprint 3, features 3.1/3.2/3.3).
 *
 * Camada fina, no mesmo molde de `clients.ts` e `announcements.ts`:
 * `requireAdminContext()` resolve a identidade (redireciona para /login sem
 * sessão/2FA — 401-equivalente), o Zod valida a FORMA na borda (400) e toda
 * leitura/escrita vai por `business-data-access.ts` (D5). Este arquivo NUNCA
 * importa `@repo/db` nem toca `prisma.` — o guard `check-admin-access.mjs` falha
 * o lint se tocar.
 *
 * ⚠️ `requireAdminContext()` fica FORA de todo `try/catch`: ele sinaliza a
 * ausência de sessão com `redirect()`, uma exceção de controle do Next —
 * engoli-la num catch transformaria "sem sessão" em "erro interno".
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE NÃO ATRAVESSA ESTA CAMADA
 *
 * O corpo das mensagens não vai para `console.error` nem para o Sentry em
 * nenhum caminho de erro daqui. Ele pode conter dado de paciente digitado
 * apesar do aviso da tela do usuário, e o log de erro é exatamente o lugar em
 * que ninguém procura por PHI — e por isso o pior lugar para ele estar.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O TETO DE CHAMADAS VEM ANTES DE TUDO — inclusive do Zod
 *
 * A `api_spec` do sprint lista `429` para a listagem e para a resposta. O
 * limitador roda DEPOIS de `requireAdminContext()` (a chave é o admin, não o IP
 * — ver `lib/rate-limit.ts`) e ANTES do `safeParse`: um laço com payload
 * inválido custaria uma validação por volta, e o ponto do teto é o custo, não a
 * forma. Na resposta ele vem antes também de qualquer toque no banco, porque
 * cada resposta manda um e-mail para FORA do produto.
 */

/** Chave por admin — nunca por IP: três sócios na mesma rede se atropelariam. */
const chave = (acao: string, adminUserId: string) => `suporte:${acao}:${adminUserId}`;

/** O 429 do contrato, numa forma só. */
function limiteEstourado<T>(): AdminActionResult<T> {
  return { ok: false, code: "rate_limit", error: ADMIN_RATE_LIMIT_MSG };
}

/* ── Leitura ──────────────────────────────────────────────────────────── */

export async function listSupportTickets(
  input: unknown,
): Promise<AdminActionResult<ListAdminSupportTicketsResult>> {
  const ctx = await requireAdminContext();
  if (!(await rateLimit(chave("listar", ctx.adminUserId), ADMIN_SUPPORT_LIST_LIMIT))) {
    return limiteEstourado();
  }

  const parsed = ListAdminSupportTicketsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      error: parsed.error.issues[0]?.message ?? "Parâmetros de busca inválidos.",
    };
  }

  try {
    const data = await readSupportTickets({ adminUserId: ctx.adminUserId, ...parsed.data });
    return { ok: true, data };
  } catch (error) {
    console.error("[admin] listSupportTickets falhou", error);
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível carregar a fila de chamados agora. Tente de novo.",
    };
  }
}

/**
 * O chamado com a thread inteira. `not_found` quando não existe — a página
 * converte em 404 amigável, nunca tela quebrada.
 */
export async function getSupportTicket(
  ticketId: string,
): Promise<AdminActionResult<AdminSupportTicketDetail>> {
  const ctx = await requireAdminContext();
  if (!(await rateLimit(chave("abrir", ctx.adminUserId), ADMIN_SUPPORT_LIST_LIMIT))) {
    return limiteEstourado();
  }

  if (typeof ticketId !== "string" || ticketId.length === 0) {
    return { ok: false, code: "validation", error: "Identificador de chamado inválido." };
  }

  try {
    const data = await readSupportTicketDetail(ctx.adminUserId, ticketId);
    if (!data) {
      return { ok: false, code: "not_found", error: "Este chamado não existe." };
    }
    return { ok: true, data };
  } catch (error) {
    console.error("[admin] getSupportTicket falhou", error);
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível carregar o chamado agora. Tente de novo.",
    };
  }
}

/** Contas do painel, para o seletor de atribuição. Sem RBAC: todas aparecem (DIV1). */
export async function listAdminUsers(): Promise<
  AdminActionResult<{ id: string; nome: string }[]>
> {
  const ctx = await requireAdminContext();
  if (!(await rateLimit(chave("admins", ctx.adminUserId), ADMIN_SUPPORT_LIST_LIMIT))) {
    return limiteEstourado();
  }
  try {
    return { ok: true, data: await readAdminUsers() };
  } catch (error) {
    console.error("[admin] listAdminUsers falhou", error);
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível carregar a lista de responsáveis.",
    };
  }
}

/* ── Escrita ──────────────────────────────────────────────────────────── */

export interface RepliedToTicket {
  status: SupportStatus;
  /** O aviso in-app foi gravado com a resposta. O e-mail é best-effort. */
  avisoCriado: boolean;
}

/**
 * Responde o chamado.
 *
 * ⚠️ FALHA DE E-MAIL NÃO CHEGA AQUI, e isso é o desenho, não sorte: a entrega é
 * agendada com o `after()` do Next DEPOIS da transação, e o módulo de entrega
 * não lança por contrato (`@repo/core/support/reply-delivery`). Quando esta
 * action devolve `{ ok: true }`, a mensagem e a `Notification` do sino JÁ estão
 * gravadas — o provedor pode cair em seguida sem que a resposta se perca.
 */
export async function replyToTicket(input: unknown): Promise<AdminActionResult<RepliedToTicket>> {
  const ctx = await requireAdminContext();
  // Antes do Zod E antes do banco: cada resposta que passa daqui vira um e-mail.
  if (!(await rateLimit(chave("responder", ctx.adminUserId), ADMIN_SUPPORT_REPLY_LIMIT))) {
    return limiteEstourado();
  }

  const parsed = ReplyToTicketSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      error: parsed.error.issues[0]?.message ?? "Resposta inválida.",
    };
  }

  try {
    const escrito = await writeSupportReply({
      adminUserId: ctx.adminUserId,
      ticketId: parsed.data.ticketId,
      body: parsed.data.body,
      novoStatus: parsed.data.novoStatus,
    });
    revalidatePath("/suporte");
    revalidatePath(`/suporte/${parsed.data.ticketId}`);
    return {
      ok: true,
      data: { status: escrito.status, avisoCriado: escrito.avisoCriado },
    };
  } catch (error) {
    if (error instanceof SupportTicketNotFoundError) {
      return { ok: false, code: "not_found", error: "Este chamado não existe mais." };
    }
    // Sem o corpo no log — ver o cabeçalho.
    console.error("[admin] replyToTicket falhou", {
      ticketId: parsed.data.ticketId,
      error,
    });
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível enviar a resposta agora. Tente de novo.",
    };
  }
}

/** Muda o estado sem responder. Pedir o estado que já vale é no-op, não erro. */
export async function changeSupportStatus(
  input: unknown,
): Promise<AdminActionResult<{ status: SupportStatus }>> {
  const ctx = await requireAdminContext();
  if (!(await rateLimit(chave("estado", ctx.adminUserId), ADMIN_SUPPORT_MUTATE_LIMIT))) {
    return limiteEstourado();
  }

  const parsed = ChangeSupportStatusSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: "validation", error: "Estado inválido para o chamado." };
  }

  try {
    const { status } = await writeSupportStatus({
      adminUserId: ctx.adminUserId,
      ticketId: parsed.data.ticketId,
      status: parsed.data.status,
    });
    revalidatePath("/suporte");
    revalidatePath(`/suporte/${parsed.data.ticketId}`);
    return { ok: true, data: { status } };
  } catch (error) {
    if (error instanceof SupportTicketNotFoundError) {
      return { ok: false, code: "not_found", error: "Este chamado não existe mais." };
    }
    console.error("[admin] changeSupportStatus falhou", error);
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível mudar o estado do chamado agora.",
    };
  }
}

/**
 * Atribui (ou solta) o chamado. A UI mostra quem pegou; não há lock (DIV4) e a
 * tela não promete exclusividade.
 */
export async function assignSupportTicket(
  input: unknown,
): Promise<AdminActionResult<{ assignedAdminId: string | null; assignedAdminNome: string | null }>> {
  const ctx = await requireAdminContext();
  if (!(await rateLimit(chave("atribuir", ctx.adminUserId), ADMIN_SUPPORT_MUTATE_LIMIT))) {
    return limiteEstourado();
  }

  const parsed = AssignSupportTicketSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: "validation", error: "Responsável inválido." };
  }

  try {
    const data = await writeSupportAssignment({
      adminUserId: ctx.adminUserId,
      ticketId: parsed.data.ticketId,
      assignedAdminId: parsed.data.adminUserId,
    });
    revalidatePath("/suporte");
    revalidatePath(`/suporte/${parsed.data.ticketId}`);
    return { ok: true, data };
  } catch (error) {
    if (error instanceof SupportTicketNotFoundError) {
      return { ok: false, code: "not_found", error: "Este chamado não existe mais." };
    }
    if (error instanceof AdminUserNotFoundError) {
      // 400 e não 404: o chamado existe, quem não existe é o destino escolhido.
      return {
        ok: false,
        code: "validation",
        error: "Esta conta de admin não existe mais.",
      };
    }
    console.error("[admin] assignSupportTicket falhou", error);
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível mudar o responsável agora.",
    };
  }
}
