"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Mic, MicOff, Pause, Play, Square } from "lucide-react";
import { toast } from "sonner";
import { AI_QUOTA_ERROR, GRAVACAO_SEM_CONFIRMACAO } from "@repo/contracts";
import { isMicHearing, micLevelFromTimeDomain } from "@repo/core";
import { Button } from "@repo/ui/button";
import { chamarAction } from "@/lib/chamar-action";
import { finalizeRecording, getAudioUploadUrl } from "@/lib/actions/scribe";
import { aiQuotaAfterRecordingMessage } from "@/lib/ai-quota-notice";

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
  onAiQuotaExhausted,
}: {
  sessionId: string;
  patientName: string;
  onSent: () => void;
  /**
   * ☠️ A FRANQUIA ACABOU DEPOIS DE A CONSULTA JÁ TER SIDO GRAVADA.
   *
   * Nos outros pontos a franquia barra por antecipação e a pessoa perde a OPÇÃO.
   * Aqui ela perde o TRABALHO: gravou a consulta inteira com o paciente na sala e
   * só descobre ao encerrar. Um toast que apenas informa deixaria o médico numa
   * tela de gravação que não serve mais para nada — por isso o pai é avisado, e
   * quem assume é a mesma tela que o critério 9 já usa para falha irrecuperável,
   * com o botão do registro manual.
   */
  onAiQuotaExhausted?: () => void;
}) {
  const [state, setState] = useState<RecState>("pedindo-permissao");
  const [elapsed, setElapsed] = useState(0);
  const [peekOpen, setPeekOpen] = useState(false);
  /** Aviso textual do microfone (canvas é aria-hidden) — B13. */
  const [micHint, setMicHint] = useState<"captando" | "mudo" | null>(null);

  const mediaRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef(0);
  // B13: o AudioContext precisa de resume() num gesto (nasce suspended pela
  // política de autoplay). Guardado em ref para dar resume no clique e close no
  // cleanup. `levelRef`/`lastSoundRef` alimentam o aviso textual sem re-render.
  const audioCtxRef = useRef<AudioContext | null>(null);
  const levelRef = useRef(0);
  const lastSoundRef = useRef(0);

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
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        source.connect(analyser);
        analyserRef.current = analyser;
        // Best-effort: em alguns navegadores o getUserMedia dá ativação de
        // usuário e o medidor de preview já fica vivo. Onde não dá (iOS Safari),
        // o resume confiável acontece no clique de "Começar a gravar".
        await ctx.resume().catch(() => {});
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
      // Fecha o AudioContext (antes vazava: era const local, nunca fechado).
      void audioCtxRef.current?.close().catch(() => {});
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
    const timeData = new Uint8Array(analyser.fftSize);

    const frame = () => {
      analyser.getByteFrequencyData(data);
      // Nível real (RMS) para o aviso textual — B13.
      analyser.getByteTimeDomainData(timeData);
      const level = micLevelFromTimeDomain(timeData);
      levelRef.current = level;
      if (isMicHearing(level)) lastSoundRef.current = Date.now();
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

  /* ── aviso textual do microfone (B13) ──────────────────────────────── */

  useEffect(() => {
    // Durante a GRAVAÇÃO o contexto já foi resumido no clique — aí "sem som por
    // 3s" é um alerta real. No "pronto" o contexto pode estar suspenso ainda, e
    // um "não ouvimos nada" seria falso; então só mostramos "captando".
    if (state === "gravando") {
      const id = setInterval(() => {
        const heard = isMicHearing(levelRef.current) || Date.now() - lastSoundRef.current < 3000;
        setMicHint(heard ? "captando" : "mudo");
      }, 500);
      return () => clearInterval(id);
    }
    if (state === "pronto") {
      const id = setInterval(() => {
        setMicHint(isMicHearing(levelRef.current) ? "captando" : null);
      }, 500);
      return () => clearInterval(id);
    }
    setMicHint(null);
  }, [state]);

  /* ── controles ─────────────────────────────────────────────────────── */

  async function start() {
    const stream = mediaRef.current;
    if (!stream) return;
    // Gesto do usuário: resume confiável do AudioContext (nasce suspended). Sem
    // isto o medidor fica em zero e o médico não vê que está captando (B13).
    await audioCtxRef.current?.resume().catch(() => {});
    lastSoundRef.current = Date.now();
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

  /**
   * ☠️ O CLIQUE MAIS CARO DA TELA — e o membro da **B446** que já respondia.
   * Fatia 4b.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * 🔴 O QUE FOI MEDIDO ANTES DE MEXER, E O QUE ELE **NÃO** TINHA
   *
   * Este handler já tinha `catch`, já mostrava toast e já devolvia o botão
   * (`setState("pausado")`) — a grade da fatia confirma: os quatro casos de
   * rejeição desta superfície nasceram **VERDES**. ⛔ E ele **não** podia ganhar
   * um `finally`: a saída da franquia (`AI_QUOTA_ERROR`) fica de propósito em
   * "enviando" enquanto o pai troca a tela, e um `finally` a atropelaria.
   *
   * ☠️ **O que ele tinha era um `catch` largo demais, e isso é PIOR que o
   * defeito original.** `getAudioUploadUrl` e `finalizeRecording` chamam
   * `requireAppContext()`, que manda quem perdeu a sessão para o login — e o
   * `redirect()` do Next sinaliza **por exceção**. O `catch` de antes engolia
   * esse sinal: o médico com sessão expirada lia *"Não foi possível enviar o
   * áudio"* numa **tela morta**, em vez de ir para o login. É exatamente o beco
   * que o docblock do `chamar-action.ts` chama de pior que os 63 defeitos.
   *
   * ⚠️ E a janela sumia **sem deixar rastro**: um `console.error` no navegador
   * do médico não é alarme. `chamarAction` reporta — com erro SINTETIZADO, só
   * com o rótulo, nunca o original (a resposta que não desserializa pode
   * carregar o áudio ou o prontuário que foram enviados).
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * 🔴 POR QUE O `try` FOI PARTIDO EM VEZ DE CRESCER
   *
   * `chamarAction` **relança** o sinal do framework — é a primeira linha do
   * `catch` dele. Deixar as duas chamadas dentro do `try` de antes o pegaria de
   * novo dois metros adiante, e o conserto não teria consertado nada. Então cada
   * `try` cobre agora só o que é DELE:
   *
   *   fase 1 · coletar o áudio  → `MediaRecorder`, nenhuma action
   *   fase 2 · assinar a URL    → `chamarAction`, sem `try`
   *   fase 3 · o `PUT`          → `fetch` cru, `try` próprio
   *   fase 4 · finalizar        → `chamarAction`, sem `try`
   *
   * ⚠️ **As frases das fases 1 e 3 continuam AFIRMANDO a falha, e está certo**:
   * ali o cliente SABE que não deu — o `stop()` estourou, ou o `PUT` não voltou
   * 2xx. Só nas fases 2 e 4 é que ele não sabe, e é lá que entra a frase do
   * contrato.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * 🔴 CLASSE DE LEITURA, e ela foi medida nas duas actions
   *
   * `getAudioUploadUrl` só assina uma URL — não escreve nada.
   * `finalizeRecording` tem trava explícita de idempotência,
   * `if (session.draftId) throw new Error("Esta consulta já tem um rascunho.")`,
   * **antes** do `enqueueScribeJob`: repetir não cria segundo rascunho, não
   * enfileira segundo job e não gasta franquia de novo. E a recusa é frase de
   * gente, que é o que autoriza a segunda metade da frase a prometer que *"a
   * resposta vai dizer isso"*.
   */
  async function finish() {
    const rec = recorderRef.current;
    if (!rec) return;
    if (timerRef.current) clearInterval(timerRef.current);
    setState("enviando");

    /* ── fase 1: coletar o áudio. Nenhuma server action aqui. ───────────── */
    let blob: Blob;
    try {
      // Coleta o áudio com segurança: um recorder já 'inactive' (2º clique após
      // falha) faria stop() lançar InvalidStateError. onerror + timeout de 5s
      // garantem que a Promise SEMPRE resolve (ou rejeita para o catch).
      blob = await new Promise<Blob>((resolve, reject) => {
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
    } catch {
      /* O botão volta a ser clicável em vez de ficar preso em "Enviando" (B6).
         O áudio segue em `chunksRef`. E aqui a frase PODE afirmar: o `stop()`
         estourou do nosso lado, não é dúvida sobre o servidor. */
      toast.error("Não foi possível encerrar a gravação. Tente de novo.");
      setState("pausado");
      return;
    }

    if (blob.size === 0) {
      toast.error("Nenhum áudio capturado. Verifique o microfone.");
      setState("pronto");
      return;
    }

    /* ── fase 2: assinar a URL de upload ────────────────────────────────── */
    const presign = await chamarAction(
      () => getAudioUploadUrl({ sessionId, mimeType: blob.type }),
      { semResposta: GRAVACAO_SEM_CONFIRMACAO, rotulo: "url-de-upload-do-audio" },
    );
    /* `null` quer dizer *o médico já foi avisado pelo helper*. */
    if (!presign || !presign.ok || !presign.data) {
      if (presign) toast.error(presign.ok ? "Falha no upload." : presign.error);
      setState("pausado");
      return;
    }

    /* ── fase 3: o PUT no storage. `fetch` cru, não é server action. ────── */
    try {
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
    } catch {
      /* Rede/CORS (TypeError) ou timeout: o cliente SABE que o upload não
         completou, então afirmar aqui é verdade, não suposição. */
      toast.error("Não foi possível enviar o áudio. Tente encerrar de novo.");
      setState("pausado");
      return;
    }

    /* ── fase 4: finalizar — o que cria o rascunho e enfileira o job ────── */
    const done = await chamarAction(
      () =>
        finalizeRecording({
          sessionId,
          audioKey: presign.data!.key,
          mimeType: blob.type,
          durationSeconds: elapsed,
        }),
      { semResposta: GRAVACAO_SEM_CONFIRMACAO, rotulo: "finalizar-gravacao" },
    );
    if (!done) {
      setState("pausado");
      return;
    }
    if (!done.ok) {
      /*
       * ☠️ ERA AQUI QUE O CÓDIGO CRU CHEGAVA AO MÉDICO — e este é o pior lugar
       * de todos para isso acontecer.
       *
       * `finalizeRecording` devolve `AI_QUOTA_ERROR` quando a franquia estourou
       * (o gate por antecipação da action), e este `toast.error(done.error)`
       * escrevia `franquia_ia_esgotada` na tela. Nos outros três pontos que este
       * sprint consertou a franquia barra ANTES de gravar; aqui a consulta já
       * aconteceu, o áudio já subiu, e é o momento em que a mensagem mais
       * importa.
       *
       * ⚠️ A frase é OUTRA, não a das telas de escolha: ver
       * `aiQuotaAfterRecordingMessage`. E `warning`, não `error` — limite de
       * plano é feature de produto (D78), o que quebrou não foi o sistema.
       */
      if (done.error === AI_QUOTA_ERROR) {
        toast.warning(aiQuotaAfterRecordingMessage());
        // Não volta para "pausado": encerrar de novo daria a mesma recusa. Quem
        // assume é o pai, com a saída para o registro manual.
        onAiQuotaExhausted?.();
        return;
      }
      toast.error(done.error);
      setState("pausado");
      return;
    }

    // Sucesso: o pai vai para PROCESSANDO e desmonta o Recorder — o cleanup do
    // useEffect encerra as tracks do microfone.
    onSent();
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

        {/* Nível textual — o canvas é aria-hidden, então este é o único sinal
            de captação para leitor de tela e o fallback quando as barras não
            desenham (B13). */}
        <p role="status" aria-live="polite" className="min-h-4 text-center text-xs">
          {micHint === "captando" ? (
            <span className="text-mint">Captando áudio</span>
          ) : micHint === "mudo" ? (
            <span className="text-danger">Não estamos ouvindo nada — verifique o microfone.</span>
          ) : (
            ""
          )}
        </p>

        <p className="text-center text-xs opacity-60">
          Olhe para o paciente. A Zyma cuida do registro.
        </p>

        <div className="flex items-center gap-3">
          {state === "pronto" && (
            <Button type="button" size="lg" onClick={() => void start()} className="min-w-44">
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
