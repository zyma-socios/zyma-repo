export { DeepgramASRAdapter, type DeepgramASROptions } from "./deepgram-asr";
export { AnthropicLLMAdapter, type AnthropicLLMOptions } from "./anthropic-llm";
export {
  SCRIBE_SYSTEM_PROMPT,
  SCRIBE_DICTATION_PROMPT,
  scribeSystemPrompt,
  PRONTUARIO_FIELDS,
} from "./prompt";
export { S3StorageAdapter, type S3StorageOptions } from "./s3-storage";
export { NoopSignatureAdapter, NoopWhatsAppAdapter } from "./placeholder";
