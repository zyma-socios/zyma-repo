"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import {
  Keyboard,
  Laptop,
  RefreshCw,
  Smartphone,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { AI_QUOTA_ERROR, type CaptureMethod, type SessionState } from "@repo/contracts";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import { cn } from "@repo/ui/cn";
import { Skeleton } from "@repo/ui/skeleton";
import {
  chooseCapture,
  createPairingToken,
  discardSession,
  retryProcessing,
  startManualEntry,
} from "@/lib/actions/scribe";
import { Recorder } from "./recorder";

interface SessionSnapshot {
  state: SessionState;
  paired: boolean;
  draftState: string | null;
  error: string | null;
}

/**
 * Orquestra a sessão de consulta no client: escolha de método → QR/gravação →
 * processamento → navega para a revisão. Assina o SSE da sessão o tempo todo
 * (é assim que o desktop "recebe" o rascunho gravado no celular).
 */
export function SessionClient({
  sessionId,
  patientName,
  initialState,
  isPairedDevice,
  canStart,
  aiBlocked = false,
  isAdmin = false,
}: {
  sessionId: string;
  patientName: string;
  initialState: SessionState;
  /** Este aparelho entrou via QR (celular)? */
  isPairedDevice: boolean;
  canStart: boolean;
  /** Franquia de IA do mês esgotada (Épico 2) — só o modo manual segue. */
  aiBlocked?: boolean;
  /** Mostra CTA de upgrade (billing.manage). */
  isAdmin?: boolean;
}) {
  const router = useRouter();
  const [snap, setSnap] = useState<SessionSnapshot>({
    state: initialState,
    paired: isPairedDevice,
    draftState: null,
    error: null,
  });
  const [method, setMethod] = useState<CaptureMethod | null>(
    isPairedDevice ? "CELULAR" : null,
  );
  const navigatedRef = useRef(false);

  /* ── SSE: estado da sessão em tempo real ───────────────────────────── */

  useEffect(() => {
    const es = new EventSource(`/api/consulta/${sessionId}/stream`);
    es.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data) as SessionSnapshot & { error?: string };
        setSnap((prev) => ({ ...prev, ...data }));
      } catch {
        /* ping */
      }
    };
    return () => es.close();
  }, [sessionId]);

  // PRONTA → revisão (uma vez só). O aparelho pareado também navega —
  // no celular a revisão funciona igual.
  useEffect(() => {
    if (snap.state === "PRONTA" && !navigatedRef.current) {
      navigatedRef.current = true;
      router.push(`/encontros/${sessionId}/revisao`);
    }
    if (snap.state === "APROVADA" && !navigatedRef.current) {
      navigatedRef.current = true;
      router.replace(`/encontros/${sessionId}/revisao`);
    }
  }, [snap.state, router, sessionId]);

  const onRecorderSent = useCallback(() => {
    setSnap((s) => ({ ...s, state: "PROCESSANDO" }));
  }, []);

  if (!canStart) {
    return (
      <ErrorCard
        title="Sem permissão para gravar"
        description="Somente profissionais de saúde conduzem a consulta. Peça a quem atende para continuar."
      />
    );
  }

  /* ── PROCESSANDO / FALHOU / DESCARTADA ─────────────────────────────── */

  if (snap.state === "PROCESSANDO") {
    return <Processing draftState={snap.draftState} />;
  }

  if (snap.state === "FALHOU") {
    return (
      <ErrorCard
        title="O processamento falhou"
        description={
          snap.error ??
          "Não conseguimos gerar o rascunho. A transcrição (se concluída) foi preservada."
        }
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              type="button"
              onClick={async () => {
                const res = await retryProcessing({ sessionId });
                if (!res.ok) toast.error(res.error);
              }}
            >
              <RefreshCw aria-hidden className="size-4" strokeWidth={1.5} />
              Tentar novamente
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => startManualEntry({ sessionId })}
            >
              Continuar no modo manual
            </Button>
          </div>
        }
      />
    );
  }

  if (snap.state === "DESCARTADA") {
    return (
      <ErrorCard
        title="Consulta descartada"
        description="Esta sessão foi encerrada sem gerar prontuário."
      />
    );
  }

  /* ── CAPTURANDO: quem grava vê o recorder; o desktop espera o celular ─ */

  if (snap.state === "CAPTURANDO" || method === "COMPUTADOR") {
    const thisDeviceRecords =
      isPairedDevice || method === "COMPUTADOR" || snap.paired === false;
    if (thisDeviceRecords && (isPairedDevice || method === "COMPUTADOR")) {
      return (
        <Recorder sessionId={sessionId} patientName={patientName} onSent={onRecorderSent} />
      );
    }
    // Desktop aguardando o celular gravar.
    return (
      <WaitingCard
        title={snap.paired ? "Celular conectado, gravando por lá" : "Aguardando o celular…"}
        description={
          snap.paired
            ? "Quando a gravação terminar, o rascunho chega aqui automaticamente."
            : "Escaneie o QR novamente se o celular não conectou."
        }
      />
    );
  }

  /* ── CONSENTIDA: escolha de método ─────────────────────────────────── */

  return (
    <MethodChooser
      sessionId={sessionId}
      aiBlocked={aiBlocked}
      isAdmin={isAdmin}
      onComputer={async () => {
        const res = await chooseCapture({ sessionId, method: "COMPUTADOR" });
        if (!res.ok) {
          toast.error(
            res.error === AI_QUOTA_ERROR
              ? "A franquia de consultas com IA do mês acabou. Use o modo manual ou faça upgrade."
              : res.error,
          );
          return;
        }
        setMethod("COMPUTADOR");
      }}
      onManual={() => startManualEntry({ sessionId })}
      onDiscard={() => discardSession({ sessionId })}
    />
  );
}

