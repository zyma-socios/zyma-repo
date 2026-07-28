/**
 * adapter-choice.ts — decisão de qual adapter de scribe usar, SEM instanciar.
 *
 * PAPEL: função pura extraída de `apps/web/lib/scribe-services.ts` (que é
 * `server-only` e não roda em teste). Aqui mora a regra; lá só mapeia a escolha
 * para a instância. Assim as regressões do B7/B8 são testáveis.
 * CUIDADO: `anthropicUsable`/`deepgramUsable` já embutem a checagem de env
 * (inclusive o kill-switch ANTHROPIC_LLM_DISABLED). Em produção, faltar provedor
 * é fail-closed — o chamador LANÇA, nunca cai em conteúdo clínico fictício
 * (mesmo espírito de buildStorage/buildQueue).
 */

export type LLMChoice = "gemini" | "stub" | "anthropic" | "placeholder";
export type ASRChoice = "deepgram" | "placeholder";

/**
 * Escolhe o LLM do scribe. `LLM_ADAPTER=gemini|stub` tem provedor próprio; o
 * Anthropic (explícito ou default) só vale com credencial UTILIZÁVEL — antes o
 * despacho por `LLM_ADAPTER=anthropic` vinha ANTES dessa checagem e devolvia um
 * adapter sem crédito, que o worker derrubava para FALHOU (B7).
 */
export function resolveLLMChoice(env: {
  llmAdapter: string | undefined;
  anthropicUsable: boolean;
  isProd: boolean;
}): { choice: LLMChoice } | { throwInProd: true } {
  if (env.llmAdapter === "gemini") return { choice: "gemini" };
  if (env.llmAdapter === "stub") return { choice: "stub" };
  if (env.anthropicUsable) return { choice: "anthropic" };
  if (env.isProd) return { throwInProd: true };
  return { choice: "placeholder" };
}

/** Escolhe o ASR. Sem Deepgram: em produção LANÇA (B8), em dev cai no placeholder. */
export function resolveASRChoice(env: {
  deepgramUsable: boolean;
  isProd: boolean;
}): { choice: ASRChoice } | { throwInProd: true } {
  if (env.deepgramUsable) return { choice: "deepgram" };
  if (env.isProd) return { throwInProd: true };
  return { choice: "placeholder" };
}
