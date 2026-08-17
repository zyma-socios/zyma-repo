import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AI_QUOTA_ERROR } from "@repo/contracts";

/**
 * ☠️ O DEFEITO-TÍTULO DA D78, NO PIOR LUGAR POSSÍVEL — e o primeiro teste que o
 * `recorder.tsx` tem.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ESTAVA ACONTECENDO
 *
 * `finalizeRecording` devolve `AI_QUOTA_ERROR` quando a franquia estourou, e o
 * `recorder.tsx` fazia `toast.error(done.error)` — cru. O médico gravava a
 * consulta INTEIRA com o paciente na sala, apertava encerrar, e recebia um toast
 * escrito `franquia_ia_esgotada`.
 *
 * ⚠️ POR QUE ESTE É O PIOR DOS CINCO PONTOS. Nos outros a franquia barra POR
 * ANTECIPAÇÃO, antes de gravar: a pessoa perde a OPÇÃO. Aqui ela perde o TRABALHO,
 * e só descobre no fim. É o momento em que a mensagem mais importa, e era o único
 * em que ela era um código de sistema.
 *
 * ⚠️ E o sprint passou por aqui sem ver: a lista de pontos a consertar tinha três
 * endereços, e nenhum era este. `git status` mostrava `recorder.tsx` intocado.
 * Prova por lista herdada não é prova.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ESTE ARQUIVO AFIRMA
 *
 * • o toast NÃO contém o código cru (a constante vem de `@repo/contracts`, nunca
 *   escrita à mão — se ela mudar, a trava acompanha);
 * • ele diz os FATOS: que acabou, QUANDO volta, que **esta gravação não vira
 *   rascunho**, e que o caminho é o registro manual;
 * • a saída é OFERECIDA, não só informada — a tela troca para a superfície com o
 *   botão do registro manual, em vez de deixar o médico num gravador que não serve
 *   mais para nada;
 * • e o helper NÃO engole os outros erros de upload, que é o espelho da correção.
 *
 * ⚠️ NADA aqui afirma a redação inteira: a copy fica livre para melhorar. O que
 * está travado é a ausência do código e a presença dos fatos.
 */

const dublê = vi.hoisted(() => ({
  finalizeRecording: vi.fn(),
  getAudioUploadUrl: vi.fn(async () => ({
    ok: true as const,
    data: { url: "https://bucket.local/put", key: "tmp-audio/t1/s1/1.webm" },
  })),
  startManualEntry: vi.fn(async () => ({ ok: true as const })),
  toastWarning: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("qrcode", () => ({ default: { toDataURL: async () => "data:image/png;base64,x" } }));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: dublê.toastError, warning: dublê.toastWarning },
}));
vi.mock("@/lib/actions/scribe", () => ({
  chooseCapture: vi.fn(),
  createPairingToken: vi.fn(async () => ({ ok: true, data: { token: "t" } })),
  discardSession: vi.fn(),
  reopenMethodChoice: vi.fn(),
  retryProcessing: vi.fn(),
  startManualEntry: dublê.startManualEntry,
  finalizeRecording: dublê.finalizeRecording,
  getAudioUploadUrl: dublê.getAudioUploadUrl,
}));

import { SessionClient } from "./session-client";
import { aiQuotaResetLabel } from "@/lib/ai-quota-notice";

/**
 * O `Recorder` real depende de `getUserMedia`, `MediaRecorder`, `AudioContext` e
 * `canvas` — nada disso existe em jsdom. Os dublês são o MÍNIMO para o botão
 * "Encerrar" existir e o `finish()` rodar: é esse caminho que o teste exerce.
 */
class MediaRecorderFalso {
  static isTypeSupported() {
    return true;
  }
  state = "recording";
  mimeType = "audio/webm";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  start() {}
  pause() {}
  resume() {}
  stop() {
    this.state = "inactive";
    // Um chunk com conteúdo: `blob.size === 0` tem ramo próprio no recorder.
    this.ondataavailable?.({ data: new Blob(["audio"], { type: "audio/webm" }) });
    this.onstop?.();
  }
}

function prepararAmbienteDeGravacao() {
  Object.defineProperty(globalThis.navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: async () => ({
        getTracks: () => [{ stop: () => {} }],
      }),
    },
  });
  globalThis.MediaRecorder = MediaRecorderFalso as unknown as typeof MediaRecorder;
  globalThis.AudioContext = class {
    state = "running";
    async resume() {}
    async close() {}
    createMediaStreamSource() {
      return { connect: () => {} };
    }
    createAnalyser() {
      return {
        fftSize: 128,
        frequencyBinCount: 64,
        connect: () => {},
        getByteFrequencyData: () => {},
        getByteTimeDomainData: () => {},
      };
    }
  } as unknown as typeof AudioContext;
  // Sem no-op aqui o `drawWave` reagenda para sempre e o teste roda um laço de
  // animação em jsdom durante as asserções.
  globalThis.requestAnimationFrame = (() => 0) as unknown as typeof requestAnimationFrame;
  globalThis.cancelAnimationFrame = (() => {}) as unknown as typeof cancelAnimationFrame;
  globalThis.fetch = vi.fn(async () => new Response(null, { status: 200 }));
  // O stream SSE do pai — o assunto aqui é o recorder, não o stream.
  globalThis.EventSource = class {
    onmessage: ((e: { data: string }) => void) | null = null;
    close() {}
  } as unknown as typeof EventSource;
  HTMLCanvasElement.prototype.getContext = (() => ({
    fillStyle: "",
    clearRect: () => {},
    beginPath: () => {},
    roundRect: () => {},
    fill: () => {},
    moveTo: () => {},
    lineTo: () => {},
    stroke: () => {},
    scale: () => {},
  })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
}

