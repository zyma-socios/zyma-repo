import { NextResponse, type NextRequest } from "next/server";
import { WhatsAppError } from "@repo/core";
import { captureIssue, log } from "@/lib/observability";
import { buildWhatsApp, whatsappRemindersEnabled } from "@/lib/whatsapp";
import { handleInboundMessage } from "@/lib/whatsapp-inbound";

export const runtime = "nodejs";

/**
 * Webhook da Meta Cloud API — respostas do paciente ao lembrete.
 *
 * Molde do webhook do Stripe (`app/api/webhooks/stripe/route.ts`), que é o
 * padrão do repo para integração externa assinada e sem sessão:
 *
 * - corpo CRU antes de qualquer parse (parsear invalidaria o HMAC);
 * - assinatura verificada no adapter, e só depois se olha o conteúdo;
 * - idempotência por id do evento gravado na MESMA transação do efeito;
 * - 200 significa "não reentregue"; 4xx/5xx significa "reentregue".
 *
 * O que **não** foi copiado: `app/api/worker/scribe/route.ts` responde 200
 * mesmo em falha ("o retry é decisão do médico"). Aqui isso perderia a
 * mensagem do paciente em silêncio.
 */

export async function GET(req: NextRequest) {
  // Handshake de verificação: a Meta chama uma vez ao cadastrar a URL.
  const params = req.nextUrl.searchParams;
  const mode = params.get("hub.mode");
  const token = params.get("hub.verify_token");
  const challenge = params.get("hub.challenge");

  const expected = process.env.WHATSAPP_VERIFY_TOKEN;
  if (!expected) {
    return NextResponse.json({ error: "verify_token_not_configured" }, { status: 503 });
  }

  if (mode === "subscribe" && token === expected && challenge) {
    // A Meta exige o challenge cru em text/plain — JSON não serve.
    return new NextResponse(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }

  return NextResponse.json({ error: "verification_failed" }, { status: 403 });
}

export async function POST(req: NextRequest) {
  if (!whatsappRemindersEnabled) {
    // Flag desligada: aceita e descarta. 200 evita que a Meta fique
    // reentregando enquanto a feature não está no ar.
    return NextResponse.json({ ok: true, disabled: true });
  }

  const rawBody = await req.text();
  const signature = req.headers.get("x-hub-signature-256");

  let inbound;
  try {
    inbound = await buildWhatsApp().parseInbound({ rawBody, signature });
  } catch (error) {
    // Assinatura inválida é 401 e NÃO 200: pode ser rotação de segredo, e
    // nesse caso queremos que a Meta reentregue depois do deploy.
    void captureIssue(log.whatsapp, "payload do webhook rejeitado na verificação", error);
    const status = error instanceof WhatsAppError ? 401 : 500;
    return NextResponse.json({ error: "invalid_payload" }, { status });
  }

  // Callbacks de entrega (sent/delivered/read) não movem a conversa.
  if (inbound.messages.length === 0) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  try {
    for (const message of inbound.messages) {
      await handleInboundMessage(message);
    }
  } catch (error) {
    // Falhou no meio: a transação voltou e o wamid não foi registrado, então
    // a reentrega da Meta reprocessa do zero. 500 é o que a pede.
    void captureIssue(log.whatsapp, "falha ao processar mensagem recebida", error);
    return NextResponse.json({ error: "processing_failed" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
