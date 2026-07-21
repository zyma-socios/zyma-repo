import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WhatsAppError } from "../errors";
import { NoopWhatsAppAdapter } from "./placeholder";
import {
  META_GRAPH_VERSION,
  MetaWebhookVerifier,
  MetaWhatsAppAdapter,
  normalizeInbound,
  verifySignature,
} from "./meta-whatsapp";

type CapturedCall = { url: string; headers: Record<string, string>; body: Record<string, never> };

function stubFetch(messageId: string | undefined): CapturedCall[] {
  const calls: CapturedCall[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown, init?: RequestInit) => {
      calls.push({
        url: String(url),
        headers: (init?.headers ?? {}) as Record<string, string>,
        body: JSON.parse(String(init?.body)),
      });
      return {
        ok: true,
        json: async () => ({ messages: messageId ? [{ id: messageId }] : [] }),
      };
    }),
  );
  return calls;
}

const APP_SECRET = "segredo-de-teste";
const sign = (body: string) =>
  `sha256=${createHmac("sha256", APP_SECRET).update(body, "utf8").digest("hex")}`;

const adapter = () =>
  new MetaWhatsAppAdapter({
    accessToken: "token-nao-vaza",
    phoneNumberId: "5551234",
    appSecret: APP_SECRET,
  });

