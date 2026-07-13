import { z } from "zod";
import { IdSchema, TenantIdSchema } from "./common";
import { LLMStructureRequestSchema } from "./ports";

/**
 * Payload do job de estruturação assíncrona do scribe (fila QStash).
 * `tenantId` viaja no payload porque o worker seta o contexto RLS a partir
 * dele antes de qualquer query (CLAUDE.md §5.1). `mode` propaga o modo de
 * captura até o LLM (D4): ausente = AMBIENTE (diálogo); MANUAL nunca enfileira.
 */
export const JobPayloadSchema = z.object({
  draftId: IdSchema,
  tenantId: TenantIdSchema,
  mode: LLMStructureRequestSchema.shape.mode,
});
export type JobPayload = z.infer<typeof JobPayloadSchema>;
