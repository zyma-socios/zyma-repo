import type { ASRRequest, ASRResult } from "@repo/contracts";

/**
 * ASRPort — transcrição (fala → texto). Implementação real: Deepgram
 * (ver adapters/deepgram-asr.ts). O resto do app não conhece o fornecedor.
 */
export interface ASRPort {
  transcribe(request: ASRRequest): Promise<ASRResult>;
}
