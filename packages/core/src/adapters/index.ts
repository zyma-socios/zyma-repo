export { DeepgramASRAdapter, type DeepgramASROptions } from "./deepgram-asr";
export { AnthropicLLMAdapter, type AnthropicLLMOptions } from "./anthropic-llm";
export { GeminiLLMAdapter, type GeminiLLMOptions } from "./gemini-llm";
export { StubLLMAdapter } from "./stub-llm";
export {
  SCRIBE_SYSTEM_PROMPT,
  SCRIBE_DICTATION_PROMPT,
  scribeSystemPrompt,
  scribeSystemPromptFromMode,
  scribeUserContent,
  PRONTUARIO_FIELDS,
} from "./prompt";
export { S3StorageAdapter, type S3StorageOptions } from "./s3-storage";
export { QStashQueueAdapter, DirectQueueAdapter, type QueueUrls } from "./qstash-queue";
export {
  MetaWhatsAppAdapter,
  META_GRAPH_VERSION,
  normalizeInbound,
  verifySignature,
  type MetaWhatsAppOptions,
} from "./meta-whatsapp";
export {
  DeepSeekIntentAdapter,
  DEEPSEEK_DEFAULT_MODEL,
  type DeepSeekIntentOptions,
} from "./deepseek-intent";
/* `toStrictJsonSchema` foi para `@repo/contracts` (o catálogo de ferramentas do
   assistente a usa, e contracts não pode importar core). O re-export fica: ela
   era exportada daqui e quebrar o import de quem já a usa não tem ganho. */
export { toStrictJsonSchema } from "@repo/contracts";
export { StubIntentAdapter } from "./stub-intent";
export { INTENT_SYSTEM_PROMPT, intentUserContent } from "./intent-prompt";
export {
  StripePaymentAdapter,
  /* Sprint 15: o playbook afirma que o estorno volta pelo webhook, e a trava
     precisa perguntar ao Set em vez de procurar a string no arquivo. */
  HANDLED_EVENTS,
  mapStripeStatus,
  snapshotFromSubscription,
  type StripePaymentOptions,
  type ResolvePlanPrice,
  type ResolvePriceRef,
} from "./stripe-payment";
export {
  NoopWhatsAppAdapter,
  PlaceholderASRAdapter,
  PlaceholderLLMAdapter,
} from "./placeholder";
/* Os três adapters do assistente (SPEC-ASSISTENTE-IA, sprint 1). */
export {
  StubAssistantAdapter,
  type StubAssistantOptions,
  type StubAssistantStep,
} from "./stub-assistant";
export {
  AnthropicAssistantAdapter,
  ANTHROPIC_ASSISTANT_DEFAULT_MODEL,
  systemBlocks,
  toAnthropicMessages,
  toAnthropicTool,
  type AnthropicAssistantOptions,
} from "./anthropic-assistant";
export {
  GeminiAssistantAdapter,
  GEMINI_ASSISTANT_DEFAULT_MODEL,
  toGeminiContents,
  toGeminiFunctionDeclaration,
  toGeminiToolSchema,
  type GeminiAssistantOptions,
  type GeminiToolSchema,
} from "./gemini-assistant";
export { MockSignatureAdapter } from "./mock-signature";
export { BrySignatureAdapter, type BrySignatureOptions } from "./bry-signature";
