import { NextResponse, type NextRequest } from "next/server";
import { Receiver } from "@upstash/qstash";
import { ScribeJobSchema } from "@repo/contracts";
import { withTenant } from "@repo/db";
import { consumeAiConsult } from "@/lib/ai-quota";
import { buildScribeService, buildStorage, internalWorkerSecret } from "@/lib/scribe-services";

export const maxDuration = 300; // pipeline ASR+LLM pode demorar

/**
 * Worker do scribe (arquitetura §5): consome o job do QStash e leva o rascunho
 * de GRAVANDO até AGUARDANDO_REVISAO — transcreve (ASRPort), estrutura
 * (LLMPort, saída Zod-validada), DESCARTA O ÁUDIO e notifica via SSE (o
 * stream observa a sessão no banco).
 *
 * Confiança: assinatura QStash (produção) OU segredo interno de dev — o
 * tenantId do payload só é usado depois dessa validação.
 */
async function isTrusted(req: NextRequest, rawBody: string): Promise<boolean> {
  const signature = req.headers.get("upstash-signature");
  if (signature && process.env.QSTASH_CURRENT_SIGNING_KEY) {
    const receiver = new Receiver({
      currentSigningKey: process.env.QSTASH_CURRENT_SIGNING_KEY,
      nextSigningKey: process.env.QSTASH_NEXT_SIGNING_KEY ?? "",
    });
    try {
      // `url` amarra a assinatura a ESTE endpoint: sem ele, uma mensagem
      // legitimamente assinada para outro endpoint da mesma conta QStash
      // poderia ser reapresentada aqui.
      //
      // Usamos a MESMA constante do publisher (scribe-services.ts), não
      // `req.url`: o QStash assina a URL publicada, enquanto `req.url` é
      // derivada do header Host em runtime. Atrás de proxy/CDN (TLS terminado
      // sem x-forwarded-proto, apex vs www, barra final) as duas divergem e
      // TODO job cairia em 401 até o QStash desistir. De quebra, o Host é
      // influenciável pelo cliente e a constante não é.
      const expectedUrl = `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/api/worker/scribe`;
      return await receiver.verify({ signature, body: rawBody, url: expectedUrl });
    } catch {
      return false;
    }
  }
  // Fallback dev (DirectQueueAdapter) — NUNCA aceito em produção.
  if (process.env.NODE_ENV !== "production") {
    return req.headers.get("x-zyma-internal") === internalWorkerSecret();
  }
  return false;
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  if (!(await isTrusted(req, rawBody))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const parsed = ScribeJobSchema.safeParse(JSON.parse(rawBody));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_job" }, { status: 400 });
  }
  const { tenantId, sessionId, draftId, audioKey, mode } = parsed.data;

  /*
   * ⚠️ O PONTO DE CONSUMO (Épico 21, Bloco 1.1).
   *
   * Até aqui este worker validava só o HMAC do QStash: nem franquia, nem
   * assinatura ativa. E como ele é quem chama ASR e LLM, era aqui que o
   * dinheiro saía — enquanto os dois únicos gates existentes ficavam lá atrás,
   * em `chooseCapture` e `claimPairing`, puláveis chamando
   * `finalizeRecording` direto.
   *
   * Agora o crédito é debitado AQUI, imediatamente antes do custo. As portas
   * anteriores seguem checando, mas só para falhar cedo — quem autoriza é
   * esta linha. Fechar o ponto de consumo fecha todos os caminhos de uma vez,
   * inclusive os que ainda não existem.
   *
   * `draftId` é a chave de idempotência: reentrega do QStash não debita duas
   * vezes (ver lib/ai-quota.ts).
   */
  const debit = await consumeAiConsult(tenantId, draftId);
  if (!debit.ok) {
    await withTenant(tenantId, async (tx) => {
      await tx.consultationSession.update({
        where: { id: sessionId },
        data: { state: "FALHOU" },
      });
      await tx.auditLog.create({
        data: {
          tenantId,
          action: "scribe.blocked_by_quota",
          metadata: { sessionId, draftId, reason: debit.reason, limit: debit.limit },
        },
      });
    });
    // Descarta o áudio: sem processar, ele não tem por que continuar existindo.
    await buildStorage()
      .deleteObject(audioKey)
      .catch((e) => console.error("[worker:scribe] falha ao descartar áudio:", e));
    console.warn(
      `[worker:scribe] job recusado por franquia (tenant ${tenantId}, ${debit.reason}).`,
    );
    // 200 de propósito: o job não deve ser reentregue — a recusa é definitiva
    // até a clínica trocar de plano ou virar o mês.
    return NextResponse.json({ ok: false, reason: debit.reason });
  }

  const service = buildScribeService(tenantId);
  const storage = buildStorage();

  try {
    // mode (B27): DITADO usa o prompt de ditado; ausente = AMBIENTE (diálogo).
    await service.processDraft(draftId, { ...(mode ? { mode } : {}) });
    await withTenant(tenantId, async (tx) => {
      await tx.consultationSession.update({
        where: { id: sessionId },
        data: { state: "PRONTA" },
      });
      await tx.auditLog.create({
        data: {
          tenantId,
          action: "session.transitioned",
          metadata: { sessionId, to: "PRONTA", via: "worker" },
        },
      });
    });
  } catch (error) {
    console.error("[worker:scribe] pipeline falhou:", error);
    try {
      await service.failDraft(
        draftId,
        error instanceof Error ? error.message : "Falha no processamento.",
      );
    } catch {
      /* draft pode já estar FALHOU */
    }
    await withTenant(tenantId, async (tx) => {
      await tx.consultationSession.update({
        where: { id: sessionId },
        data: { state: "FALHOU" },
      });
      await tx.auditLog.create({
        data: {
          tenantId,
          action: "session.transitioned",
          metadata: { sessionId, to: "FALHOU" },
        },
      });
    });
  } finally {
    // O áudio é efêmero SEMPRE — sucesso ou falha (transcript fica p/ retry).
    try {
      await storage.deleteObject(audioKey);
      await withTenant(tenantId, (tx) =>
        tx.prontuarioDraft.update({ where: { id: draftId }, data: { audioKey: null } }),
      );
      await withTenant(tenantId, (tx) =>
        tx.auditLog.create({
          data: {
            tenantId,
            action: "draft.transitioned",
            metadata: { draftId, note: "audio_descartado" },
          },
        }),
      );
    } catch (e) {
      console.error("[worker:scribe] falha ao descartar áudio:", e);
    }
  }

  // 200 mesmo em falha de pipeline: o retry é decisão do médico na UI
  // (o estado FALHOU preserva transcript p/ reprocessar sem novo áudio).
  return NextResponse.json({ ok: true });
}
