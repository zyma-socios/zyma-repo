import type { ScribeJob } from "@repo/contracts";

/**
 * QueuePort — processamento assíncrono pesado (o scribe roda em worker, não
 * na request; arquitetura §5). Implementação real: QStash (Upstash) publicando
 * para /api/worker/scribe; em dev sem QSTASH_TOKEN, despacho HTTP direto.
 */
export interface QueuePort {
  enqueueScribeJob(job: ScribeJob): Promise<void>;
}
