export type { ASRPort } from "./asr";
export type { LLMPort } from "./llm";
export type { StoragePort } from "./storage";
export type { QueuePort } from "./queue";
export type {
  PaymentPort,
  CreateCheckoutInput,
  CreatePortalSessionInput,
  ParseWebhookInput,
  SyncQuantityInput,
} from "./payment";
export type {
  SignaturePort,
  CreateAuthLinkRequest,
  CompleteAuthRequest,
  SignPdfRequest,
  SignPdfResult,
} from "./signature";
export type { WhatsAppPort } from "./whatsapp";
export type { IntentPort } from "./intent";
/* O TERCEIRO port de IA (D100): conversa multi-turno com ferramentas. Os outros
   dois têm saída fixa e uma chamada só — não são generalizáveis para isto. */
export type { AssistantPort, AssistantTurnRequest } from "./assistant";