/** Envelope real da Meta, reduzido ao que o adapter lê. */
const envelope = (overrides: Record<string, unknown> = {}) => ({
  object: "whatsapp_business_account",
  entry: [
    {
      id: "WABA_ID",
      changes: [
        {
          field: "messages",
          value: {
            messaging_product: "whatsapp",
            metadata: { phone_number_id: "5551234" },
            contacts: [{ profile: { name: "Fulano" }, wa_id: "5511987654321" }],
            messages: [
              {
                from: "5511987654321",
                id: "wamid.ABC",
                timestamp: "1784808000",
                type: "text",
                text: { body: "pode mudar pra quinta de manhã?" },
              },
            ],
            ...overrides,
          },
        },
      ],
    },
  ],
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("MetaWhatsAppAdapter — construção", () => {
  it("sem token/phoneNumberId → WhatsAppError", () => {
    vi.stubEnv("WHATSAPP_TOKEN", "");
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "");
    expect(() => new MetaWhatsAppAdapter()).toThrow(WhatsAppError);
  });
});

describe("send", () => {
  it("template vai no formato de components da Meta", async () => {
    const calls = stubFetch("wamid.OUT");
    const result = await adapter().send({
      kind: "template",
      to: "+5511987654321",
      templateName: "lembrete_consulta_24h",
      languageCode: "pt_BR",
      params: ["Clínica Zyma", "23/07/2026", "09:00"],
    });

    expect(result).toEqual({ messageId: "wamid.OUT" });
    expect(calls[0]?.url).toBe(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/5551234/messages`,
    );
    expect(calls[0]?.body).toMatchObject({
      messaging_product: "whatsapp",
      type: "template",
      // "+" e máscara são removidos: a Meta quer só dígitos.
      to: "5511987654321",
      template: {
        name: "lembrete_consulta_24h",
        language: { code: "pt_BR" },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: "Clínica Zyma" },
              { type: "text", text: "23/07/2026" },
              { type: "text", text: "09:00" },
            ],
          },
        ],
      },
    });
  });

  it("texto livre vai como type text, sem preview de link", async () => {
    const calls = stubFetch("wamid.OUT");
    await adapter().send({ kind: "text", to: "5511987654321", body: "quer remarcar?" });

    expect(calls[0]?.body).toMatchObject({
      type: "text",
      text: { preview_url: false, body: "quer remarcar?" },
    });
  });

  it("token viaja no header Authorization, nunca na URL", async () => {
    const calls = stubFetch("wamid.OUT");
    await adapter().send({ kind: "text", to: "5511987654321", body: "oi" });

    expect(calls[0]?.headers.Authorization).toBe("Bearer token-nao-vaza");
    expect(calls[0]?.url).not.toContain("token-nao-vaza");
    expect(calls[0]?.url).not.toContain("access_token");
  });

  it("resposta sem wamid → WhatsAppError (envio inauditável)", async () => {
    stubFetch(undefined);
    await expect(
      adapter().send({ kind: "text", to: "5511987654321", body: "oi" }),
    ).rejects.toThrow(WhatsAppError);
  });

  it("HTTP não-2xx → WhatsAppError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 400, text: async () => "131047" })),
    );
    await expect(
      adapter().send({ kind: "text", to: "5511987654321", body: "oi" }),
    ).rejects.toThrow(WhatsAppError);
  });
});

describe("verifySignature", () => {
  const body = '{"a":1}';

  it("aceita assinatura correta", () => {
    expect(verifySignature(body, sign(body), APP_SECRET)).toBe(true);
  });

  it("recusa assinatura de outro segredo", () => {
    const forged = `sha256=${createHmac("sha256", "outro").update(body).digest("hex")}`;
    expect(verifySignature(body, forged, APP_SECRET)).toBe(false);
  });

  it("recusa quando o corpo foi alterado depois de assinado", () => {
    expect(verifySignature('{"a":2}', sign(body), APP_SECRET)).toBe(false);
  });

  it("recusa assinatura ausente ou malformada", () => {
    expect(verifySignature(body, null, APP_SECRET)).toBe(false);
    expect(verifySignature(body, "", APP_SECRET)).toBe(false);
    expect(verifySignature(body, "sha256=abc", APP_SECRET)).toBe(false);
  });
});

describe("parseInbound", () => {
  it("verifica a assinatura ANTES de olhar o conteúdo", async () => {
    const raw = JSON.stringify(envelope());
    await expect(adapter().parseInbound({ rawBody: raw, signature: "sha256=erra" })).rejects.toThrow(
      WhatsAppError,
    );
  });

  it("normaliza a mensagem de texto do envelope real", async () => {
    const raw = JSON.stringify(envelope());
    const inbound = await adapter().parseInbound({ rawBody: raw, signature: sign(raw) });

    expect(inbound.messages).toHaveLength(1);
    expect(inbound.messages[0]).toMatchObject({
      id: "wamid.ABC",
      waId: "5511987654321",
      text: "pode mudar pra quinta de manhã?",
      contextId: null,
    });
    // A Meta manda epoch em SEGUNDOS: 1784808000 → 12:00Z, que é 09:00 em SP.
    expect(inbound.messages[0]?.timestamp.toISOString()).toBe("2026-07-23T12:00:00.000Z");
  });

  it("corpo que não é JSON → WhatsAppError", async () => {
    const raw = "não é json";
    await expect(adapter().parseInbound({ rawBody: raw, signature: sign(raw) })).rejects.toThrow(
      WhatsAppError,
    );
  });
});

describe("normalizeInbound", () => {
  it("preserva o context.id de uma resposta citada", () => {
    const payload = envelope({
      messages: [
        {
          from: "5511987654321",
          id: "wamid.REPLY",
          timestamp: "1784808000",
          type: "text",
          text: { body: "sim" },
          context: { id: "wamid.LEMBRETE" },
        },
      ],
    });
    expect(normalizeInbound(payload).messages[0]?.contextId).toBe("wamid.LEMBRETE");
  });

  it("descarta áudio/imagem — não há intenção legível ali", () => {
    const payload = envelope({
      messages: [
        { from: "5511987654321", id: "wamid.AUDIO", timestamp: "1784808000", type: "audio" },
      ],
    });
    expect(normalizeInbound(payload).messages).toHaveLength(0);
  });

  it("separa callbacks de status das mensagens", () => {
    const payload = envelope({
      messages: undefined,
      statuses: [{ id: "wamid.OUT", status: "delivered", recipient_id: "5511987654321" }],
    });
    const inbound = normalizeInbound(payload);
    expect(inbound.messages).toHaveLength(0);
    expect(inbound.statuses[0]).toEqual({
      id: "wamid.OUT",
      status: "delivered",
      recipientId: "5511987654321",
    });
  });

  it("campo desconhecido da Meta não derruba o webhook", () => {
    const payload = envelope({ campo_novo_da_meta: { qualquer: "coisa" } });
    expect(() => normalizeInbound(payload)).not.toThrow();
  });

  it("captura o phone_number_id da clínica — a chave de roteamento por tenant", () => {
    const inbound = normalizeInbound(envelope());
    expect(inbound.messages[0]?.businessPhoneNumberId).toBe("5551234");
  });

  it("envelope sem metadata devolve null em vez de quebrar", () => {
    const payload = {
      object: "whatsapp_business_account",
      entry: [
        {
          changes: [
            {
              value: {
                messages: [
                  {
                    from: "5511987654321",
                    id: "wamid.SEM_META",
                    timestamp: "1784808000",
                    type: "text",
                    text: { body: "oi" },
                  },
                ],
              },
            },
          ],
        },
      ],
    };
    expect(normalizeInbound(payload).messages[0]?.businessPhoneNumberId).toBeNull();
  });

  it("envelope vazio vira listas vazias", () => {
    expect(normalizeInbound({ object: "whatsapp_business_account" })).toEqual({
      messages: [],
      statuses: [],
    });
  });
});

describe("MetaWebhookVerifier — entrada sem credencial de envio", () => {
  it("verifica o webhook tendo APENAS o app secret", async () => {
    // É o ponto da extração: o webhook chega antes de se saber de qual clínica
    // é a mensagem, então exigir token de envio ali seria impossível de atender.
    const raw = JSON.stringify(envelope());
    const inbound = await new MetaWebhookVerifier(APP_SECRET).parseInbound({
      rawBody: raw,
      signature: sign(raw),
    });

    expect(inbound.messages[0]?.id).toBe("wamid.ABC");
  });

  it("recusa assinatura inválida", async () => {
    const raw = JSON.stringify(envelope());
    await expect(
      new MetaWebhookVerifier(APP_SECRET).parseInbound({ rawBody: raw, signature: "sha256=erra" }),
    ).rejects.toThrow(WhatsAppError);
  });

  it("sem app secret, recusa em vez de aceitar payload não verificado", async () => {
    await expect(
      new MetaWebhookVerifier("").parseInbound({ rawBody: "{}", signature: "sha256=x" }),
    ).rejects.toThrow(WhatsAppError);
  });

  it("o adapter completo continua verificando igual (delega ao verifier)", async () => {
    const raw = JSON.stringify(envelope());
    const viaAdapter = await adapter().parseInbound({ rawBody: raw, signature: sign(raw) });
    const viaVerifier = await new MetaWebhookVerifier(APP_SECRET).parseInbound({
      rawBody: raw,
      signature: sign(raw),
    });

    expect(viaAdapter).toEqual(viaVerifier);
  });
});

describe("credencial por clínica", () => {
  it("cada clínica envia pelo SEU phoneNumberId e com o SEU token", async () => {
    const calls = stubFetch("wamid.OUT");

    const clinicaA = new MetaWhatsAppAdapter({
      accessToken: "token-a",
      phoneNumberId: "1111111111",
      appSecret: APP_SECRET,
    });
    const clinicaB = new MetaWhatsAppAdapter({
      accessToken: "token-b",
      phoneNumberId: "2222222222",
      appSecret: APP_SECRET,
    });

    await clinicaA.send({ kind: "text", to: "5511987654321", body: "oi" });
    await clinicaB.send({ kind: "text", to: "5511987654321", body: "oi" });

    expect(calls[0]?.url).toContain("/1111111111/messages");
    expect(calls[1]?.url).toContain("/2222222222/messages");
    expect(calls[0]?.headers.Authorization).toBe("Bearer token-a");
    expect(calls[1]?.headers.Authorization).toBe("Bearer token-b");
  });

  it("a clínica pode fixar uma versão da Graph API diferente", async () => {
    const calls = stubFetch("wamid.OUT");
    await new MetaWhatsAppAdapter({
      accessToken: "t",
      phoneNumberId: "9",
      appSecret: APP_SECRET,
      graphVersion: "v22.0",
    }).send({ kind: "text", to: "5511987654321", body: "oi" });

    expect(calls[0]?.url).toContain("/v22.0/");
  });
});

describe("NoopWhatsAppAdapter", () => {
  it("devolve wamid sintético para o fluxo continuar sem credencial", async () => {
    const result = await new NoopWhatsAppAdapter().send({
      kind: "template",
      to: "5511987654321",
      templateName: "lembrete_consulta_24h",
      languageCode: "pt_BR",
      params: ["Clínica Zyma", "23/07/2026", "09:00"],
    });
    expect(result.messageId).toMatch(/^noop_/);
  });

  it("NUNCA aceita webhook — sem segredo não há o que verificar", async () => {
    await expect(
      new NoopWhatsAppAdapter().parseInbound({ rawBody: "{}", signature: null }),
    ).rejects.toThrow(WhatsAppError);
  });
});
