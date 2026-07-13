import type { LLMStructureRequest, LLMStructureResult } from "@repo/contracts";

/**
 * LLMPort — estruturação (transcrição bruta → campos clínicos).
 * Implementação real: Anthropic / Claude (ver adapters/anthropic-llm.ts);
 * Gemini (teste/fallback) e stub determinístico também implementam o port.
 *
 * `request.mode` (D4): "DITADO" = narração de um único locutor (o médico
 * ditando pós-consulta) → prompt de narração; "AMBIENTE" ou ausente =
 * diálogo médico↔paciente (default). `hints` é só contexto clínico.
 */
export interface LLMPort {
  structure(request: LLMStructureRequest): Promise<LLMStructureResult>;
}
