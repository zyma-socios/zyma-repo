"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { saveTranscriptAndStructure } from "@/app/consultations/actions";
import { isNextRedirect } from "../../is-next-redirect";
import styles from "../../consultations.module.css";

type Status = "idle" | "connecting" | "recording" | "processing" | "error";

// Transcrição de exemplo (PT-BR) para demonstrar o pipeline sem microfone/Deepgram.
const SAMPLE_TRANSCRIPT =
  "Doutor, estou com dor de cabeça há uns cinco dias, é tipo um aperto e piora " +
  "no fim do dia. Às vezes fico tonto quando levanto rápido. Tomo losartana para " +
  "pressão mas confesso que às vezes esqueço. Ontem medi a pressão em casa e deu " +
  "quatorze por nove. No exame de hoje a pressão está quinze por nove e meio, " +
  "ausculta cardíaca e pulmonar sem alterações.";

const DG_PARAMS = new URLSearchParams({
  model: "nova-3",
  language: "pt-BR",
  smart_format: "true",
  interim_results: "true",
}).toString();

function MicIcon() {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <line x1="12" x2="12" y1="19" y2="22" />
    </svg>
  );
}

function SquareIcon() {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="currentColor"
      stroke="none"
    >
      <rect x="5" y="5" width="14" height="14" rx="2" />
    </svg>
  );
}

