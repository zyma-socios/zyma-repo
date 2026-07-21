import { createHmac, timingSafeEqual } from "node:crypto";
import {
  MetaWebhookPayloadSchema,
  WhatsAppInboundSchema,
  type WhatsAppInbound,
  type WhatsAppOutbound,
  type WhatsAppSendResult,
} from "@repo/contracts";
import type { WhatsAppInboundVerifier, WhatsAppPort } from "../ports/whatsapp";
import { WhatsAppError } from "../errors";

/**
 * WhatsAppPort via Meta Cloud API.
 *
 * REST puro por `fetch`, no molde de `gemini-llm.ts` e `qstash-queue.ts`: sem
 * SDK, segredo em header, erro tipado. A verificação de assinatura fica aqui e
 * não na rota porque é detalhe do fornecedor — trocar de BSP não deve mexer no
 * domínio.
 */

/**
 * Versão da Graph API.
 *
 * CONFERIR no changelog da Meta ao habilitar as credenciais: versões saem de
 * suporte em ~2 anos e uma chamada para versão morta falha em runtime, não em
 * build. Sobrescrevível por opção para não exigir deploy de código.
 */
export const META_GRAPH_VERSION = "v21.0";

const GRAPH_HOST = "https://graph.facebook.com";

export interface MetaWhatsAppOptions {
  /** Token de acesso permanente. Lido de WHATSAPP_TOKEN quando omitido. */
  accessToken?: string;
  /** ID do número remetente. Lido de WHATSAPP_PHONE_NUMBER_ID. */
  phoneNumberId?: string;
  /** App secret, usado no HMAC do webhook. Lido de WHATSAPP_APP_SECRET. */
  appSecret?: string;
  graphVersion?: string;
}

interface MetaSendResponse {
  messages?: { id?: string }[];
  error?: { message?: string; code?: number };
}

/** A Meta espera o destino em dígitos, sem "+" e sem máscara. */
function toMetaRecipient(to: string): string {
  return to.replace(/\D/g, "");
}

export class MetaWhatsAppAdapter implements WhatsAppPort {
  private readonly accessToken: string;
  private readonly phoneNumberId: string;
  private readonly appSecret: string;
  private readonly graphVersion: string;

  constructor(options: MetaWhatsAppOptions = {}) {
    const accessToken = (options.accessToken ?? process.env.WHATSAPP_TOKEN ?? "").trim();
    const phoneNumberId = (
      options.phoneNumberId ??
      process.env.WHATSAPP_PHONE_NUMBER_ID ??
      ""
    ).trim();
    const appSecret = (options.appSecret ?? process.env.WHATSAPP_APP_SECRET ?? "").trim();

    if (!accessToken || !phoneNumberId) {
      throw new WhatsAppError(
        "MetaWhatsAppAdapter: faltam WHATSAPP_TOKEN e/ou WHATSAPP_PHONE_NUMBER_ID.",
      );
    }

    this.accessToken = accessToken;
    this.phoneNumberId = phoneNumberId;
    this.appSecret = appSecret;
    this.graphVersion = options.graphVersion ?? META_GRAPH_VERSION;
  }

  async send(message: WhatsAppOutbound): Promise<WhatsAppSendResult> {
    const url = `${GRAPH_HOST}/${this.graphVersion}/${this.phoneNumberId}/messages`;

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          // Token no header, jamais em query string (?access_token=) — não vaza em log.
          Authorization: `Bearer ${this.accessToken}`,
        },
        body: JSON.stringify(buildPayload(message)),
      });

      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new WhatsAppError(`Meta HTTP ${res.status}: ${detail.slice(0, 300)}`);
      }

      const json = (await res.json()) as MetaSendResponse;
      const messageId = json.messages?.[0]?.id;

      // Sem wamid o envio é inauditável: não dá para casar status nem resposta.
      if (!messageId) {
        throw new WhatsAppError("Meta aceitou a chamada mas não devolveu wamid.");
      }

      return { messageId };
    } catch (error) {
      if (error instanceof WhatsAppError) throw error;
      throw new WhatsAppError("Falha ao enviar mensagem pelo WhatsApp.", { cause: error });
    }
  }

  async parseInbound(input: {
    rawBody: string;
    signature: string | null;
  }): Promise<WhatsAppInbound> {
    return new MetaWebhookVerifier(this.appSecret).parseInbound(input);
  }
}

