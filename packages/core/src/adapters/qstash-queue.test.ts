import { afterEach, describe, expect, it, vi } from "vitest";
import { QueueError } from "../errors";
import { QStashQueueAdapter } from "./qstash-queue";

/**
 * ☠️ A TRAVA DO B373 NO QSTASH — sprint 4 da SPEC-PRE-PENTEST.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE ARQUIVO NASCEU AGORA
 *
 * O `qstash-queue.ts` não tinha teste nenhum, e foi o site de **forma pior** do
 * lote: enquanto os outros três embutiam `detail.slice(0, 300)`, aqui o corpo da
 * resposta entrava **INTEIRO**, sem corte.
 *
 * ⚠️ Ele também não estava na lista de endereços que abriu o sprint. Quem o
 * encontrou foi o `grep` pela FORMA (`await res.text()`), não a leitura da
 * lista — que é a lição que esta base já registrou duas vezes: **lista de
 * endereços é PISTA, nunca INVENTÁRIO**.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * A SEVERIDADE HONESTA, PARA NINGUÉM LER DEMAIS NESTE ARQUIVO
 *
 * O payload publicado aqui é de **ids** (`tenantId`, `sessionId`, `draftId`,
 * `audioKey`) — não prosa clínica. Um eco do payload pelo QStash não devolveria
 * ditado de consulta como o do Gemini devolve. A severidade é menor que a do
 * `gemini-llm.ts`, e dizer o contrário seria inflar o achado.
 *
 * O que justifica a trava mesmo assim: `audioKey` é caminho de objeto no S3, e
 * a forma "corpo inteiro na mensagem" não se defende sozinha — ela vira o
 * defeito grave no dia em que alguém publicar um payload mais rico por aqui.
 */

const config = {
  token: "qstash-token",
  workerUrl: "https://app.zyma/api/worker/scribe",
  exportWorkerUrl: "https://app.zyma/api/worker/export",
  reminderWorkerUrl: "https://app.zyma/api/worker/reminder",
  importWorkerUrl: "https://app.zyma/api/worker/import",
};

const job = {
  tenantId: "org_1",
  sessionId: "s1",
  draftId: "d1",
  audioKey: "tmp-audio/org_1/s1/1786000000000.webm",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("QStashQueueAdapter", () => {
  it("publica no worker certo, com o token no header @spec:AC-4.1 @spec:AC-4.2", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown, init?: RequestInit) => {
        calls.push({ url: String(url), init: init! });
        return { ok: true, status: 200, text: async () => "" };
      }),
    );

    await new QStashQueueAdapter(config).enqueueScribeJob(job);

    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toContain(config.workerUrl);
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${config.token}`);
    // O token vai no header e NUNCA na URL, que vaza em log de proxy.
    expect(calls[0]!.url).not.toContain(config.token);
  });

  /**
   * O caso do B373. O corpo abaixo cita o payload publicado — é o formato de
   * erro de validação que um gateway devolve quando recusa o body.
   */
  it("o corpo do erro do provedor NÃO entra na mensagem @spec:AC-4.1 @spec:AC-4.2", async () => {
    const corpoQueEcoaOPayload = JSON.stringify({
      error: `invalid destination for body {"tenantId":"org_1","audioKey":"${job.audioKey}"}`,
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 412, text: async () => corpoQueEcoaOPayload })),
    );

    const erro = (await new QStashQueueAdapter(config)
      .enqueueScribeJob(job)
      .catch((e: unknown) => e)) as QueueError;

    expect(erro).toBeInstanceOf(QueueError);
    // O status fica: é o que diz ONDE olhar.
    expect(erro.message).toContain("412");
    // O corpo, não — nem o pedaço que parece inofensivo.
    expect(erro.message).not.toContain("tmp-audio");
    expect(erro.message).not.toContain("org_1");
    expect(erro.message).not.toContain("invalid destination");
    // Nem por dentro: o Sentry serializa a cadeia de `cause`.
    expect(JSON.stringify(erro.cause ?? null)).not.toContain("tmp-audio");
  });

  it("erro do provedor não derruba o processo — vira QueueError tipado @spec:AC-4.1 @spec:AC-4.2", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 500, text: async () => "upstream down" })),
    );

    // ⚠️ Job de IMPORTAÇÃO, não o do scribe: os payloads são diferentes e o
    // `tsc` é quem pega isso — o vitest passava com o job errado.
    await expect(
      new QStashQueueAdapter(config).enqueueImportExtractionJob({
        tenantId: "org_1",
        importedRecordId: "imp1",
      }),
    ).rejects.toThrow(QueueError);
  });
});
