/**
 * Receiver do worker scribe: recebe o job do QStash, verifica a assinatura
 * (fronteira de confiança), valida o payload (Zod, CLAUDE.md §5.4) e delega
 * ao processJob no contexto do tenant do payload (RLS via repositories).
 *
 * Retry do QStash: QUALQUER resposta não-2xx é retentada. Erro terminal
 * responde 489 + header Upstash-NonRetryable-Error: true → mensagem vai à
 * DLQ sem retry. 401 assinatura (retentável de propósito: cobre rotação de
 * signing keys) · 489 payload/estado terminal · 500 transitório · 200 ok.
 */
import { NextResponse } from "next/server";
import { Receiver } from "@upstash/qstash";
import { JobPayloadSchema } from "@repo/contracts";
import { DomainError, processJob } from "@repo/core";
import { buildScribeDeps } from "@/lib/scribe";

export const runtime = "nodejs";

const NON_RETRYABLE = {
  status: 489,
  headers: { "Upstash-NonRetryable-Error": "true" },
} as const;

/** Códigos de domínio terminais — retentar não muda o resultado. */
const TERMINAL_CODES = new Set(["not_found", "draft.invalid_transition", "asr.failed"]);

export async function POST(req: Request) {
  const currentSigningKey = process.env.QSTASH_CURRENT_SIGNING_KEY;
  const nextSigningKey = process.env.QSTASH_NEXT_SIGNING_KEY;
  if (!currentSigningKey || !nextSigningKey) {
    // Misconfig transitória: 500 → o QStash retenta até as keys chegarem.
    return NextResponse.json(
      { error: "signing keys do QStash ausentes" },
      { status: 500 },
    );
  }

  const body = await req.text();
  const signature = req.headers.get("Upstash-Signature");
  if (!signature) {
    return NextResponse.json(
      { error: "assinatura ausente (Upstash-Signature)" },
      { status: 401 },
    );
  }

  // Receiver lazy (dentro do handler): sem env no build, o módulo ainda carrega.
  const receiver = new Receiver({ currentSigningKey, nextSigningKey });
  try {
    const valid = await receiver.verify({
      signature,
      body,
      // Quando WORKER_URL existe, também valida o claim de URL do JWT.
      ...(process.env.WORKER_URL ? { url: process.env.WORKER_URL } : {}),
    });
    if (!valid) throw new Error("assinatura inválida");
  } catch {
    return NextResponse.json({ error: "assinatura inválida" }, { status: 401 });
  }

  let payload;
  try {
    payload = JobPayloadSchema.parse(JSON.parse(body));
  } catch (err) {
    // O payload não muda entre retries — terminal, direto à DLQ.
    return NextResponse.json(
      { code: "payload.invalid", detail: String(err) },
      NON_RETRYABLE,
    );
  }

  try {
    const result = await processJob(payload, buildScribeDeps(payload.tenantId));
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof DomainError && TERMINAL_CODES.has(err.code)) {
      return NextResponse.json(
        { code: err.code, error: err.message, details: err.details ?? null },
        NON_RETRYABLE,
      );
    }
    console.error(`scribe: falha ao processar draft=${payload.draftId}`, err);
    return NextResponse.json({ error: "falha no processamento" }, { status: 500 });
  }
}
