import "server-only";
import type {
  IntentPort,
  ReminderQueuePort,
  WhatsAppConnectionPort,
  WhatsAppCredentialsPort,
  WhatsAppInboundVerifier,
  WhatsAppPort,
} from "@repo/core";
import {
  DeepSeekIntentAdapter,
  DirectReminderQueueAdapter,
  MetaWebhookVerifier,
  MetaWhatsAppAdapter,
  NoWhatsAppCredentialsAdapter,
  NoopWhatsAppAdapter,
  QStashReminderQueueAdapter,
  StaticWhatsAppCredentialsAdapter,
  StubIntentAdapter,
  StubWhatsAppConnectionAdapter,
} from "@repo/core/adapters";
import { internalWorkerSecret } from "@/lib/scribe-services";

/**
 * Composition root do lembrete por WhatsApp.
 *
 * Espelha `lib/scribe-services.ts`: provedor real quando a env existe, dublê de
 * desenvolvimento quando falta — o fluxo inteiro roda em qualquer máquina e
 * "liga" a produção só preenchendo as variáveis.
 *
 * Em produção a ausência é erro, não silêncio: um lembrete que não sai porque
 * a env sumiu é pior do que um deploy que falha, porque ninguém percebe.
 */

const isProd = process.env.NODE_ENV === "production";

export const whatsappProviders = {
  meta: !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
  intent: !!process.env.DEEPSEEK_API_KEY,
};

/**
 * Feature flag — padrão **desligado**.
 *
 * Invertido em relação a `lib/features.ts` (que é padrão-ligado) de propósito:
 * as outras flags escondem UI, esta dispara mensagem paga para o celular de um
 * paciente real. O modo seguro é não enviar.
 */
export const whatsappRemindersEnabled =
  process.env.NEXT_PUBLIC_FEATURE_WHATSAPP_REMINDERS === "1";

/**
 * Resolve a credencial da clínica.
 *
 * Hoje só existe a fonte de desenvolvimento (mapa em memória vindo de env).
 * A fonte de produção depende do mecanismo de custódia do segredo, que é
 * decisão pendente do Yan — por isso, em produção, ninguém resolve nada e
 * todas as clínicas usam o número único. É o modo seguro: cair no fallback é
 * pior do que mandar mensagem com credencial mal guardada.
 */
function buildCredentials(): WhatsAppCredentialsPort {
  if (isProd) return new NoWhatsAppCredentialsAdapter();

  const raw = process.env.WHATSAPP_TENANT_CREDENTIALS;
  if (!raw) return new NoWhatsAppCredentialsAdapter();

  try {
    return new StaticWhatsAppCredentialsAdapter(JSON.parse(raw));
  } catch (error) {
    console.error("[whatsapp] WHATSAPP_TENANT_CREDENTIALS inválido, ignorando:", error);
    return new NoWhatsAppCredentialsAdapter();
  }
}

/** Credencial global da Zyma (Fase 2.1) — o fallback de quem não conectou. */
function buildGlobal(): WhatsAppPort {
  if (whatsappProviders.meta) return new MetaWhatsAppAdapter();

  if (isProd) {
    throw new Error(
      "WhatsApp não configurado em produção (WHATSAPP_TOKEN/WHATSAPP_PHONE_NUMBER_ID).",
    );
  }

  return new NoopWhatsAppAdapter();
}

/**
 * Canal de ENVIO da clínica.
 *
 * Ordem: conta própria da clínica → número único da Zyma → Noop (dev).
 * Falha ao resolver a credencial **não** derruba o disparo: registra e cai no
 * fallback. Uma clínica com conexão quebrada deixando de receber lembrete é
 * ruim; deixar as outras sem lembrete por causa dela seria pior.
 */
export async function buildWhatsAppFor(tenantId: string): Promise<WhatsAppPort> {
  let credentials = null;
  try {
    credentials = await buildCredentials().resolve(tenantId);
  } catch (error) {
    console.error(`[whatsapp] falha ao resolver credencial de ${tenantId}:`, error);
  }

  if (!credentials) return buildGlobal();

  return new MetaWhatsAppAdapter({
    accessToken: credentials.accessToken,
    phoneNumberId: credentials.phoneNumberId,
    // Global de propósito: a assinatura do webhook é do APP, não da clínica.
    appSecret: process.env.WHATSAPP_APP_SECRET,
    graphVersion: credentials.graphVersion,
  });
}

/**
 * Metade de ENTRADA. Sem tenant por definição: o webhook precisa verificar a
 * assinatura antes de descobrir de quem é a mensagem.
 */
export function buildWhatsAppVerifier(): WhatsAppInboundVerifier {
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  if (appSecret) return new MetaWebhookVerifier(appSecret);

  if (isProd) {
    throw new Error("WhatsApp não configurado em produção (WHATSAPP_APP_SECRET).");
  }

  // O Noop recusa qualquer payload — sem segredo não há o que verificar.
  return new NoopWhatsAppAdapter();
}

export function buildIntent(): IntentPort {
  if (whatsappProviders.intent) return new DeepSeekIntentAdapter();

  if (isProd) {
    throw new Error("Extração de intenção não configurada em produção (DEEPSEEK_API_KEY).");
  }

  return new StubIntentAdapter();
}

/**
 * Provedor da conexão da clínica.
 *
 * Só existe o stub: escolher entre BSP e Meta direto é decisão comercial em
 * aberto. O stub roda o fluxo inteiro (tela → conexão gravada → roteamento →
 * envio pela conta da clínica) sem contrato nenhum.
 */
export function buildConnection(): WhatsAppConnectionPort {
  return new StubWhatsAppConnectionAdapter();
}

const appUrl = () => process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

/**
 * Fila dos disparos. URL de worker **própria**, separada da do scribe: o QStash
 * assina a request contra a URL de destino, então reaproveitar a mesma faria o
 * receiver de um recusar a assinatura do outro — e 401 é retentável neste repo,
 * o que viraria um laço de retry silencioso até a DLQ.
 */
export function buildReminderQueue(): ReminderQueuePort {
  const workerUrl = `${appUrl()}/api/worker/whatsapp`;

  if (process.env.QSTASH_TOKEN) {
    return new QStashReminderQueueAdapter({ token: process.env.QSTASH_TOKEN, workerUrl });
  }

  if (isProd) {
    throw new Error("Fila não configurada em produção (QSTASH_TOKEN).");
  }

  return new DirectReminderQueueAdapter({ workerUrl, internalSecret: internalWorkerSecret() });
}
