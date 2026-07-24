import "server-only";
import type { IntentPort, QueuePort, WhatsAppPort } from "@repo/core";
import {
  DeepSeekIntentAdapter,
  MetaWhatsAppAdapter,
  NoopWhatsAppAdapter,
  StubIntentAdapter,
} from "@repo/core/adapters";
import { buildQueue } from "@/lib/scribe-services";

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

export function buildWhatsApp(): WhatsAppPort {
  if (whatsappProviders.meta) return new MetaWhatsAppAdapter();

  if (isProd) {
    throw new Error(
      "WhatsApp não configurado em produção (WHATSAPP_TOKEN/WHATSAPP_PHONE_NUMBER_ID).",
    );
  }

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
 * Fila dos disparos — a MESMA do scribe/export (Épico 23 unificou os workers
 * num QueuePort só). O `buildQueue` já resolve QStash vs despacho direto de dev
 * e conhece a `reminderWorkerUrl` (= /api/worker/whatsapp). Só usamos o método
 * `enqueueReminderJob` que o fold acrescentou.
 */
export function buildReminderQueue(): QueuePort {
  return buildQueue();
}
