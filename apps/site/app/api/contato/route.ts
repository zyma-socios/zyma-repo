import { NextResponse } from "next/server";
import {
  CONTACT_EMAIL,
  CONTACT_RATE_LIMIT,
  ContactMessageSchema,
} from "@repo/contracts";
import {
  getContactFormSecret,
  verifyContactToken,
} from "@repo/contracts/contact-token";
import { sendEmail } from "@/lib/email";
import { clientIp, rateLimit } from "@/lib/rate-limit";

/** Caixa que recebe as mensagens. Env primeiro: sem domínio verificado no
 *  Resend a entrega só chega ao e-mail da conta, e trocar isso não pode
 *  exigir deploy de código. */
const INBOX = process.env.CONTACT_INBOX_EMAIL ?? CONTACT_EMAIL;

/** Node runtime: o SDK do Resend não roda no edge. */
export const runtime = "nodejs";

/**
 * Formulário de contato (Épico 19, Bloco 5).
 *
 * A validação que vale é ESTA, no servidor. O cliente valida também, mas só
 * para dar erro por campo sem ida ao servidor: quem posta direto na rota
 * passa por aqui do mesmo jeito.
 *
 * Anti-spam sem captcha de terceiro (B45): honeypot (campo `website`,
 * invisível) + token de tempo-mínimo assinado (HMAC stateless, funciona entre
 * instâncias serverless) + rate limit por IP como barreira secundária. Captcha
 * custa privacidade do visitante e um script externo; para o volume de um site
 * institucional, não paga.
 */
export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Não conseguimos ler os dados. Tente de novo." },
      { status: 400 },
    );
  }

  const parsed = ContactMessageSchema.safeParse(payload);
  if (!parsed.success) {
    // Devolve o erro do PRIMEIRO campo inválido, na linguagem do schema.
    // Nada de "Error:" nem de despejo do ZodError na tela.
    const first = parsed.error.issues[0];
    return NextResponse.json(
      {
        ok: false,
        field: first?.path[0] ?? null,
        error: first?.message ?? "Confira os campos e tente de novo.",
      },
      { status: 400 },
    );
  }

  const { name, email, phone, message, website, token } = parsed.data;

  // Honeypot: bot preencheu. Responde sucesso e descarta em silêncio — dizer
  // "você é um robô" só ensina o robô a acertar na próxima.
  if (website) return NextResponse.json({ ok: true });

  // Token de tempo-mínimo assinado. Verificado ANTES do envio.
  const { status } = verifyContactToken(token, getContactFormSecret(), Date.now());
  if (status === "too_fast") {
    // Preenchido rápido demais para ser humano. Mesma estratégia do honeypot:
    // responde sucesso e descarta em silêncio, sem ensinar o bot.
    return NextResponse.json({ ok: true });
  }
  if (status === "expired" || status === "forged") {
    // Página aberta há horas ou token adulterado/ausente. Erro amigável que
    // instrui a recomeçar — o token novo vem no reload.
    return NextResponse.json(
      {
        ok: false,
        error: "Sua sessão do formulário expirou. Recarregue a página e envie de novo.",
      },
      { status: 400 },
    );
  }

  const ip = clientIp(request.headers);
  if (!rateLimit(`contato:${ip}`, CONTACT_RATE_LIMIT)) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Você já enviou algumas mensagens agora há pouco. Aguarde alguns minutos e tente de novo.",
      },
      { status: 429 },
    );
  }

  // O corpo NUNCA é logado: é canal público e pode conter dado pessoal.
  const sent = await sendEmail({
    to: INBOX,
    replyTo: email,
    subject: `Contato pelo site — ${name}`,
    text: [
      `Nome: ${name}`,
      `E-mail: ${email}`,
      `Telefone: ${phone ?? "não informado"}`,
      "",
      message,
    ].join("\n"),
  });

  if (!sent) {
    return NextResponse.json(
      {
        ok: false,
        error: `Não conseguimos enviar agora. Tente de novo em instantes ou escreva para ${CONTACT_EMAIL}.`,
      },
      { status: 502 },
    );
  }

  return NextResponse.json({ ok: true });
}
