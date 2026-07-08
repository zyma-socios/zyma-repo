import { Resend } from "resend";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/**
 * Envio de e-mail transacional (verificação, reset de senha, convite) via
 * Resend. Sem RESEND_API_KEY: stub que loga no servidor.
 *
 * Sem domínio verificado no Resend, o remetente precisa ser
 * `onboarding@resend.dev` e o destinatário só pode ser o e-mail da própria
 * conta Resend — suficiente para dev. Com domínio, defina EMAIL_FROM.
 *
 * Em dev o conteúdo é SEMPRE logado (mesmo com envio real): os fluxos de
 * verificação/reset ficam testáveis pelo terminal ainda que a entrega falhe.
 */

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
      `[email:${client ? "dev" : "stub"}] → ${message.to} | ${message.subject}\n${message.text}`,
    );
  }
  if (!client) return;

  const { data, error } = await client.emails.send({
    from: process.env.EMAIL_FROM ?? "Zyma <onboarding@resend.dev>",
    to: [message.to],
    subject: message.subject,
    text: message.text,
    ...(message.html ? { html: message.html } : {}),
  });

  if (error) {
    // Em dev a falha não derruba o fluxo (o link já foi logado acima);
    // em produção propaga — signup sem e-mail de verificação é um erro real.
    const detail = `[email:resend] falha ${error.name} → ${message.to}: ${error.message}`;
    if (isDev) {
      console.error(detail);
      return;
    }
    throw new Error(detail);
  }

  console.info(`[email:resend] enviado → ${message.to} (id ${data?.id})`);
}