/** Monta a sessão já gravando neste aparelho e clica em "Encerrar". */
async function gravarEEncerrar() {
  render(
    <SessionClient
      sessionId="sess_1"
      patientName="Ana"
      initialState="CAPTURANDO"
      captureMethod="COMPUTADOR"
      isPairedDevice={false}
      canStart
      // Com folga: no render havia crédito. A franquia estoura DURANTE a consulta.
      aiQuota={{ used: 10, limit: 50, exhausted: false }}
      isAdmin={false}
    />,
  );

  // O recorder pede permissão num efeito assíncrono antes de mostrar os controles.
  await act(async () => {
    await Promise.resolve();
  });

  // "pronto" → "gravando": é o clique que instancia o MediaRecorder.
  const comecar = await screen.findByRole("button", { name: /começar a gravar/i });
  await act(async () => {
    comecar.click();
  });

  const encerrar = await screen.findByRole("button", { name: /encerrar/i });
  await act(async () => {
    encerrar.click();
  });
}

function textoDaTela(): string {
  return (document.body.textContent ?? "").replace(/\s+/g, " ");
}

beforeEach(() => {
  dublê.finalizeRecording.mockReset();
  dublê.startManualEntry.mockClear();
  dublê.toastWarning.mockClear();
  dublê.toastError.mockClear();
  prepararAmbienteDeGravacao();
});

describe("franquia estourou ao ENCERRAR a gravação", () => {
  /** ☠️ A trava do defeito: o código cru chegando ao médico. */
  it("o aviso não contém o código cru, e diz os fatos", async () => {
    dublê.finalizeRecording.mockResolvedValue({ ok: false, error: AI_QUOTA_ERROR });

    await gravarEEncerrar();

    expect(dublê.toastWarning, "nada foi dito ao médico").toHaveBeenCalledTimes(1);
    const msg = String(dublê.toastWarning.mock.calls[0]?.[0] ?? "");

    expect(msg, "`franquia_ia_esgotada` na cara do médico").not.toContain(AI_QUOTA_ERROR);
    expect(msg, "não diz que a franquia acabou").toMatch(/franquia.*acabou|acabou.*franquia/i);
    expect(msg, "não diz quando volta").toContain(aiQuotaResetLabel());
    expect(msg, "não diz que ESTA gravação não vira rascunho").toMatch(
      /esta gravação não (vai ser|será) transcrita/i,
    );
    expect(msg, "não aponta o caminho manual").toMatch(/manual/i);
    // ⚠️ E sai por AVISO, não por erro: limite de plano é feature (D78).
    expect(dublê.toastError, "saiu pelo canal de erro").not.toHaveBeenCalled();
  });

  /**
   * ⚠️ NÃO PROMETE O QUE NÃO EXISTE. O áudio é efêmero (D79) e não há retry
   * manual do médico sobre a gravação. Uma frase que sugira "guardamos para
   * depois" seria pior que o código cru — o médico esperaria por algo que não vem.
   */
  it("não sugere que a gravação ficou guardada para depois", async () => {
    dublê.finalizeRecording.mockResolvedValue({ ok: false, error: AI_QUOTA_ERROR });

    await gravarEEncerrar();

    const msg = String(dublê.toastWarning.mock.calls[0]?.[0] ?? "");
    expect(msg).not.toMatch(/guardad|salv|assim que a franquia|quando voltar.*process/i);
  });

  /**
   * ☠️ A SAÍDA É OFERECIDA, NÃO SÓ INFORMADA — mesmo princípio do critério 9. Um
   * toast passa em 4 segundos e deixa o médico numa tela de gravação que não serve
   * mais; a superfície com o botão fica.
   */
  it("a tela troca para a superfície com o botão do registro manual", async () => {
    dublê.finalizeRecording.mockResolvedValue({ ok: false, error: AI_QUOTA_ERROR });

    await gravarEEncerrar();

    expect(
      screen.getByRole("button", { name: /registrar o prontuário manualmente/i }),
    ).toBeEnabled();
    // O gravador saiu de cena: "Encerrar" não pode continuar clicável.
    expect(screen.queryByRole("button", { name: /encerrar/i }), "ficou no gravador").toBeNull();
    expect(textoDaTela()).toContain(aiQuotaResetLabel());
  });

  it("o botão leva ao registro manual de verdade", async () => {
    dublê.finalizeRecording.mockResolvedValue({ ok: false, error: AI_QUOTA_ERROR });
    await gravarEEncerrar();

    await act(async () => {
      screen.getByRole("button", { name: /registrar o prontuário manualmente/i }).click();
    });

    expect(dublê.startManualEntry).toHaveBeenCalledWith({ sessionId: "sess_1" });
  });

  /**
   * ⚠️ O ESPELHO. Só a franquia é traduzida: qualquer outra recusa do
   * `finalizeRecording` chega INTEIRA e pelo canal de erro, e o médico continua no
   * gravador — porque nesses casos encerrar de novo pode funcionar.
   */
  it("outro erro do finalizeRecording passa inteiro e mantém o gravador", async () => {
    dublê.finalizeRecording.mockResolvedValue({
      ok: false,
      error: "Esta consulta já tem um rascunho.",
    });

    await gravarEEncerrar();

    expect(dublê.toastError).toHaveBeenCalledWith("Esta consulta já tem um rascunho.");
    expect(dublê.toastWarning, "erro de verdade rebaixado a aviso").not.toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: /registrar o prontuário manualmente/i }),
      "trocou a tela por uma falha que pode ser retentada",
    ).toBeNull();
  });
});
