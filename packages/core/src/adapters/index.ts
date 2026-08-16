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
  toStrictJsonSchema,
  type DeepSeekIntentOptions,
} from "./deepseek-intent";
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
export { MockSignatureAdapter } from "./mock-signature";
export { BrySignatureAdapter, type BrySignatureOptions } from "./bry-signature";
