import type { ClinicalExportJobPayload, ImportJob, ReminderJob, ScribeJob } from "@repo/contracts";

/**
 * QueuePort — processamento assíncrono pesado (o scribe roda em worker, não
 * na request; arquitetura §5). Implementação real: QStash (Upstash) publicando
 * para /api/worker/*; em dev sem QSTASH_TOKEN, despacho HTTP direto.
 */
export interface QueuePort {
  enqueueScribeJob(job: ScribeJob): Promise<void>;
  /**
   * Export do prontuário da clínica inteira (Épico 23). Vai para a fila pelo
   * mesmo motivo do scribe: centenas de pacientes e centenas de PDFs não cabem
   * no tempo de uma request.
   */
  enqueueExportJob(job: ClinicalExportJobPayload): Promise<void>;
  /**
   * Disparo de UM lembrete de WhatsApp (Fase 2). O sweeper varre a agenda e
   * enfileira um job por consulta; o worker envia o template pela conta certa.
   */
  enqueueReminderJob(job: ReminderJob): Promise<void>;
  /**
   * Extração por IA de um prontuário importado (SPEC-WEB-SITE Sprint 2, 2.2).
   * Vai para a fila pelo mesmo motivo do scribe: OCR + estruturação por visão de
   * N páginas não cabe no tempo de uma request. O payload só carrega IDs — o
   * worker relê `fileKey`/`mimeType`/`pageCount` do registro sob RLS.
   */
  enqueueImportExtractionJob(job: ImportJob): Promise<void>;
}