export function Recorder({
  draftId,
  mode,
}: {
  draftId: string;
  mode: "AMBIENTE" | "DITADO";
}) {
  const [status, setStatus] = useState<Status>("idle");
  const [transcript, setTranscript] = useState("");
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const wsRef = useRef<WebSocket | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const finalRef = useRef("");
  const mountedRef = useRef(true);

  const cleanup = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    const ws = wsRef.current;
    if (ws) {
      // Zera os handlers antes de fechar: um close() intencional (parar ou
      // desmontar) não deve disparar o onclose de "queda de conexão".
      ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null;
      // Fecha em CONNECTING também (não só OPEN): um socket que ainda está
      // abrindo no unmount, se não abortado, conclui e vaza até o timeout.
      if (ws.readyState !== WebSocket.CLOSING && ws.readyState !== WebSocket.CLOSED) {
        ws.close();
      }
    }
    wsRef.current = null;
    recorderRef.current = null;
    streamRef.current = null;
  }, []);

  // Sair da tela gravando (Back/navegação) encerra mic + WS — senão o microfone
  // segue capturando a consulta fora da tela (scribe médico) e o WS fica aberto.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cleanup();
    };
  }, [cleanup]);

  async function start() {
    setError(null);
    setInterim("");
    // Preserva transcript de uma tentativa anterior na mesma tela (queda de
    // rede após o TTL do token): reiniciar não zera o que já foi captado.
    setStatus("connecting");

    try {
      // 1) Token efêmero do backend (a DEEPGRAM_API_KEY nunca vai ao browser).
      const tokenRes = await fetch("/api/deepgram/token", { method: "POST" });
      if (!tokenRes.ok) {
        const detail = (await tokenRes.json().catch(() => ({}))) as {
          hint?: string;
        };
        throw new Error(
          detail.hint ??
            "Falha ao obter token de transcrição. Verifique a chave Deepgram.",
        );
      }
      const { accessToken } = (await tokenRes.json()) as { accessToken: string };

      // Desmontou durante o fetch do token → aborta antes de pedir o microfone.
      if (!mountedRef.current) return;

      // 2) Microfone.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      // Desmontou durante o prompt de permissão (dura segundos): o cleanup do
      // unmount já rodou com streamRef vazio; libere o mic recém-obtido e pare.
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;

      // 3) Conexão de streaming com o Deepgram. O token efêmero é um JWT →
      // subprotocolo ['bearer', jwt] (o ['token', key] é só para API key crua).
      const ws = new WebSocket(`wss://api.deepgram.com/v1/listen?${DG_PARAMS}`, [
        "bearer",
        accessToken,
      ]);
      wsRef.current = ws;

      ws.onopen = () => {
        // Safari não suporta audio/webm — negociar (Deepgram autodetecta o container).
        const mime = ["audio/webm", "audio/mp4"].find((t) =>
          typeof MediaRecorder.isTypeSupported === "function"
            ? MediaRecorder.isTypeSupported(t)
            : false,
        );
        const recorder = new MediaRecorder(
          stream,
          mime ? { mimeType: mime } : undefined,
        );
        recorderRef.current = recorder;
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0 && ws.readyState === WebSocket.OPEN) {
            ws.send(e.data);
          }
        };
        recorder.start(250); // envia chunks a cada 250ms
        setStatus("recording");
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data as string) as {
          is_final?: boolean;
          channel?: { alternatives?: { transcript?: string }[] };
        };
        const text = msg.channel?.alternatives?.[0]?.transcript ?? "";
        if (!text) return;
        if (msg.is_final) {
          finalRef.current = `${finalRef.current} ${text}`.trim();
          setTranscript(finalRef.current);
          setInterim("");
        } else {
          setInterim(text);
        }
      };

      ws.onerror = () => {
        setError("Erro na conexão de transcrição.");
        setStatus("error");
        cleanup();
      };

      ws.onclose = () => {
        // Fechamento não solicitado (queda de rede, inatividade, fim do TTL): um
        // close normal cai aqui, não em onerror. Sem isto a UI ficaria presa em
        // "Gravando" descartando todo o áudio seguinte em silêncio. Um stop()
        // intencional zera este handler em cleanup(), então só a queda real cai aqui.
        const recorder = recorderRef.current;
        if (recorder && recorder.state !== "inactive") {
          setError("A conexão de transcrição caiu. Reinicie a gravação.");
          setStatus("error");
          cleanup();
        }
      };
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao iniciar a gravação.");
      setStatus("error");
      cleanup();
    }
  }

  function finish(text: string) {
    cleanup();
    setStatus("processing");
    startTransition(async () => {
      try {
        await saveTranscriptAndStructure(draftId, text, mode);
      } catch (err) {
        if (isNextRedirect(err)) throw err;
        setError("Falha ao estruturar o rascunho.");
        setStatus("error");
      }
    });
  }

  function stop() {
    const text = finalRef.current.trim();
    if (!text) {
      setError("Nada foi transcrito ainda.");
      return;
    }
    finish(text);
  }

  function useExample() {
    setTranscript(SAMPLE_TRANSCRIPT);
    finish(SAMPLE_TRANSCRIPT);
  }

  const busy = status === "processing" || pending;

  return (
    <div className={styles.stack}>
      <div className={styles.card}>
        <div className={styles.cardBody}>
          <div className={styles.statusRow}>
            {status === "recording" ? (
              <span className={styles.recordingDot} />
            ) : (
              <MicIcon />
            )}
            <p>
              {status === "idle" && "Pronto para gravar"}
              {status === "connecting" && "Conectando…"}
              {status === "recording" && "Gravando… fale normalmente"}
              {status === "processing" && "Estruturando com a IA…"}
              {status === "error" && "Não foi possível gravar"}
            </p>
          </div>

          <div className={styles.transcriptBox}>
            {transcript || interim ? (
              <p>
                {transcript} <span className={styles.interim}>{interim}</span>
              </p>
            ) : (
              <p className={styles.muted}>A transcrição ao vivo aparece aqui.</p>
            )}
          </div>

          {error && (
            <p className={styles.errorText} aria-live="polite">
              {error}
            </p>
          )}

          <div className={styles.actions}>
            {status === "recording" ? (
              <button
                type="button"
                className={`${styles.button} ${styles.buttonDestructive}`}
                onClick={stop}
                disabled={busy}
              >
                <SquareIcon />
                Parar e estruturar
              </button>
            ) : (
              <button
                type="button"
                className={`${styles.button} ${styles.buttonPrimary}`}
                onClick={start}
                disabled={busy || status === "connecting"}
              >
                <MicIcon />
                {status === "processing" ? "Processando…" : "Iniciar gravação"}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className={`${styles.card} ${styles.cardDashed}`}>
        <div className={`${styles.cardBody} ${styles.cardRow}`}>
          <p className={`${styles.small} ${styles.muted}`}>
            Modo demonstração: usa uma transcrição de exemplo e roda a
            estruturação real da IA — sem microfone nem Deepgram.
          </p>
          <button
            type="button"
            className={`${styles.button} ${styles.buttonOutline} ${styles.buttonSm}`}
            onClick={useExample}
            disabled={busy}
          >
            {busy ? "Processando…" : "Usar exemplo"}
          </button>
        </div>
      </div>
    </div>
  );
}
