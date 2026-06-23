import type { LLMStructureRequest, LLMStructureResult } from "@repo/contracts";

/**
 * LLMPort — estruturação (transcrição bruta → campos clínicos).
 * Implementação real: Anthropic / Claude (ver adapters/anthropic-llm.ts).
 */
export interface LLMPort {
  structure(request: LLMStructureRequest): Promise<LLMStructureResult>;
}
