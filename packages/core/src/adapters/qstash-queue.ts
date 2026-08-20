import type { ClinicalExportJobPayload, ImportJob, ReminderJob, ScribeJob } from "@repo/contracts";
import type { QueuePort } from "../ports/queue";
import { QueueError } from "../errors";

/** URLs absolutas dos workers — uma por tipo de job. */
export interface QueueUrls {
  /** Worker do scribe (ex.: https://app.zyma/api/worker/scribe). */
  workerUrl: string;
  /** Worker do export clínico (Épico 23). */
  exportWorkerUrl: string;
  /** Worker de disparo de lembretes de WhatsApp (Fase 2). */
  reminderWorkerUrl: string;
  /** Worker de extração do prontuário importado (Sprint 2, 2.2). */
  importWorkerUrl: string;
}

/**
 * QueuePort via QStash (Upstash) — publica o job por REST; o QStash entrega
 * (com retry) no endpoint do worker e assina a request (verificada lá).
 * Sem dependência de SDK: é um POST simples.
 */
export class QStashQueueAdapter implements QueuePort {
  constructor(private readonly config: QueueUrls & { token: string }) {}

  async enqueueScribeJob(job: ScribeJob): Promise<void> {
    await this.publish(this.config.workerUrl, job);
  }

  async enqueueExportJob(job: ClinicalExportJobPayload): Promise<void> {
    await this.publish(this.config.exportWorkerUrl, job);
  }

  async enqueueReminderJob(job: ReminderJob): Promise<void> {
    await this.publish(this.config.reminderWorkerUrl, job);
  }

  async enqueueImportExtractionJob(job: ImportJob): Promise<void> {
    await this.publish(this.config.importWorkerUrl, job);
  }

  private async publish(target: string, body: unknown): Promise<void> {
    const res = await fetch(`https://qstash.upstash.io/v2/publish/${target}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.config.token}`,
        "Content-Type": "application/json",
        "Upstash-Retries": "3",
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      // ☠️ Corpo do provedor fora da mensagem (B373). Este site é o de FORMA
      // pior do lote: o corpo entrava INTEIRO, sem nem o `slice(0, 300)` dos
      // outros. O payload publicado é de ids (tenant, sessão, rascunho) e não
      // prosa clínica, então a severidade é menor que a do `gemini-llm.ts` — mas
      // "menor" não é "nenhuma", e a forma não se defende sozinha.
      throw new QueueError(`QStash publish falhou: HTTP ${res.status}.`);
    }
  }
}

/**
 * Fallback de desenvolvimento (sem QSTASH_TOKEN): entrega o job direto no
 * worker via HTTP com um segredo interno — NUNCA usar em produção (o worker
 * recusa o segredo quando NODE_ENV=production).
 */
export class DirectQueueAdapter implements QueuePort {
  constructor(private readonly config: QueueUrls & { internalSecret: string }) {}

  async enqueueScribeJob(job: ScribeJob): Promise<void> {
    this.dispatch(this.config.workerUrl, job);
  }

  async enqueueExportJob(job: ClinicalExportJobPayload): Promise<void> {
    this.dispatch(this.config.exportWorkerUrl, job);
  }

  async enqueueReminderJob(job: ReminderJob): Promise<void> {
    this.dispatch(this.config.reminderWorkerUrl, job);
  }

  async enqueueImportExtractionJob(job: ImportJob): Promise<void> {
    this.dispatch(this.config.importWorkerUrl, job);
  }

  private dispatch(target: string, body: unknown): void {
    // Fire-and-forget: não bloqueia a request do usuário esperando o pipeline.
    void fetch(target, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-zyma-internal": this.config.internalSecret,
      },
      body: JSON.stringify(body),
    }).catch((e) => console.error("[queue:direct] entrega falhou:", e));
  }
}
