import "server-only";
import { Client } from "@upstash/qstash";
import { JobPayloadSchema, type JobPayload } from "@repo/contracts";
import {
  ASRError,
  ProntuarioService,
  processJob,
  type ASRPort,
  type LLMPort,
  type ProcessJobDeps,
  type ProcessJobResult,
} from "@repo/core";
import {
  AnthropicLLMAdapter,
  GeminiLLMAdapter,
  StubLLMAdapter,
} from "@repo/core/adapters";
import { createTenantRepositories } from "@repo/db";

/**
 * Composition root do worker scribe (P3), irmão de lib/prontuario.ts.
 * Adapters SEMPRE construídos dentro do fluxo de request (lazy): os
 * constructors de Gemini/Anthropic lançam sem env e quebrariam o build.
 */

/** Seleciona o LLM por env — paridade com a fonte: claude (padrão) / gemini / stub. */
function getScribeLLM(): LLMPort {
  const adapter = process.env.LLM_ADAPTER ?? "claude";
  if (adapter === "stub") return new StubLLMAdapter();
  if (adapter === "gemini") return new GeminiLLMAdapter();
  return new AnthropicLLMAdapter();
}

/** O worker só estrutura — a transcrição é streaming na captação (CLAUDE.md §5.5). */
const noTranscription: ASRPort = {
  async transcribe() {
    throw new ASRError("Worker de estruturação não transcreve (streaming na captação).");
  },
};

/**
 * Deps do processJob escopadas ao tenant DO PAYLOAD: os repositories de
 * @repo/db setam app.current_tenant via set_config em cada query (RLS,
 * CLAUDE.md §5.1) — nunca filtro manual como única barreira.
 */
export function buildScribeDeps(tenantId: string): ProcessJobDeps {
  const { prontuario, audit } = createTenantRepositories(tenantId);
  const service = new ProntuarioService({
    repo: prontuario,
    audit,
    asr: noTranscription,
    llm: getScribeLLM(),
  });
  return { repo: prontuario, service };
}

export type EnqueueResult =
  | { queued: true; messageId: string }
  | { queued: false; result: ProcessJobResult };

/**
 * Enfileira o job de estruturação. Fila real quando QSTASH_TOKEN + WORKER_URL
 * existem (INTEGRACAO-YAN.md §6); senão fallback in-process (dev) — mesma
 * lógica, sem HTTP. deduplicationId=draftId encolhe a janela de entrega dupla
 * (um draft só é estruturado uma vez no fluxo do MVP).
 */
export async function enqueueScribeJob(payload: JobPayload): Promise<EnqueueResult> {
  const parsed = JobPayloadSchema.parse(payload);
  const token = process.env.QSTASH_TOKEN;
  const workerUrl = process.env.WORKER_URL;

  if (token && workerUrl) {
    const client = new Client({ token });
    const { messageId } = await client.publishJSON({
      url: workerUrl,
      body: parsed,
      deduplicationId: parsed.draftId,
    });
    return { queued: true, messageId };
  }

  return {
    queued: false,
    result: await processJob(parsed, buildScribeDeps(parsed.tenantId)),
  };
}
