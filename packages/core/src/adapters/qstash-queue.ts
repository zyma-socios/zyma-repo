import type { ReminderJob, ScribeJob } from "@repo/contracts";
import type { QueuePort, ReminderQueuePort } from "../ports/queue";
import { QueueError } from "../errors";

/**
 * QueuePort via QStash (Upstash) — publica o job por REST; o QStash entrega
 * (com retry) no endpoint do worker e assina a request (verificada lá).
 * Sem dependência de SDK: é um POST simples.
 */
export class QStashQueueAdapter implements QueuePort {
  constructor(
    private readonly config: {
      token: string;
      /** URL pública absoluta do worker (ex.: https://app.zyma/api/worker/scribe). */
      workerUrl: string;
    },
  ) {}

  async enqueueScribeJob(job: ScribeJob): Promise<void> {
    const res = await fetch(
      `https://qstash.upstash.io/v2/publish/${this.config.workerUrl}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.config.token}`,
          "Content-Type": "application/json",
          "Upstash-Retries": "3",
        },
        body: JSON.stringify(job),
      },
    );
    if (!res.ok) {
      throw new QueueError(`QStash publish falhou: ${res.status} ${await res.text()}`);
    }
  }
}

/**
 * Fallback de desenvolvimento (sem QSTASH_TOKEN): entrega o job direto no
 * worker via HTTP com um segredo interno — NUNCA usar em produção (o worker
 * recusa o segredo quando NODE_ENV=production).
 */
export class DirectQueueAdapter implements QueuePort {
  constructor(
    private readonly config: { workerUrl: string; internalSecret: string },
  ) {}

  async enqueueScribeJob(job: ScribeJob): Promise<void> {
    // Fire-and-forget: não bloqueia a request do usuário esperando o pipeline.
    void fetch(this.config.workerUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-zyma-internal": this.config.internalSecret,
      },
      body: JSON.stringify(job),
    }).catch((e) => console.error("[queue:direct] entrega falhou:", e));
  }
}

/**
 * Lembretes via QStash. Um job por disparo — o retry, o backoff e a DLQ
 * passam a ser por mensagem, e uma clínica com problema não trava a varredura
 * das outras.
 */
export class QStashReminderQueueAdapter implements ReminderQueuePort {
  constructor(
    private readonly config: {
      token: string;
      /** URL pública absoluta do worker de lembretes. */
      workerUrl: string;
    },
  ) {}

  async enqueueReminderJob(job: ReminderJob): Promise<void> {
    const res = await fetch(`https://qstash.upstash.io/v2/publish/${this.config.workerUrl}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.config.token}`,
        "Content-Type": "application/json",
        "Upstash-Retries": "3",
        // Segunda barreira contra envio duplo, além do sentLeads no banco: se
        // a varredura rodar duas vezes na mesma janela, o QStash descarta.
        "Upstash-Deduplication-Id": `reminder:${job.appointmentId}:${job.leadHours}`,
      },
      body: JSON.stringify(job),
    });

    if (!res.ok) {
      throw new QueueError(`QStash publish falhou: ${res.status} ${await res.text()}`);
    }
  }
}

/** Despacho direto em dev (sem QSTASH_TOKEN). Nunca aceito em produção. */
export class DirectReminderQueueAdapter implements ReminderQueuePort {
  constructor(
    private readonly config: { workerUrl: string; internalSecret: string },
  ) {}

  async enqueueReminderJob(job: ReminderJob): Promise<void> {
    // Aguarda de propósito, ao contrário do scribe: aqui quem chama é um cron,
    // não a request de um usuário, e engolir a falha esconderia o problema.
    const res = await fetch(this.config.workerUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-zyma-internal": this.config.internalSecret,
      },
      body: JSON.stringify(job),
    });

    if (!res.ok) {
      throw new QueueError(`Despacho direto falhou: ${res.status}`);
    }
  }
}
