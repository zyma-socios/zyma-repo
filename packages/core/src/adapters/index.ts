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

  toGeminiContents,
  toGeminiFunctionDeclaration,
  toGeminiToolSchema,
  type GeminiAssistantOptions,
  type GeminiToolSchema,
} from "./gemini-assistant";
export { MockSignatureAdapter } from "./mock-signature";
/* Assinatura ICP-Brasil (SPEC-ICP-CERTILLION, sprint 1). O adapter da BRy foi
   REMOVIDO na D50 — não havia sido exercitado contra API real nenhuma, e sua
   saída fecha a dívida B373. */
export {
  CertillionSignatureAdapter,
  generatePKCE,
  CERTILLION_DEFAULT_BASE_URL,
  CERTILLION_SIGNER_BASE_URL,
  CERTILLION_MAX_UPLOAD_BYTES,
  CERTILLION_STATUS,
  SIGNATURE_TIMEOUT_MS,
  type CertillionSignatureOptions,
  type PkcePair,
} from "./certillion-signature";
