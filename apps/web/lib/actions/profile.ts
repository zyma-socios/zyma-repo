"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { APIError } from "better-auth/api";
import { prisma, withTenant, type Prisma } from "@repo/db";
import {
  ChangeMyPasswordSchema,
  RequestEmailChangeSchema,
  UpdateMyCrmSchema,
  UpdateMyNameSchema,
  can,
} from "@repo/contracts";
import { auth } from "@/lib/auth";
import { requireAppContext, type AppContext } from "@/lib/app-context";
import { rateLimit } from "@/lib/rate-limit";

/**
 * Perfil da própria conta (Épico 20, Bloco 2). Até aqui não havia como
 * trocar nome, e-mail nem senha em lugar nenhum do app: a única edição de
 * dado próprio era o CRM, escondido no diálogo de conexão do certificado.
 *
 * ⚠️ REGRA DURA (Épico 14, aplicada aqui): NENHUMA action deste arquivo
 * aceita `userId` do cliente. O alvo é SEMPRE `ctx.userId`, que sai da
 * sessão no servidor. Se você for adicionar uma action aqui, ela também não
 * aceita — é o que impede "editar perfil" de virar "editar qualquer conta".
 *
 * Senha e e-mail passam pelo Better Auth (`auth.api.*`), que já faz hash,
 * confere a senha atual e emite o token de verificação. Nada de criptografia
 * à mão.
 */

type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

const PERFIL = "/ajustes/perfil";

/** Trilha de auditoria das mudanças sensíveis de conta. Best-effort. */
async function audit(
  ctx: AppContext,
  action: string,
  metadata: Prisma.InputJsonValue,
): Promise<void> {
  try {
    await withTenant(ctx.tenantId, (tx) =>
      tx.auditLog.create({
        data: { tenantId: ctx.tenantId, userId: ctx.userId, action, metadata },
      }),
    );
  } catch (error) {
    // Auditoria nunca derruba a operação que o usuário pediu.
    console.error(`[profile] falha ao gravar auditoria de ${action}:`, error);
  }
}

/** Mensagens pt-BR para os erros do Better Auth que o usuário pode causar. */
function authErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof APIError) {
    const raw = (error.body?.message ?? "").toLowerCase();
    if (raw.includes("invalid password")) return "A senha atual está incorreta.";
    if (raw.includes("password too short"))
      return "A nova senha precisa de pelo menos 8 caracteres.";
    if (raw.includes("password too long")) return "A nova senha é longa demais.";
    if (raw.includes("credential account not found"))
      return "Esta conta entra pelo Google e não tem senha para trocar.";
    if (raw.includes("email is the same"))
      return "Este já é o seu e-mail atual.";
  }
  console.error("[profile] erro do Better Auth:", error);
  return fallback;
}

/* ── Nome ─────────────────────────────────────────────────────────────── */

export async function updateMyName(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext({ skipBillingGate: true });
  const parsed = UpdateMyNameSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  if (parsed.data.name === ctx.userName) return { ok: true };

  await prisma.user.update({
    where: { id: ctx.userId },
    data: { name: parsed.data.name },
  });
  // O nome aparece no avatar, na sidebar e na lista de equipe: revalida o
  // layout inteiro, não só esta página.
  revalidatePath("/", "layout");
  return { ok: true };
}

/* ── CRM ──────────────────────────────────────────────────────────────── */

/**
 * CRM vive aqui agora (era `updateMyCrm` em actions/signature.ts, alcançável
 * só pelo diálogo de conexão do certificado). O gate é o mesmo: só quem
 * assina documento tem CRM, então exige a permissão de assinatura.
 */
export async function updateMyCrm(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext({ skipBillingGate: true });
  if (!can(ctx.memberRole, "signature", "create")) {
    return {
      ok: false,
      error: "Somente profissionais de saúde têm registro no conselho.",
    };
  }
  const parsed = UpdateMyCrmSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  await prisma.user.update({
    where: { id: ctx.userId },
    data: { crm: parsed.data.crm },
  });
  revalidatePath("/", "layout");
  return { ok: true };
}

/* ── Senha ────────────────────────────────────────────────────────────── */

