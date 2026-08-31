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
  UploadDocumentRequest,
  UploadDocumentResult,
  RequestSignatureRequest,
  RequestSignatureResult,
  DownloadDocumentRequest,
  DownloadDocumentResult,
} from "./signature";
export type { WhatsAppPort } from "./whatsapp";
export type { IntentPort } from "./intent";
/* O TERCEIRO port de IA (D100): conversa multi-turno com ferramentas. Os outros
   dois têm saída fixa e uma chamada só — não são generalizáveis para isto. */
export type { AssistantPort, AssistantTurnRequest } from "./assistant";
/* Para onde vai o consumo de IA medido (D110). Não é port de IA — é o destino
   da MEDIÇÃO dos outros três, e o único cuja falha é irrelevante para o fluxo. */
export type { UsageSinkPort, AiCallContext, MedidaDaChamada } from "./usage-sink";
export { reportarConsumo, reportarChamadaDeIa, noopUsageSink } from "./usage-sink";
