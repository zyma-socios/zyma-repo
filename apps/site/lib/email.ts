import { Resend } from "resend";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}

/**
 * Envio de e-mail do site institucional (hoje: formulário de contato).
 *
 * Mesma convenção do `apps/web/lib/email.ts`: cliente criado sob demanda
 * (a key só existe em runtime, nunca no build) e, sem `RESEND_API_KEY`, um
 * stub que loga no servidor. O site NÃO pode quebrar em ambiente sem env —
 * um preview sem chave tem que continuar renderizando e respondendo.
 *
 * ⚠️ LIMITAÇÃO CONHECIDA (Épico 19): o domínio ainda não foi comprado. Sem
 * domínio verificado no Resend, o remetente precisa ser `onboarding@resend.dev`
 * e a entrega só chega ao e-mail da própria conta Resend. Dá para testar de
 * ponta a ponta agora; NÃO vai para produção assim. Quando o domínio existir e
 * for verificado, a troca é só de env (EMAIL_FROM), sem tocar em código.
 */
const FROM = process.env.EMAIL_FROM ?? "Zyma <onboarding@resend.dev>";

let resend: Resend | null = null;
function getResend(): Resend | null {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;
  resend ??= new Resend(apiKey);
  return resend;
}

/** `true` se a mensagem saiu (ou foi logada pelo stub); `false` em falha real. */
export async function sendEmail(message: EmailMessage): Promise<boolean> {
  const client = getResend();

  if (!client) {
    console.warn(
      `[email:stub] RESEND_API_KEY não configurada. Mensagem NÃO enviada → ${message.to} | ${message.subject}`,
    );
    // Stub conta como sucesso de propósito: sem chave o site segue de pé e o
    // formulário segue testável. Quem lê o log sabe que nada saiu.
    return true;
  }

  const { data, error } = await client.emails.send({
    from: FROM,
    to: [message.to],
    subject: message.subject,
    text: message.text,
    ...(message.replyTo ? { replyTo: message.replyTo } : {}),
  });

  if (error) {
    console.error(`[email:resend] falha ${error.name}: ${error.message}`);
    return false;
  }

  console.info(`[email:resend] enviado → ${message.to} (id ${data?.id})`);
  return true;
}
