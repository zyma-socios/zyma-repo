import "server-only";
import { Resend } from "resend";
import { capturarFalha, log } from "@/lib/observability";

/**
 * Envio de e-mail transacional DO PAINEL — hoje, um caso só: o aviso de "o
 * suporte respondeu", disparado quando um admin responde um chamado (sprint 3).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE O PAINEL TEM UM ENVIADOR PRÓPRIO
 *
 * A transação da resposta mora em `@repo/db/support-reply`, compartilhada com o
 * `apps/web`, e ela recebe o envio como PORTA em vez de embutir o provedor: um
 * pacote de dados que arrasta o SDK do Resend acopla o acesso ao banco a um
 * fornecedor de e-mail, e o `apps/site` — que importa `@repo/db` só para o
 * formulário — pagaria por isso no bundle.
 *
 * Cada app preenche a porta com o que tem. O web usa o `lib/email.ts` dele, que
 * também serve os fluxos de auth; este aqui é o equivalente mínimo do painel,
 * no mesmo espírito do `lib/stripe-admin.ts` (cliente próprio, fino, sem
 * duplicar regra de negócio nenhuma). O TEMPLATE não é duplicado: vem de
 * `@repo/core/email`, um só para os dois apps.
 *
 * Sem `RESEND_API_KEY`: stub que loga. É o comportamento do web, e o motivo é o
 * mesmo — em dev o conteúdo tem que ser conferível pelo terminal.
 */

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

// Cliente único, criado sob demanda (a key só existe em runtime, não no build).
let resend: Resend | null = null;
function getResend(): Resend | null {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;
  resend ??= new Resend(apiKey);
  return resend;
}

export async function sendEmail(message: EmailMessage): Promise<void> {
  const client = getResend();
  const isDev = process.env.NODE_ENV !== "production";

  if (isDev || !client) {
    console.info(
      `[admin:email:${client ? "dev" : "stub"}] → ${message.to} | ${message.subject}`,
    );
  }
  if (!client) {
    /*
     * Sem key em PRODUÇÃO o aviso de resposta não sai, e silenciar isso era
     * metade do B1: a tela do painel diria "resposta enviada" e a clínica não
     * receberia nada, sem rastro. Vira alerta acionável + falha visível.
     *
     * ⚠️ O `throw` NÃO derruba a resposta do admin: quem chama é a porta de
     * e-mail do `@repo/db/support-reply`, que roda FORA da transação e trata
     * falha de provedor como best-effort. A mensagem e a `Notification` do sino
     * já estão gravadas quando isto acontece.
     */
    if (!isDev) {
      await capturarFalha(
        "RESEND_API_KEY ausente no painel — aviso de resposta não enviado",
        new Error("email.no_api_key"),
        { subject: message.subject },
      );
      throw new Error("Serviço de e-mail não configurado.");
    }
    return;
  }

  const { data, error } = await client.emails.send({
    from: process.env.EMAIL_FROM ?? "Zyma <onboarding@resend.dev>",
    to: [message.to],
    subject: message.subject,
    text: message.text,
    ...(message.html ? { html: message.html } : {}),
  });

  if (error) {
    // O texto do erro é o que o retry do domínio inspeciona para decidir se a
    // falha é transitória (429, timeout, rede) — ver `ehFalhaTransitoria` em
    // `@repo/core`. Embrulhar sem o nome e a mensagem do Resend faria todo erro
    // virar definitivo e o backoff nunca rodar.
    const detalhe = `[admin:email:resend] falha ${error.name} → ${message.to}: ${error.message}`;
    if (isDev) {
      console.error(detalhe);
      return;
    }
    throw new Error(detalhe);
  }

  log.suporte.info("aviso de resposta enviado", { emailId: data?.id ?? null });
}
