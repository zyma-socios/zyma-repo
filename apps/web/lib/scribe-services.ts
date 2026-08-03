import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { PresignedUrl, PutAudioRequest } from "@repo/contracts";
import { ProntuarioService, StorageConfigError, resolveASRChoice, resolveLLMChoice } from "@repo/core";
import type { ASRPort, LLMPort, QueuePort, StoragePort } from "@repo/core";
import {
  AnthropicLLMAdapter,
  DeepgramASRAdapter,
  DirectQueueAdapter,
  GeminiLLMAdapter,
  PlaceholderASRAdapter,
  PlaceholderLLMAdapter,
  QStashQueueAdapter,
  S3StorageAdapter,
  StubLLMAdapter,
} from "@repo/core/adapters";
import { createTenantRepositories } from "@repo/db";

/**
 * Seleção de adapters do scribe: usa o provedor REAL quando a env existe e o
 * placeholder de desenvolvimento quando falta — o pipeline roda de ponta a
 * ponta em qualquer máquina e "liga" a produção só preenchendo as envs.
 * (Decisão reportada: Deepgram/Anthropic/AWS/QStash pendentes de credencial.)
 */

const appUrl = () => process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
const isProd = process.env.NODE_ENV === "production";

export const scribeProviders = {
  asr: !!process.env.DEEPGRAM_API_KEY,
  llm: !!process.env.ANTHROPIC_API_KEY && process.env.ANTHROPIC_LLM_DISABLED !== "1",
  storage: !!(process.env.AWS_ACCESS_KEY_ID && process.env.S3_BUCKET_AUDIO),
  queue: !!process.env.QSTASH_TOKEN,
};

export function buildASR(): ASRPort {
  // Espelha buildStorage/buildQueue: sem Deepgram em produção é ERRO, nunca a
  // transcrição fictícia do placeholder (B8).
  const r = resolveASRChoice({ deepgramUsable: scribeProviders.asr, isProd });
  if ("throwInProd" in r) {
    throw new Error("Deepgram não configurado em produção (DEEPGRAM_API_KEY).");
  }
  return r.choice === "deepgram" ? new DeepgramASRAdapter() : new PlaceholderASRAdapter();
}

export function buildLLM(): LLMPort {
  // A DECISÃO mora em resolveLLMChoice (pura, testável). `scribeProviders.llm`
  // já embute o kill-switch ANTHROPIC_LLM_DISABLED: antes o despacho por
  // LLM_ADAPTER=anthropic vinha ANTES dessa checagem e devolvia um adapter sem
  // crédito, que o worker derrubava para FALHOU (B7). Em produção, faltar LLM
  // utilizável é fail-closed (lança), nunca conteúdo clínico fictício.
  const r = resolveLLMChoice({
    llmAdapter: process.env.LLM_ADAPTER,
    anthropicUsable: scribeProviders.llm,
    isProd,
  });
  if ("throwInProd" in r) {
    throw new Error(
      "Nenhum LLM utilizável em produção (ANTHROPIC_API_KEY ausente ou ANTHROPIC_LLM_DISABLED=1).",
    );
  }
  switch (r.choice) {
    case "gemini":
      return new GeminiLLMAdapter();
    case "stub":
      return new StubLLMAdapter();
    case "anthropic":
      return new AnthropicLLMAdapter();
    case "placeholder":
      return new PlaceholderLLMAdapter();
  }
}

/** Storage local de dev: arquivos em tmp, servidos pela rota /api/dev-storage. */
class LocalDevStorageAdapter implements StoragePort {
  private readonly dir = join(tmpdir(), "zyma-dev-storage");

  private pathFor(key: string) {
    // Chaves têm "/" — vira arquivo plano seguro.
    return join(this.dir, encodeURIComponent(key));
  }

  async getUploadUrl(request: PutAudioRequest): Promise<PresignedUrl> {
    return {
      url: `${appUrl()}/api/dev-storage/${encodeURIComponent(request.key)}`,
      expiresIn: 900,
    };
  }

  async getDownloadUrl(key: string): Promise<PresignedUrl> {
    return {
      url: `${appUrl()}/api/dev-storage/${encodeURIComponent(key)}`,
      expiresIn: 900,
    };
  }

  async deleteObject(key: string): Promise<void> {
    await rm(this.pathFor(key), { force: true });
  }

  async putObject(request: PutAudioRequest, body: Uint8Array): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    await writeFile(this.pathFor(request.key), body);
  }

  /** Usado só pela rota /api/dev-storage (GET). */
  async readObject(key: string): Promise<Uint8Array | null> {
    try {
      return await readFile(this.pathFor(key));
    } catch {
      return null;
    }
  }

  async readRange(key: string, start: number, end: number): Promise<Uint8Array | null> {
    try {
      const buf = await readFile(this.pathFor(key));
      return new Uint8Array(buf.subarray(start, end + 1));
    } catch {
      return null;
    }
  }

  async copyObject(srcKey: string, destKey: string, contentType: string): Promise<void> {
    // Dev: o content-type detectado é ignorado (a rota /api/dev-storage serve
    // sempre application/octet-stream); em produção o S3 grava o mime certo.
    void contentType;
    const buf = await readFile(this.pathFor(srcKey));
    await mkdir(this.dir, { recursive: true });
    await writeFile(this.pathFor(destKey), buf);
  }
}

export const localDevStorage = new LocalDevStorageAdapter();

export function buildStorage(): StoragePort {
  if (scribeProviders.storage) {
    return new S3StorageAdapter({
      bucket: process.env.S3_BUCKET_AUDIO!,
      region: process.env.AWS_REGION,
      kmsKeyArn: process.env.S3_KMS_KEY_ARN || undefined,
    });
  }
  if (isProd) {
    throw new StorageConfigError(
      "S3 não configurado em produção (AWS_ACCESS_KEY_ID/S3_BUCKET_AUDIO).",
    );
  }
  return localDevStorage;
}

export function buildQueue(): QueuePort {
  const workerUrl = `${appUrl()}/api/worker/scribe`;
  const exportWorkerUrl = `${appUrl()}/api/worker/export`;
  // Fase 2 — o sweeper enfileira lembretes para este worker.
  const reminderWorkerUrl = `${appUrl()}/api/worker/whatsapp`;
  // Sprint 2 (2.2) — extração por IA do prontuário importado.
  const importWorkerUrl = `${appUrl()}/api/worker/import`;
  if (scribeProviders.queue) {
    return new QStashQueueAdapter({
      token: process.env.QSTASH_TOKEN!,
      workerUrl,
      exportWorkerUrl,
      reminderWorkerUrl,
      importWorkerUrl,
    });
  }
  if (isProd) {
    throw new Error("QStash não configurado em produção (QSTASH_TOKEN).");
  }
  return new DirectQueueAdapter({
    workerUrl,
    exportWorkerUrl,
    reminderWorkerUrl,
    importWorkerUrl,
    internalSecret: internalWorkerSecret(),
  });
}

/** Segredo do despacho direto dev→worker (recusado em produção). */
export function internalWorkerSecret(): string {
  return `dev-${process.env.BETTER_AUTH_SECRET ?? "zyma"}`;
}

/** ProntuarioService completo, escopado ao tenant, com os adapters da vez. */
export function buildScribeService(tenantId: string): ProntuarioService {
  const { prontuario, audit } = createTenantRepositories(tenantId);
  return new ProntuarioService({
    repo: prontuario,
    audit,
    asr: buildASR(),
    llm: buildLLM(),
    storage: buildStorage(),
  });
}
