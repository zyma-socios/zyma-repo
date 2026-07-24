import type { IntentExtractionRequest, IntentExtractionResult } from "@repo/contracts";

/**
 * IntentPort — resposta livre do paciente → intenção estruturada.
 *
 * Port separado do `LLMPort` de propósito, e não por higiene: o `LLMPort` tem
 * saída fixa no prontuário (`LLMStructureResult` **é** o
 * `StructuredProntuarioSchema`) e o adapter da Anthropic fixa
 * `tool_choice: "emitir_prontuario_estruturado"` como constante de módulo.
 * Generalizá-lo mexeria no pipeline do scribe, que está em produção. Somando a
 * isso, os dois caminhos usam provedores diferentes — scribe na Anthropic,
 * intenção na DeepSeek —, o que torna a separação necessária e não estética.
 *
 * Implementações: `DeepSeekIntentAdapter` (produção) e `StubIntentAdapter`
 * (dev/teste, sem rede e sem chave).
 *
 * **O que este port NÃO faz:** decidir. A saída é uma proposta; a gravação no
 * `Appointment` só acontece depois de uma confirmação determinística.
 */
export interface IntentPort {
  extract(request: IntentExtractionRequest): Promise<IntentExtractionResult>;
}
