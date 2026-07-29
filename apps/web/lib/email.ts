import { Resend } from "resend";
import { captureIssue, log } from "@/lib/observability";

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
  if (!client) {
    // Sem key em PRODUÇÃO nenhum e-mail transacional sai (verificação, reset,
    // convite). Silenciar isso era metade do B1: a tela dizia "verifique seu
    // e-mail" e nada chegava, sem rastro. Vira alerta acionável + falha visível.
    if (!isDev) {
      await captureIssue(
        log.auth,
        "RESEND_API_KEY ausente em produção — e-mail não enviado",
        new Error("email.no_api_key"),
        { to: message.to, subject: message.subject },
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
    // Em dev a falha não derruba o fluxo (o link já foi logado acima);
    // em produção propaga — signup sem e-mail de verificação é um erro real.
    const detail = `[email:resend] falha ${error.name} → ${message.to}: ${error.message}`;
    if (isDev) {
      console.error(detail);
      return;
    }
    // B1: o throw abaixo morre no background task do Better Auth (verificação),
    // então o rastro NÃO pode depender dele. captureIssue garante o sinal
    // (Sentry + log, PII escrubada) antes de propagar para os fluxos que AWAITam
    // (reset de senha). É como um 403 de "test mode" do Resend deixaria de sumir.
    await captureIssue(log.auth, "Resend recusou o e-mail", error, {
      to: message.to,
      subject: message.subject,
      code: error.name,
    });
    throw new Error(detail);
  }

  console.info(`[email:resend] enviado → ${message.to} (id ${data?.id})`);
}