/* ── Escolha de captura (3 opções + QR) ─────────────────────────────────── */

function MethodChooser({
  sessionId,
  aiBlocked,
  isAdmin,
  onComputer,
  onManual,
  onDiscard,
}: {
  sessionId: string;
  aiBlocked: boolean;
  isAdmin: boolean;
  onComputer: () => Promise<void>;
  onManual: () => void;
  onDiscard: () => void;
}) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrLink, setQrLink] = useState<string | null>(null);
  const [qrExpired, setQrExpired] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  const generateQr = useCallback(async () => {
    setQrExpired(false);
    const res = await createPairingToken({ sessionId });
    if (!res.ok || !res.data) {
      toast.error(res.ok ? "Falha ao gerar QR." : res.error);
      return;
    }
    const url = `${window.location.origin}/encontros/${sessionId}?t=${res.data.token}`;
    setQrLink(url);
    setQrDataUrl(await QRCode.toDataURL(url, { margin: 1, width: 220 }));
    // Expira em 10 min — avisa para regenerar.
    setTimeout(() => setQrExpired(true), 10 * 60_000);
  }, [sessionId]);

  useEffect(() => {
    const mobile = window.matchMedia("(max-width: 767px)").matches;
    setIsMobile(mobile);
    if (!mobile && !aiBlocked) void generateQr();
  }, [generateQr, aiBlocked]);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <h2 className="text-center text-h2 text-text">Como registrar?</h2>

      {aiBlocked && (
        <Alert>
          <TriangleAlert strokeWidth={1.5} />
          <AlertTitle>Franquia de consultas com IA do mês esgotada</AlertTitle>
          <AlertDescription>
            O registro manual continua liberado.{" "}
            {isAdmin ? (
              <>
                Para continuar com IA ainda este mês,{" "}
                <Link
                  href="/ajustes/cobranca"
                  className="font-semibold text-primary underline-offset-4 hover:underline"
                >
                  faça upgrade do plano
                </Link>
                .
              </>
            ) : (
              "Para continuar com IA ainda este mês, peça à gestão da clínica um upgrade do plano."
            )}
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        {/* Celular (recomendado) */}
        <section className="flex flex-col rounded-lg border-2 border-primary/40 bg-surface p-4">
          <p className="inline-flex items-center gap-1.5 text-sm font-bold text-text">
            <Smartphone aria-hidden className="size-4 text-primary" strokeWidth={1.5} />
            Pelo celular
            <span className="rounded-full bg-sec-container px-2 py-0.5 text-[0.625rem] font-bold uppercase text-on-sec-container">
              Recomendado
            </span>
          </p>
          {aiBlocked ? (
            <p className="mt-2 flex-1 text-xs text-text-2">
              Indisponível este mês: a franquia de consultas com IA do plano
              acabou.
            </p>
          ) : isMobile ? (
            <>
              <p className="mt-2 flex-1 text-xs text-text-2">
                Você já está no celular: é só tocar em gravar.
              </p>
              <Button
                type="button"
                className="mt-3 w-full"
                onClick={async () => {
                  const res = await chooseCapture({ sessionId, method: "CELULAR" });
                  if (!res.ok) {
                    toast.error(
                      res.error === AI_QUOTA_ERROR
                        ? "A franquia de consultas com IA do mês acabou. Use o modo manual."
                        : res.error,
                    );
                  }
                }}
              >
                Gravar neste aparelho
              </Button>
            </>
          ) : (
            <>
              <ol className="mt-2 flex-1 list-decimal space-y-1 pl-4 text-xs text-text-2">
                <li>Aponte a câmera do celular para o QR.</li>
                <li>Entre com sua conta (se pedir).</li>
                <li>Grave perto do paciente: o áudio fica melhor.</li>
              </ol>
              <div className="mt-3 flex flex-col items-center gap-2">
                {qrDataUrl && !qrExpired ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={qrDataUrl} alt="QR code para abrir esta consulta no celular" className="rounded-md border border-border" />
                ) : qrExpired ? (
                  <Button type="button" variant="secondary" size="md" onClick={generateQr}>
                    <RefreshCw aria-hidden className="size-4" strokeWidth={1.5} />
                    QR expirou. Gerar novo
                  </Button>
                ) : (
                  <Skeleton className="size-[220px] rounded-md" />
                )}
                <p aria-live="polite" className="text-xs text-muted">
                  Aguardando o celular…
                </p>
                {qrLink && (
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(qrLink);
                      toast.success("Link copiado. Envie por WhatsApp ou e-mail.");
                    }}
                    className="rounded-sm text-xs font-semibold text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                  >
                    Ou copie o link para enviar
                  </button>
                )}
              </div>
            </>
          )}
        </section>

        {/* Computador */}
        <section className="flex flex-col rounded-lg border border-border bg-surface p-4">
          <p className="inline-flex items-center gap-1.5 text-sm font-bold text-text">
            <Laptop aria-hidden className="size-4 text-primary" strokeWidth={1.5} />
            Pelo computador
          </p>
          {aiBlocked ? (
            <p className="mt-2 flex-1 text-xs text-text-2">
              Indisponível este mês: a franquia de consultas com IA do plano
              acabou.
            </p>
          ) : (
            <>
              <ol className="mt-2 flex-1 list-decimal space-y-1 pl-4 text-xs text-text-2">
                <li>Permita o microfone quando o navegador pedir.</li>
                <li>Posicione-o voltado para a conversa.</li>
                <li>Confira o nível de áudio antes de começar.</li>
              </ol>
              <Button type="button" variant="tonal" className="mt-3 w-full" onClick={onComputer}>
                Usar o microfone do PC
              </Button>
            </>
          )}
        </section>

        {/* Manual */}
        <section className="flex flex-col rounded-lg border border-border bg-surface p-4">
          <p className="inline-flex items-center gap-1.5 text-sm font-bold text-text">
            <Keyboard aria-hidden className="size-4 text-primary" strokeWidth={1.5} />
            Manual
          </p>
          <p className="mt-2 flex-1 text-xs text-text-2">
            Sem áudio: você digita os campos do prontuário direto na tela de
            revisão. Bom para retornos rápidos ou quando não dá para gravar.
          </p>
          <Button type="button" variant="secondary" className="mt-3 w-full" onClick={onManual}>
            Preencher manualmente
          </Button>
        </section>
      </div>

      <Button
        type="button"
        variant="ghost"
        className="self-center text-danger hover:bg-danger/10"
        onClick={onDiscard}
      >
        Descartar consulta
      </Button>
    </div>
  );
}