export async function changeMyPassword(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext({ skipBillingGate: true });
  const parsed = ChangeMyPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  // Freio de força bruta na senha ATUAL: sem isso, uma sessão roubada (ou um
  // computador deixado aberto) permite adivinhar a senha sem limite.
  // "write"/fail-closed: se o Upstash cair, um Upstash fora do ar não pode
  // virar licença para força bruta na senha.
  if (
    !(await rateLimit(`senha:${ctx.userId}`, { max: 5, windowMs: 15 * 60_000, kind: "write" }))
  ) {
    return {
      ok: false,
      error: "Muitas tentativas. Aguarde alguns minutos antes de tentar de novo.",
    };
  }

  try {
    await auth.api.changePassword({
      headers: await headers(),
      body: {
        currentPassword: parsed.data.currentPassword,
        newPassword: parsed.data.newPassword,
        // Trocar senha derruba as outras sessões: é a razão nº 1 de trocar
        // senha ("acho que alguém entrou na minha conta"). A sessão atual
        // é renovada pelo próprio Better Auth.
        revokeOtherSessions: true,
      },
    });
  } catch (error) {
    return {
      ok: false,
      error: authErrorMessage(error, "Não foi possível trocar a senha."),
    };
  }

  await audit(ctx, "account.password_changed", { revokedOtherSessions: true });
  return { ok: true };
}

/* ── E-mail ───────────────────────────────────────────────────────────── */

/**
 * PEDIDO de troca de e-mail. Nada muda aqui: o Better Auth manda um link de
 * confirmação para o e-mail ATUAL e a troca só acontece no clique.
 *
 * A resposta é sempre a mesma, inclusive quando o e-mail novo já pertence a
 * outra conta — o próprio Better Auth responde 200 nesse caso para não virar
 * um oráculo de "este e-mail existe na Zyma".
 */
export async function requestEmailChange(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext({ skipBillingGate: true });
  const parsed = RequestEmailChangeSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  if (parsed.data.newEmail === ctx.userEmail.toLowerCase()) {
    return { ok: false, error: "Este já é o seu e-mail atual." };
  }

  /*
   * Trava explícita: só troca quem já tem o e-mail ATUAL verificado.
   *
   * Sem ela a garantia deste fluxo ficaria dependendo de um detalhe interno
   * do Better Auth: o caminho `sendChangeEmailConfirmation` (link para o
   * e-mail atual) só é escolhido quando `emailVerified === true`. Com a conta
   * não verificada, a biblioteca cai no fluxo que manda o link para o e-mail
   * NOVO — e aí quem pegou uma sessão aberta troca o login para um endereço
   * dele e toma a conta.
   *
   * Hoje não achamos caminho para uma sessão viva com `emailVerified` falso
   * (o signup não autentica antes de verificar), mas garantia de segurança
   * inferida do código de uma dependência não é garantia. Aqui é local.
   */
  const me = await prisma.user.findUnique({
    where: { id: ctx.userId },
    select: { emailVerified: true },
  });
  if (!me?.emailVerified) {
    return {
      ok: false,
      error:
        "Confirme o seu e-mail atual antes de trocá-lo. Reenviamos o link de verificação quando você entra na conta.",
    };
  }

  // "write"/fail-closed: pedido de troca de e-mail é ato de conta — mesma
  // lógica da senha acima.
  if (
    !(await rateLimit(`email:${ctx.userId}`, { max: 3, windowMs: 60 * 60_000, kind: "write" }))
  ) {
    return {
      ok: false,
      error: "Você já pediu a troca algumas vezes. Tente de novo mais tarde.",
    };
  }

  try {
    await auth.api.changeEmail({
      headers: await headers(),
      body: { newEmail: parsed.data.newEmail, callbackURL: PERFIL },
    });
  } catch (error) {
    return {
      ok: false,
      error: authErrorMessage(error, "Não foi possível pedir a troca do e-mail."),
    };
  }

  // O e-mail novo entra no audit porque é o dado que muda; a confirmação em
  // si acontece fora daqui (no clique do link), então isto registra o PEDIDO.
  await audit(ctx, "account.email_change_requested", {
    from: ctx.userEmail,
    to: parsed.data.newEmail,
  });
  revalidatePath(PERFIL);
  return { ok: true };
}
