import "server-only";
import { ProntuarioService } from "@repo/core";
import {
  AnthropicLLMAdapter,
  DeepgramASRAdapter,
  S3StorageAdapter,
} from "@repo/core/adapters";
import { createTenantRepositories } from "@repo/db";

/**
 * Monta o ProntuarioService já escopado a um tenant, com os adapters reais
 * (Deepgram + Anthropic + S3). É exatamente o que o worker do JV consome para
 * levar áudio → rascunho isolado por tenant (M1).
 *
 *   const svc = buildProntuarioService(tenantId);
 *   const draft = await svc.createDraft({ appointmentId });
 *   await svc.processDraft(draft.id);            // transcreve → estrutura → revisão
 *   await svc.approveDraft({ draftId, content }); // ação humana → ProntuarioEntry
 */
export function buildProntuarioService(tenantId: string): ProntuarioService {
  const { prontuario, audit } = createTenantRepositories(tenantId);

  const storage = process.env.S3_BUCKET_AUDIO
    ? new S3StorageAdapter({
        bucket: process.env.S3_BUCKET_AUDIO,
        region: process.env.AWS_REGION,
        kmsKeyArn: process.env.S3_KMS_KEY_ARN,
      })
    : undefined;

  return new ProntuarioService({
    repo: prontuario,
    audit,
    asr: new DeepgramASRAdapter(),
    llm: new AnthropicLLMAdapter(),
    storage,
  });
}