/* ── Processando (grafismo da enzima) ───────────────────────────────────── */

function Processing({ draftState }: { draftState: string | null }) {
  const steps = [
    { key: "TRANSCREVENDO", label: "Transcrevendo" },
    { key: "ESTRUTURANDO", label: "Estruturando" },
  ];
  const activeIdx = draftState === "ESTRUTURANDO" ? 1 : 0;

  return (
    <div
      role="status"
      className="mx-auto flex w-full max-w-md flex-col items-center gap-5 rounded-xl border border-border bg-surface p-10 text-center"
    >
      <svg viewBox="0 0 100 100" aria-hidden className="size-20 text-primary">
        <path
          d="M72.3,29.9 A30 30 0 1 0 72.3,70.1"
          fill="none"
          stroke="currentColor"
          strokeWidth="10"
          strokeLinecap="round"
          className="animate-spin motion-reduce:animate-none"
          style={{ transformOrigin: "50% 50%", animationDuration: "2.5s" }}
        />
        <circle cx="83" cy="50" r="7" fill="var(--mint)" />
      </svg>
      <h2 className="text-h2 text-text">Gerando o rascunho…</h2>
      <ol className="flex items-center gap-4">
        {steps.map((s, i) => (
          <li
            key={s.key}
            className={cn(
              "inline-flex items-center gap-1.5 text-sm",
              i <= activeIdx ? "font-semibold text-primary" : "text-muted",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "size-2 rounded-full",
                i <= activeIdx ? "bg-primary" : "bg-border",
              )}
            />
            {s.label}
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted">
        O áudio está sendo descartado: só a transcrição e o rascunho ficam.
      </p>
    </div>
  );
}

function WaitingCard({ title, description }: { title: string; description: string }) {
  return (
    <div
      role="status"
      className="mx-auto flex w-full max-w-md flex-col items-center gap-3 rounded-xl border border-border bg-surface p-10 text-center"
    >
      <Smartphone aria-hidden className="size-8 text-primary" strokeWidth={1.5} />
      <h2 className="text-h2 text-text">{title}</h2>
      <p className="text-sm text-text-2">{description}</p>
    </div>
  );
}

function ErrorCard({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="mx-auto flex w-full max-w-lg flex-col items-center gap-4 rounded-xl border border-danger/40 bg-surface p-12 text-center">
        <TriangleAlert aria-hidden className="size-12 text-danger" strokeWidth={1.5} />
        <h2 className="text-h1 text-text">{title}</h2>
        <p className="max-w-md break-words text-sm text-text-2">{description}</p>
        {action}
      </div>
    </div>
  );
}
