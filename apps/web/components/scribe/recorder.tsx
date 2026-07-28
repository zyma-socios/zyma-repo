"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Mic, MicOff, Pause, Play, Square } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@repo/ui/button";
import { finalizeRecording, getAudioUploadUrl } from "@/lib/actions/scribe";

type RecState = "pedindo-permissao" | "sem-permissao" | "pronto" | "gravando" | "pausado" | "enviando";

/**
 * Gravação híbrida "modo foco" (handoff §3): superfície escura nos DOIS temas,
 * timer grande tabular, onda por Web Audio, Pausar/Encerrar ≥44px, transcrição
 * em peek (aria-live). Mobile-first — controles de uma mão.
 */
export function Recorder({
  sessionId,
  patientName,
  onSent,
}: {
  sessionId: string;
  patientName: string;
  onSent: () => void;
}) {
  const [state, setState] = useState<RecState>("pedindo-permissao");
  const [elapsed, setElapsed] = useState(0);
  const [peekOpen, setPeekOpen] = useState(false);

  const mediaRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef(0);

  /* ── permissão + medidor de nível (teste de microfone) ─────────────── */

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        mediaRef.current = stream;
        const ctx = new AudioContext();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        source.connect(analyser);
        analyserRef.current = analyser;
        setState("pronto");
        drawWave();
      } catch {
        if (!cancelled) setState("sem-permissao");
      }
    })();
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafRef.current);
      if (timerRef.current) clearInterval(timerRef.current);
      mediaRef.current?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── onda sonora (desligada com prefers-reduced-motion) ────────────── */

  const drawWave = useCallback(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const canvas = canvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas || !analyser) return;
    const g = canvas.getContext("2d");
    if (!g) return;
    const data = new Uint8Array(analyser.frequencyBinCount);

    const frame = () => {
      analyser.getByteFrequencyData(data);
      const { width, height } = canvas;
      g.clearRect(0, 0, width, height);
      const bars = 32;
      const step = Math.floor(data.length / bars);
      const barW = width / bars;
      g.fillStyle = getComputedStyle(canvas).getPropertyValue("--mint") || "#34b27b";
      for (let i = 0; i < bars; i++) {
        const v = data[i * step]! / 255;
        const h = Math.max(3, v * height * 0.9);
        g.beginPath();
        g.roundRect(i * barW + 1.5, (height - h) / 2, barW - 3, h, 3);
        g.fill();
      }
      if (!reduce) rafRef.current = requestAnimationFrame(frame);
    };
    frame();
    if (reduce) {
      // Estático: redesenha só a cada segundo (nível continua informativo).
      timerLevelFallback();
    }
    function timerLevelFallback() {
      const t = setInterval(frame, 1000);
      window.addEventListener("beforeunload", () => clearInterval(t), { once: true });
    }
  }, []);

  /* ── controles ─────────────────────────────────────────────────────── */

  function start() {
    const stream = mediaRef.current;
    if (!stream) return;
    const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
      ? "audio/webm;codecs=opus"
      : "audio/webm";
    const rec = new MediaRecorder(stream, { mimeType: mime });
    chunksRef.current = [];
    rec.ondataavailable = (e) => e.data.size > 0 && chunksRef.current.push(e.data);
    rec.start(1000);
    recorderRef.current = rec;
    setState("gravando");
    timerRef.current = setInterval(() => setElapsed((s) => s + 1), 1000);
  }

  function pause() {
    recorderRef.current?.pause();
    if (timerRef.current) clearInterval(timerRef.current);
    setState("pausado");
  }

  function resume() {
    recorderRef.current?.resume();
    timerRef.current = setInterval(() => setElapsed((s) => s + 1), 1000);
    setState("gravando");
  }

  async function finish() {
    const rec = recorderRef.current;
    if (!rec) return;
    if (timerRef.current) clearInterval(timerRef.current);
    setState("enviando");

    try {
      // Coleta o áudio com segurança: um recorder já 'inactive' (2º clique após
      // falha) faria stop() lançar InvalidStateError. onerror + timeout de 5s
      // garantem que a Promise SEMPRE resolve (ou rejeita para o catch).
      const blob = await new Promise<Blob>((resolve, reject) => {
        const collect = () => resolve(new Blob(chunksRef.current, { type: rec.mimeType }));
        if (rec.state === "inactive") return collect();
        const fallback = setTimeout(collect, 5000);
        rec.onstop = () => {
          clearTimeout(fallback);
          collect();
        };
        rec.onerror = () => {
          clearTimeout(fallback);
          reject(new Error("Falha ao parar a gravação."));
        };
        rec.stop();
      });

      if (blob.size === 0) {
        toast.error("Nenhum áudio capturado. Verifique o microfone.");
        setState("pronto");
        return;
      }

      const presign = await getAudioUploadUrl({ sessionId, mimeType: blob.type });
      if (!presign.ok || !presign.data) {
        toast.error(presign.ok ? "Falha no upload." : presign.error);
        setState("pausado");
        return;
      }

      const put = await fetch(presign.data.url, {
        method: "PUT",
        headers: { "Content-Type": blob.type },
        body: blob,
        signal: AbortSignal.timeout(60_000),
      });
      if (!put.ok) {
        toast.error("Falha ao enviar o áudio. Tente encerrar de novo.");
        setState("pausado");
        return;
      }

      const done = await finalizeRecording({
        sessionId,
        audioKey: presign.data.key,
        mimeType: blob.type,
        durationSeconds: elapsed,
      });
      if (!done.ok) {
        toast.error(done.error);
        setState("pausado");
        return;
      }

      // Sucesso: o pai vai para PROCESSANDO e desmonta o Recorder — o cleanup do
      // useEffect encerra as tracks do microfone.
      onSent();
    } catch (error) {
      // Rede/CORS no PUT (TypeError), timeout, provider fora, stop() inválido —
      // qualquer throw cai aqui e o botão volta a ser clicável, em vez de ficar
      // preso em "Enviando" para sempre (B6). O áudio segue em chunksRef.
      console.error("[recorder] finish falhou:", error);
      toast.error("Não foi possível enviar o áudio. Tente encerrar de novo.");
      setState("pausado");
    }
  }

  const mm = String(Math.floor(elapsed / 60)).padStart(2, "0");
  const ss = String(elapsed % 60).padStart(2, "0");
  const recording = state === "gravando";

  /* ── UI (superfície escura fixa — modo foco) ───────────────────────── */

  if (state === "sem-permissao") {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col items-center gap-4 rounded-xl border border-border bg-surface p-8 text-center">
        <MicOff aria-hidden className="size-8 text-danger" strokeWidth={1.5} />
        <h2 className="text-h2 text-text">Sem acesso ao microfone</h2>
        <p className="text-sm text-text-2">
          Permita o microfone nas configurações do navegador (ícone de cadeado na
          barra de endereço) e recarregue, ou use o celular/modo manual.
        </p>
        <Button type="button" variant="secondary" onClick={() => window.location.reload()}>
          Tentar de novo
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-md">
      {/* "Modo foco" (handoff §3): superfície escura FIXA nos dois temas —
          exceção deliberada aos tokens, como a paleta da marca do Google. */}
      <div className="flex flex-col items-center gap-6 rounded-xl bg-[#10141f] p-8 text-[#e6e9f0] shadow-lg">
        <p
          role="status"
          className="inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.1em]"
        >
          {recording ? (
            <>
              <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-danger motion-reduce:animate-none" />
              Gravando
            </>
          ) : state === "pausado" ? (
            <>
              <Pause aria-hidden className="size-3.5" strokeWidth={2} />
              Pausado
            </>
          ) : state === "enviando" ? (
            "Enviando áudio…"
          ) : state === "pronto" ? (
            <>
              <Mic aria-hidden className="size-3.5 text-mint" strokeWidth={2} />
              Microfone pronto
            </>
          ) : (
            "Pedindo permissão…"
          )}
        </p>

        <p className="text-sm opacity-70">{patientName}</p>

        <p className="text-6xl font-extrabold tabular-nums" aria-label={`Tempo de gravação: ${mm} minutos e ${ss} segundos`}>
          {mm}:{ss}
        </p>

        <canvas ref={canvasRef} width={280} height={56} aria-hidden className="opacity-90" />

        <p className="text-center text-xs opacity-60">
          Olhe para o paciente. A Zyma cuida do registro.
        </p>

        <div className="flex items-center gap-3">
          {state === "pronto" && (
            <Button type="button" size="lg" onClick={start} className="min-w-44">
              <Mic aria-hidden className="size-5" strokeWidth={1.5} />
              Começar a gravar
            </Button>
          )}
          {recording && (
            <>
              <Button
                type="button"
                variant="secondary"
                size="lg"
                onClick={pause}
                className="border-[#3a4257] text-[#e6e9f0] hover:bg-white/10"
              >
                <Pause aria-hidden className="size-5" strokeWidth={1.5} />
                Pausar
              </Button>
              <Button type="button" size="lg" onClick={finish}>
                <Square aria-hidden className="size-4 fill-current" strokeWidth={1.5} />
                Encerrar
              </Button>
            </>
          )}
          {state === "pausado" && (
            <>
              <Button
                type="button"
                variant="secondary"
                size="lg"
                onClick={resume}
                className="border-[#3a4257] text-[#e6e9f0] hover:bg-white/10"
              >
                <Play aria-hidden className="size-5" strokeWidth={1.5} />
                Retomar
              </Button>
              <Button type="button" size="lg" onClick={finish}>
                <Square aria-hidden className="size-4 fill-current" strokeWidth={1.5} />
                Encerrar
              </Button>
            </>
          )}
          {state === "enviando" && (
            <Button type="button" size="lg" loading disabled className="min-w-44">
              Enviando
            </Button>
          )}
        </div>
      </div>

      {/* Peek da transcrição (recolhido por padrão). */}
      <div className="mt-3 overflow-hidden rounded-lg border border-border bg-surface">
        <button
          type="button"
          aria-expanded={peekOpen}
          onClick={() => setPeekOpen((o) => !o)}
          className="flex h-11 w-full items-center justify-between px-4 text-sm font-semibold text-text-2 transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring"
        >
          Ver transcrição
          {peekOpen ? (
            <ChevronUp aria-hidden className="size-4" strokeWidth={1.5} />
          ) : (
            <ChevronDown aria-hidden className="size-4" strokeWidth={1.5} />
          )}
        </button>
        {peekOpen && (
          <p aria-live="polite" className="border-t border-border px-4 py-3 text-sm text-text-2">
            A transcrição completa aparece logo após encerrar: o texto é gerado
            no processamento, junto com o rascunho do prontuário.
          </p>
        )}
      </div>
    </div>
  );
}