/**
 * Só a metade de ENTRADA do canal.
 *
 * Existe porque o webhook não sabe de quem é a mensagem antes de verificá-la:
 * ele precisa do app secret, que é **global** (todas as WABAs dos clientes
 * entregam na mesma URL com a mesma assinatura), e não das credenciais de
 * envio, que são por clínica. Construir o adapter completo ali exigiria um
 * token de envio que naquele momento ninguém sabe qual é.
 */
export class MetaWebhookVerifier implements WhatsAppInboundVerifier {
  constructor(private readonly appSecret: string) {}

  async parseInbound(input: {
    rawBody: string;
    signature: string | null;
  }): Promise<WhatsAppInbound> {
    if (!this.appSecret) {
      throw new WhatsAppError("WHATSAPP_APP_SECRET ausente: webhook não pode ser verificado.");
    }
    if (!verifySignature(input.rawBody, input.signature, this.appSecret)) {
      throw new WhatsAppError("Assinatura X-Hub-Signature-256 inválida.");
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(input.rawBody);
    } catch (error) {
      throw new WhatsAppError("Corpo do webhook não é JSON.", { cause: error });
    }

    return normalizeInbound(parsed);
  }
}

/**
 * HMAC-SHA256 do corpo cru contra o app secret.
 *
 * Comparação em tempo constante: `===` em string vaza, por tempo de resposta,
 * quantos bytes iniciais o atacante acertou.
 */
export function verifySignature(
  rawBody: string,
  signature: string | null,
  appSecret: string,
): boolean {
  if (!signature) return false;

  const expected = `sha256=${createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex")}`;

  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  // timingSafeEqual exige mesmo tamanho — comprimento diferente já é inválido.
  if (a.length !== b.length) return false;

  return timingSafeEqual(a, b);
}

/**
 * Envelope da Meta → forma do domínio.
 *
 * Só mensagens de **texto** viram `messages`: áudio, imagem e figurinha não têm
 * intenção que o fluxo saiba ler, e tratá-las como texto vazio geraria
 * repergunta sem sentido. Elas caem fora e a conversa segue pelo caminho de
 * "não entendi", que é o comportamento correto.
 */
export function normalizeInbound(payload: unknown): WhatsAppInbound {
  const envelope = MetaWebhookPayloadSchema.parse(payload);

  const messages: WhatsAppInbound["messages"] = [];
  const statuses: WhatsAppInbound["statuses"] = [];

  for (const entry of envelope.entry ?? []) {
    for (const change of entry.changes ?? []) {
      // Número da clínica que recebeu — a chave de roteamento por tenant.
      const businessPhoneNumberId = change.value?.metadata?.phone_number_id ?? null;

      for (const message of change.value?.messages ?? []) {
        if (message.type && message.type !== "text") continue;
        if (!message.text?.body) continue;

        messages.push({
          id: message.id,
          waId: message.from,
          businessPhoneNumberId,
          text: message.text.body,
          contextId: message.context?.id ?? null,
          // A Meta manda epoch em SEGUNDOS, como string.
          timestamp: new Date(Number(message.timestamp ?? 0) * 1000),
        });
      }

      for (const status of change.value?.statuses ?? []) {
        statuses.push({
          id: status.id,
          status: status.status,
          recipientId: status.recipient_id ?? null,
        });
      }
    }
  }

  return WhatsAppInboundSchema.parse({ messages, statuses });
}

function buildPayload(message: WhatsAppOutbound): Record<string, unknown> {
  const to = toMetaRecipient(message.to);

  if (message.kind === "template") {
    return {
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: {
        name: message.templateName,
        language: { code: message.languageCode },
        components: message.params.length
          ? [
              {
                type: "body",
                parameters: message.params.map((text) => ({ type: "text", text })),
              },
            ]
          : [],
      },
    };
  }

  return {
    messaging_product: "whatsapp",
    to,
    type: "text",
    text: { preview_url: false, body: message.body },
  };
}
