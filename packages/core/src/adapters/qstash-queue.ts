import type { ScribeJob } from "@repo/contracts";
import type { QueuePort } from "../ports/queue";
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
