export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/**
 * Envio de e-mail transacional (verificação, reset de senha, convite).
 *
 * Placeholder: por ora apenas loga no servidor (infra de e-mail será
 * configurada depois — ex.: Resend/SES via RESEND_API_KEY). Mantém a fronteira
 * para o Better Auth não conhecer o fornecedor.
 */
export async function sendEmail(message: EmailMessage): Promise<void> {
  // TODO(infra): integrar provedor real quando RESEND_API_KEY/EMAIL_FROM existirem.
  console.info(
    `[email:stub] → ${message.to} | ${message.subject}\n${message.text}`,
  );
}
