import type { ReminderJob, ScribeJob } from "@repo/contracts";

/**
 * QueuePort — processamento assíncrono pesado (o scribe roda em worker, não
 * na request; arquitetura §5). Implementação real: QStash (Upstash) publicando
 * para /api/worker/scribe; em dev sem QSTASH_TOKEN, despacho HTTP direto.
 */
export interface QueuePort {
  enqueueScribeJob(job: ScribeJob): Promise<void>;
}

/**
 * ReminderQueuePort — um job por lembrete a disparar.
 *
 * Port próprio em vez de mais um método no QueuePort: são workers diferentes,
 * em URLs diferentes, e o QStash assina a request contra a URL de destino.
 * Misturar os dois faria o receiver de um recusar a assinatura do outro — e
 * 401 é retentável de propósito neste repo, então a falha seria um laço de
 * retry silencioso até a DLQ.
 */
export interface ReminderQueuePort {
  enqueueReminderJob(job: ReminderJob): Promise<void>;
}
