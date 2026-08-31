"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import {
  Ban,
  Keyboard,
  Laptop,
  Mic,
  RefreshCw,
  Smartphone,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ACAO_SEM_CONFIRMACAO,
  AI_QUOTA_ERROR,
  MODO_MANUAL_SEM_CONFIRMACAO,
  deviceRecordsCapture,
  type CaptureMethod,
  type SessionState,
} from "@repo/contracts";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import { cn } from "@repo/ui/cn";
import { Skeleton } from "@repo/ui/skeleton";
import {
  chooseCapture,
  createPairingToken,
  discardSession,
  reopenMethodChoice,
  retryProcessing,
  startManualEntry,
} from "@/lib/actions/scribe";
import {
  aiQuotaAfterRecordingMessage,
  aiQuotaRefusalMessage,
  aiQuotaResetLabel,
  aiQuotaWarning,
  type AiQuotaView,
} from "@/lib/ai-quota-notice";
import { chamarAction } from "@/lib/chamar-action";
import { Recorder } from "./recorder";

interface SessionSnapshot {
  state: SessionState;
  paired: boolean;
  captureMethod: CaptureMethod | null;
  draftState: string | null;
  error: string | null;
  /**
   * A sessão foi a FALHOU por RECUSA DE FRANQUIA (não por falha do pipeline)?
   * Vem do stream, não do prop de render: o estouro pode acontecer DURANTE a
   * gravação (ver o comentário no `/api/consulta/[id]/stream`).
   */
  aiQuotaBlocked: boolean;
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
  captureMethod: initialCaptureMethod,
  isPairedDevice,
  canStart,
  aiQuota,
  isAdmin = false,
}: {
  sessionId: string;
  patientName: string;
  initialState: SessionState;
  /** Método de captura PERSISTIDO (banco) — sobrevive ao F5 (B5). */
  captureMethod: CaptureMethod | null;
  /** Este aparelho entrou via QR (celular)? */
  isPairedDevice: boolean;
  canStart: boolean;
  /**
   * Estado da franquia de consultas com IA (D78) — os três números que a tela
   * precisa para dizer o quê, quantas e quando volta.
   *
   * ⚠️ OBRIGATÓRIA de propósito, e substituiu um `aiBlocked?: boolean` opcional.
   * Booleano opcional deixava a tela dizer "esgotada" sem dizer quanto o plano
   * inclui nem quando volta, e um chamador que esquecesse de passá-lo não
   * quebraria nada — é a "ligação sem dono" que este repositório já pagou cinco
   * vezes (B141, B190, B303, B320, B329). Agora quem esquece não compila.
   */
  aiQuota: AiQuotaView;
  /** Mostra CTA de upgrade (billing.manage). */
  isAdmin?: boolean;
}) {
  const router = useRouter();
  const [snap, setSnap] = useState<SessionSnapshot>({
    state: initialState,
    paired: isPairedDevice,
    captureMethod: initialCaptureMethod,
    draftState: null,
    error: null,
    aiQuotaBlocked: false,
  });
  // "Este aparelho escolheu gravar aqui" — decidido na hora (setChoseHere). No
  // F5 esse sinal some, mas o método persistido em `snap.captureMethod`
  // reconstrói quem grava via deviceRecordsCapture (B5).
  const [choseHere, setChoseHere] = useState(false);
  /**
   * ☠️ A franquia estourou ao ENCERRAR a gravação (o `Recorder` avisou).
   *
   * ⚠️ Vive fora do `snap` de propósito. O `snap` é o espelho do servidor, e neste
   * caminho o servidor recusou ANTES de criar rascunho ou mudar a sessão — ela
   * segue em CAPTURANDO no banco. Escrever "FALHOU" no `snap` seria mentir sobre o
   * estado do servidor, e o próximo quadro do SSE sobrescreveria de volta,
   * devolvendo o médico à tela de gravação que não serve mais. É condição
   * terminal DESTE cliente, então mora no cliente.
   */
  const [franquiaAposGravar, setFranquiaAposGravar] = useState(false);
  /**
   * 🔴 A TRAVA DO MODO MANUAL — o único botão desta tela que ganha uma, e a
   * razão é a CONSEQUÊNCIA DE REPETIR (**B446**, fatia 4c).
   *
   * `startManualEntry` faz `prontuarioDraft.create` **incondicional** e reaponta
   * `session.draftId` para a linha nova. Sem trava, o segundo toque durante a ida
   * ao servidor cria o **segundo rascunho** — e no ramo `FALHOU` o órfão que fica
   * para trás é justamente o que carrega a transcrição que o cartão promete
   * preservada. Todos os outros cliques desta tela CONVERGEM na repetição (a
   * medição por action está no docblock do `ACAO_SEM_CONFIRMACAO`), e por isso
   * nenhum deles ganhou trava: seria superfície nova sem defeito atrás.
   *
   * ⚠️ **A trava PERMANECE no caminho feliz, e isso é decisão, não descuido** —
   * ver o `abrirModoManual` logo abaixo.
   */
  const [abrindoManual, setAbrindoManual] = useState(false);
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

  /* ── Os cliques que alcançam server action ─────────────────────────── */

  /**
   * 🔴 ABRIR O MODO MANUAL — o membro de ESCRITA desta tela, e o único.
   *
   * ☠️ **A trava PERMANECE no caminho feliz.** `startManualEntry` termina em
   * `redirect()`: o caminho feliz **navega**, e é a subclasse que a fatia 4a
   * nomeou. Ela mediu, no `next@16.2.12`, que a transição **não desmonta** a UI
   * antiga (o corpo do `push` é `startTransition`) — o botão continua montado e
   * clicável enquanto a página nova não chega. Com `create` incondicional do
   * outro lado, destravar aqui devolve exatamente o gesto que produz o segundo
   * rascunho.
   *
   * ⛔ **E travar não prende ninguém**: a mesma medição registrou que, se o RSC
   * não vier, o Next cai em navegação de navegador para a mesma URL. Custos
   * assimétricos — perder a primeira aposta é rascunho clínico duplicado com a
   * transcrição órfã; perder a segunda é um botão dizendo "Carregando…" numa
   * página que está saindo.
   *
   * ⚠️ **A trava permanecer é o que o código FAZ, não um efeito de bancada**: não
   * há `setAbrindoManual(false)` no ramo do sucesso. Isso importa porque o dublê
   * do teste RESOLVE `{ ok: true }` onde a produção LANÇA o sinal do framework —
   * escrever a soltura no caminho feliz faria bancada e produção divergirem, com
   * a bancada afirmando um destravamento que produção nenhuma produz.
   *
   * ⚠️ Um handler para os TRÊS botões (`FALHOU`, escolha de método e franquia
   * esgotada): três redações da mesma decisão é como o achado A14 nasceu.
   */
  const abrirModoManual = useCallback(async () => {
    setAbrindoManual(true);
    const res = await chamarAction(() => startManualEntry({ sessionId }), {
      semResposta: MODO_MANUAL_SEM_CONFIRMACAO,
      rotulo: "scribe-modo-manual",
      /* Furo declarado no docblock da frase: quem revela é o SSE, não o refresh —
         o `snap` é semeado uma vez e prop nova não o reescreve. O gesto fica pelo
         caso do stream ter morrido antes, e custa nada. */
      executarGesto: () => router.refresh(),
    });
    if (res?.ok) return;
    setAbrindoManual(false);
    if (res) toast.error(res.error);
  }, [sessionId, router]);

  /**
   * DESCARTAR A CONSULTA — e o `await` aqui conserta DOIS silêncios, não um.
   *
   * ☠️ Antes era `onClick={() => discardSession({ sessionId })}`: a promessa era
   * descartada inteira. Na rejeição isso derruba a RAIZ (rejeição não tratada em
   * componente de cliente), e na RECUSA o médico lia **nada** — inclusive a
   * recusa que mais importa, *"Este encontro já tem prontuário aprovado e não
   * pode ser descartado. Use Cancelar encontro."*, que é uma instrução e sumia.
   *
   * Classe de LEITURA: repetir reescreve `DESCARTADA` sobre `DESCARTADA` e
   * `DESCARTADO` sobre `DESCARTADO`. Sem trava, pelo mesmo motivo.
   */
  const descartar = useCallback(async () => {
    const res = await chamarAction(() => discardSession({ sessionId }), {
      semResposta: ACAO_SEM_CONFIRMACAO,
      rotulo: "scribe-descartar-consulta",
    });
    if (res && !res.ok) toast.error(res.error);
  }, [sessionId]);

  /**
   * ESCOLHER O MÉTODO DE CAPTURA — os três cartões, um handler.
   *
   * Os três eram arrows `async` inline idênticas a menos da string do método.
   * Classe de LEITURA: `assertRecordable` afere o TIPO do encontro, não o estado,
   * então a segunda chamada passa e converge para o mesmo `captureMethod`.
   *
   * ⚠️ A recusa continua saindo por `avisarRecusa` (franquia é aviso, não erro —
   * D78), e a janela SEM RESPOSTA sai como erro pelo helper: são fatos
   * diferentes, e um limite de plano previsto não é uma chamada que não voltou.
   */
  const escolherMetodo = useCallback(
    async (method: "COMPUTADOR" | "CELULAR" | "DITADO") => {
      const res = await chamarAction(() => chooseCapture({ sessionId, method }), {
        semResposta: ACAO_SEM_CONFIRMACAO,
        rotulo: "scribe-escolher-metodo",
      });
      if (!res) return;
      if (!res.ok) return void avisarRecusa(res.error);
      setChoseHere(true);
      setSnap((s) => ({ ...s, state: "CAPTURANDO", captureMethod: method }));
    },
    [sessionId],
  );

  if (!canStart) {
    return (
      <ErrorCard
        title="Sem permissão para gravar"
        description="Somente profissionais de saúde conduzem a consulta. Peça a quem atende para continuar."
      />
    );
  }

  /*
   * ⚠️ ANTES DOS RAMOS DE ESTADO, e a ordem é o mecanismo: a sessão continua
   * CAPTURANDO no servidor (a recusa foi antes de ele mudar nada), então qualquer
   * checagem baseada em `snap.state` devolveria o médico ao gravador — que é
   * exatamente a tela que não serve mais para nada.
   */
  if (franquiaAposGravar) {
    return (
      <FranquiaEsgotadaCard
        descricao={aiQuotaAfterRecordingMessage()}
        onManual={abrirModoManual}
        manualPending={abrindoManual}
      />
    );
  }

  /* ── PROCESSANDO / FALHOU / DESCARTADA ─────────────────────────────── */

  if (snap.state === "PROCESSANDO") {
    return <Processing draftState={snap.draftState} />;
  }

  if (snap.state === "FALHOU") {
    /*
     * ⚠️ DUAS FALHAS DIFERENTES, E ELAS LEVAM A LUGARES DIFERENTES (D78/D79,
     * critério 9).
     *
     * Falha de pipeline pode dar certo na próxima tentativa — e agora, com o
     * retry dentro do worker, chegar aqui já significa "as tentativas do servidor
     * acabaram". O "Tentar novamente" continua existindo porque ele reprocessa a
     * partir do transcript preservado, que é um caminho de verdade.
     *
     * Recusa por FRANQUIA não. Ela é definitiva até virar o mês, então oferecer
     * "Tentar novamente" ali é oferecer um botão que só repete a negativa. O que
     * resta é o registro manual — e ele vira a ação PRIMÁRIA, não a alternativa.
     */
    if (snap.aiQuotaBlocked) {
      return (
        <FranquiaEsgotadaCard
          descricao={`${
            snap.error ??
            "Este áudio não foi processado porque a franquia de consultas com IA do mês acabou."
          } A franquia volta em ${aiQuotaResetLabel()}.`}
          onManual={abrirModoManual}
          manualPending={abrindoManual}
        />
      );
    }

    return (
      <ErrorCard
        title="O processamento falhou"
        description={
          snap.error ??
          "Não conseguimos gerar o rascunho. A transcrição (se concluída) foi preservada."
        }
        action={
          <div className="flex flex-wrap justify-center gap-2">
            {/*
              ⚠️ LEITURA, e o dado é contraintuitivo o bastante para ficar
              escrito: reprocessar custa chamada PAGA de IA, mas repetir NÃO a
              dispara duas vezes. `registerAiRetry` grava um `AiUsageEvent` com
              restrição de unicidade por rascunho, e a segunda tentativa devolve
              `allowed: false` **antes** do `retryDraft`. Por isso a frase pode
              afirmar e mandar tentar de novo — e por isso não há trava.
            */}
            <Button
              type="button"
              onClick={async () => {
                const res = await chamarAction(() => retryProcessing({ sessionId }), {
                  semResposta: ACAO_SEM_CONFIRMACAO,
                  rotulo: "scribe-reprocessar",
                });
                if (res && !res.ok) toast.error(res.error);
              }}
            >
              <RefreshCw aria-hidden className="size-4" strokeWidth={1.5} />
              Tentar novamente
            </Button>
            <Button
              type="button"
              variant="secondary"
              loading={abrindoManual}
              onClick={abrirModoManual}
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

  /* ── CAPTURANDO: quem grava vê o recorder; os outros esperam, COM saída ─ */

  if (snap.state === "CAPTURANDO") {
    const recordsHere = choseHere || deviceRecordsCapture(snap.captureMethod, isPairedDevice);
    if (recordsHere) {
      return (
        <Recorder
          sessionId={sessionId}
          patientName={patientName}
          onSent={onRecorderSent}
          onAiQuotaExhausted={() => setFranquiaAposGravar(true)}
        />
      );
    }
    // Não é este aparelho que grava (desktop esperando o celular, ou pós-F5 sem
    // pareamento). Antes ficava preso aqui sem botão — agora tem saída (B5).
    return (
      <WaitingCard
        title={snap.paired ? "Celular conectado, gravando por lá" : "Aguardando o celular…"}
        description={
          snap.paired
            ? "Quando a gravação terminar, o rascunho chega aqui automaticamente."
            : "Escaneie o QR abaixo no celular para gravar por lá, ou volte para escolher outro método."
        }
        extra={snap.paired ? undefined : <PairingQr sessionId={sessionId} />}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={async () => {
                /* LEITURA: a guarda `s.state !== "CAPTURANDO" || s.draftId` faz a
                   segunda tentativa ser RECUSADA com frase de gente. Converge. */
                const res = await chamarAction(() => reopenMethodChoice({ sessionId }), {
                  semResposta: ACAO_SEM_CONFIRMACAO,
                  rotulo: "scribe-voltar-escolha-metodo",
                });
                if (!res) return;
                if (!res.ok) return void toast.error(res.error);
                setChoseHere(false);
                setSnap((s) => ({
                  ...s,
                  state: "CONSENTIDA",
                  captureMethod: null,
                  paired: false,
                }));
              }}
            >
              Voltar a escolher o método
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="text-danger hover:bg-danger/10"
              onClick={descartar}
            >
              Descartar consulta
            </Button>
          </div>
        }
      />
    );
  }

  /* ── CONSENTIDA: escolha de método ─────────────────────────────────── */

  return (
    <MethodChooser
      sessionId={sessionId}
      aiQuota={aiQuota}
      isAdmin={isAdmin}
      onComputer={() => escolherMetodo("COMPUTADOR")}
      onCelular={() => escolherMetodo("CELULAR")}
      onDitar={() => escolherMetodo("DITADO")}
      onManual={abrirModoManual}
      manualPending={abrindoManual}
      onDiscard={descartar}
    />
  );
}

/**
 * Avisa a recusa pelo CANAL certo.
 *
 * ⚠️ Franquia esgotada saía por `toast.error`, e o sonner o anuncia como erro
 * (`richColors` pinta de vermelho, o leitor de tela ouve "erro"). Mas a D78 diz,
 * com estas palavras, que o limite atingido "é feature de produto, não erro de
 * sistema" — e as outras quatro superfícies desta feature já o tratam como aviso.
 * Um mesmo fato saindo como aviso em quatro lugares e como erro no quinto é a
 * contradição que faz o médico procurar defeito onde não há.
 *
 * ⚠️ Só a FRANQUIA muda de canal. "Sessão não encontrada." continua erro, porque
 * é erro.
 *
 * A redação vem de `aiQuotaRefusalMessage` (`lib/ai-quota-notice.ts`): ela tem
 * dois call-sites — esta tela e o `recorder.tsx` — e copiá-la para lá teria criado
 * a terceira redação divergente, que é o defeito que este sprint consolidou.
 */
function avisarRecusa(error: string): void {
  const mensagem = aiQuotaRefusalMessage(error);
  if (error === AI_QUOTA_ERROR) {
    toast.warning(mensagem);
    return;
  }
  toast.error(mensagem);
}

/* ── QR de pareamento (reutilizado no seletor e no WaitingCard) ─────────── */

/** Gera o token de pareamento e mostra o QR (celular abre via ?t=token). */
function PairingQr({ sessionId }: { sessionId: string }) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrLink, setQrLink] = useState<string | null>(null);
  const [qrExpired, setQrExpired] = useState(false);

  const generateQr = useCallback(async () => {
    setQrExpired(false);
    /*
     * ⚠️ Este é o único da fatia que NÃO é arrow inline em `onClick` — e ele tem
     * DOIS chamadores: o `useEffect` de montagem (`void generateQr()`) e o botão
     * "QR expirou. Gerar novo". Pelo efeito, a rejeição não deixava botão preso:
     * derrubava a RAIZ, com a tela do encontro inteira em branco.
     *
     * Classe de LEITURA: `createPairingToken` ROTACIONA o hash do token em vez de
     * acumular — sempre existe no máximo um pareamento válido, e repetir só troca
     * qual QR vale. É por isso que gerar de novo é seguro de sugerir.
     */
    const res = await chamarAction(() => createPairingToken({ sessionId }), {
      semResposta: ACAO_SEM_CONFIRMACAO,
      rotulo: "scribe-gerar-pareamento",
    });
    if (!res) return;
    if (!res.ok || !res.data) {
      toast.error(res.ok ? "Falha ao gerar QR." : res.error);
      return;
    }
    const url = `${window.location.origin}/encontros/${sessionId}?t=${res.data.token}`;
    setQrLink(url);
    setQrDataUrl(await QRCode.toDataURL(url, { margin: 1, width: 220 }));
    setTimeout(() => setQrExpired(true), 10 * 60_000); // expira em 10 min
  }, [sessionId]);

  useEffect(() => {
    void generateQr();
  }, [generateQr]);

  return (
    <div className="flex flex-col items-center gap-2">
      {qrDataUrl && !qrExpired ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={qrDataUrl}
          alt="QR code para abrir esta consulta no celular"
          className="rounded-md border border-border"
        />
      ) : qrExpired ? (
        <Button type="button" variant="secondary" size="md" onClick={generateQr}>
          <RefreshCw aria-hidden className="size-4" strokeWidth={1.5} />
          QR expirou. Gerar novo
        </Button>
      ) : (
        <Skeleton className="size-[220px] rounded-md" />
      )}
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
  );
}

/* ── Escolha de captura (3 opções + QR) ─────────────────────────────────── */

// Exportado para o runner de componente (D47) provar a semântica dos títulos
// dos cartões (headings nível 3). Continua um subcomponente interno da tela.
export function MethodChooser({
  sessionId,
  aiQuota,
  isAdmin,
  onComputer,
  onCelular,
  onDitar,
  onManual,
  manualPending,
  onDiscard,
}: {
  sessionId: string;
  /** Ver a prop homônima do `SessionClient`: os três números, não um booleano. */
  aiQuota: AiQuotaView;
  isAdmin: boolean;
  onComputer: () => Promise<void>;
  onCelular: () => Promise<void>;
  onDitar: () => Promise<void>;
  onManual: () => void | Promise<void>;
  /**
   * A trava do "Digitar o prontuário", enquanto `startManualEntry` está em voo.
   *
   * ⚠️ **OBRIGATÓRIA, não opcional** — a razão é a mesma que tornou `aiQuota`
   * obrigatória logo acima: prop opcional de trava degrada em silêncio para
   * "sem trava", que é exatamente o estado que a **B446** veio consertar, e quem
   * esquecesse não quebraria nada. Aqui quem esquece não compila.
   *
   * ⛔ Ela vem de FORA porque quem sabe o desfecho é quem chama a action: este
   * componente não tem como distinguir sucesso (que navega e mantém a trava) de
   * recusa (que a solta).
   */
  manualPending: boolean;
  onDiscard: () => void | Promise<void>;
}) {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    setIsMobile(window.matchMedia("(max-width: 767px)").matches);
  }, []);

  const aiBlocked = aiQuota.exhausted;
  const aviso = aiQuotaWarning(aiQuota);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <h2 className="text-center text-h2 text-text">Como registrar?</h2>

      {/*
        BLOQUEIO POR FRANQUIA — as TRÊS coisas (D78, critério 1).

        Antes daqui a tela dizia só "esgotada", e o caminho do celular chegava a
        mostrar a string crua `franquia_ia_esgotada`. Faltavam as duas metades que
        transformam um erro em informação: QUANTAS o plano inclui (para a clínica
        saber se o problema é o plano ou o mês) e QUANDO volta (para ela saber se
        espera ou faz upgrade).

        `role="note"` e não o `role="alert"` padrão: a caixa está presente desde o
        primeiro render, então o leitor de tela a lê na ordem do documento de
        qualquer forma — interromper de forma assertiva a cada render seria o
        ruído que o B108 documenta no próprio componente.
      */}
      {aiBlocked && (
        <Alert variant="warning" role="note">
          {/*
            `aria-hidden`: o ícone repete o que o título ao lado diz (DS §4.1,
            regra 2). Contado no monorepo: 54 ícones filhos diretos de `<Alert>`,
            **45 com `aria-hidden` e 9 sem** — e os 9 são quase todos do `apps/web`
            (6 na cobrança, 1 no `encontros/novo`, 1 no `ticket-thread`; o admin
            tem 1). Estes dois eram do lote sem. Ver o achado do relatório: os 9
            restantes ficaram para o dono daqueles arquivos.

            `leading-snug` no título: o `AlertTitle` do DS traz `leading-none`,
            que serve a título de UMA linha. Em 375px este título quebra em DUAS
            (medido: 28px de altura para 14px de fonte com entrelinha de 14px), e
            aí as duas linhas se encostam. Ver o achado 🟡 do relatório: a
            correção definitiva é no `packages/ui/src/alert.tsx` e mexe em ~20
            call-sites, então aqui vai o remendo local.
          */}
          <Ban aria-hidden strokeWidth={1.5} />
          <AlertTitle as="h3" className="leading-snug">
            A franquia de consultas com IA do mês acabou
          </AlertTitle>
          <AlertDescription>
            <p>
              {aiQuota.limit !== null
                ? `Seu plano inclui ${aiQuota.limit} consultas com IA por mês, e elas já foram usadas.`
                : "As consultas com IA deste mês já foram usadas."}{" "}
              A franquia volta em <strong>{aiQuotaResetLabel()}</strong>.
            </p>
            <p className="mt-1.5">
              Até lá o <strong>registro manual continua liberado</strong> — a
              consulta acontece normalmente e você digita o prontuário.{" "}
              {isAdmin ? (
                <>
                  Para voltar a usar a IA ainda este mês,{" "}
                  {/*
                    ☠️ SUBLINHADO PERMANENTE, e não `hover:underline` — WCAG 1.4.1.
                    Este link mudou de fundo neste sprint: saiu do `Alert` cinza
                    (`bg-surface-2`, texto `--text`) para o âmbar. E ali o
                    `--primary` do link contra o `--warning-strong` do texto ao
                    redor dá **1,14:1 no claro e 1,04:1 no escuro** (medido na
                    folha compilada) — ou seja, o link e o texto têm praticamente
                    a MESMA luminosidade e só se distinguem por matiz. Para quem
                    tem deuteranopia, ou numa tela sob sol, o link desaparece no
                    parágrafo até alguém passar o mouse — e no celular não há
                    mouse. O sublinhado é o distintivo não-cromático, do mesmo
                    jeito que o call-site de referência do admin faz.
                  */}
                  <Link
                    href="/ajustes/cobranca"
                    className="font-semibold text-primary underline underline-offset-4"
                  >
                    faça upgrade do plano
                  </Link>
                  .
                </>
              ) : (
                "Para voltar a usar a IA ainda este mês, peça à gestão da clínica um upgrade do plano."
              )}
            </p>
          </AlertDescription>
        </Alert>
      )}

      {/*
        AVISO DE PROXIMIDADE — a partir de 75% do teto (D78, critério 3).

        Some quando a franquia esgota: aí quem fala é a caixa acima, e as duas
        juntas seriam o mesmo assunto dito duas vezes, com a de cima certa e esta
        desatualizada. E NUNCA aparece em plano sem teto — a conta que decide isso
        está em `aiQuotaWarning` (lib/ai-quota-notice.ts), com o motivo escrito lá.
      */}
      {aviso && (
        <Alert variant="warning" role="note">
          {/* `aria-hidden` e `leading-snug` pelos mesmos motivos da caixa acima. */}
          <TriangleAlert aria-hidden strokeWidth={1.5} />
          <AlertTitle as="h3" className="leading-snug">
            {aviso.remaining === 1
              ? "Resta 1 consulta com IA neste mês"
              : `Restam ${aviso.remaining} consultas com IA neste mês`}
          </AlertTitle>
          <AlertDescription>
            Seu plano inclui {aviso.limit} por mês e {aviso.used} já foram usadas.
            Quando acabarem, o registro manual continua liberado e a franquia volta
            em <strong>{aiQuotaResetLabel()}</strong>.
          </AlertDescription>
        </Alert>
      )}

      {/*
        ☠️ A ORDEM E O DESTAQUE DOS CARTÕES MUDAM QUANDO A FRANQUIA ACABA — e isto
        entrou pela auditoria de design deste sprint, com número medido.

        Em 375px (que é onde o scribe é usado, com paciente na sala) a grade é de
        UMA coluna e a tela de bloqueio inteira mede 1217px. O "Digitar o
        prontuário" — a ÚNICA ação possível na tela — ficava em y=1000, ou seja
        **244px abaixo da dobra útil** (756px, descontada a barra inferior fixa),
        atrás de três cartões sem botão que repetem a mesma frase. A tela
        cumpria o critério 2 no DOM e o enterrava no pixel.

        Três consequências, todas de ênfase — nenhuma muda comportamento:
        1. com a franquia esgotada, o cartão do registro manual vem PRIMEIRO;
        2. o destaque (`border-2`) vai para ele, e sai dos cartões mortos;
        3. o selo "Recomendado" desaparece do cartão do celular — recomendar o
           que a tela acabou de declarar indisponível é hierarquia invertida.
      */}
      {(() => {
        const cartaoCelular = (
          <section
            key="celular"
            className={cn(
              "flex flex-col rounded-lg bg-surface p-4",
              aiBlocked ? "border border-border" : "border-2 border-primary/40",
            )}
          >
            {/* Título do cartão como <h3> (não <p>): dá nome acessível à
                <section> e entra na lista de títulos do leitor de tela. O visual
                não muda — as classes de texto são as mesmas. */}
            <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-text">
              <Smartphone aria-hidden className="size-4 text-primary" strokeWidth={1.5} />
              Pelo celular
              {!aiBlocked && (
                <span className="rounded-full bg-sec-container px-2 py-0.5 text-[0.625rem] font-bold uppercase text-on-sec-container">
                  Recomendado
                </span>
              )}
            </h3>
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
                <Button type="button" className="mt-3 w-full" onClick={onCelular}>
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
                  <PairingQr sessionId={sessionId} />
                  <p aria-live="polite" className="text-xs text-muted">
                    Aguardando o celular…
                  </p>
                </div>
              </>
            )}
          </section>
        );

        const cartaoComputador = (
          <section
            key="computador"
            className="flex flex-col rounded-lg border border-border bg-surface p-4"
          >
            <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-text">
              <Laptop aria-hidden className="size-4 text-primary" strokeWidth={1.5} />
              Pelo computador
            </h3>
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
                <Button type="button" variant="tonal" className="mt-3 text-xs w-full" onClick={onComputer}>
                  Usar o microfone do PC
                </Button>
              </>
            )}
          </section>
        );

        const cartaoDitado = (
          <section
            key="ditado"
            className="flex flex-col rounded-lg border border-border bg-surface p-4"
          >
            <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-text">
              <Mic aria-hidden className="size-4 text-primary" strokeWidth={1.5} />
              Por ditado
            </h3>
            {aiBlocked ? (
              <p className="mt-2 flex-1 text-xs text-text-2">
                Indisponível este mês: a franquia de consultas com IA do plano
                acabou.
              </p>
            ) : (
              <>
                <p className="mt-2 flex-1 text-xs text-text-2">
                  Você narra o resumo da consulta (após o atendimento) e a IA
                  organiza no prontuário. Fala de um locutor só, não a conversa.
                </p>
                <Button type="button" variant="tonal" className="mt-3 text-xs w-full" onClick={onDitar}>
                  Ditar pelo microfone
                </Button>
              </>
            )}
          </section>
        );

        const cartaoManual = (
          <section
            key="manual"
            className={cn(
              "flex flex-col rounded-lg bg-surface p-4",
              aiBlocked ? "border-2 border-primary/40" : "border border-border",
            )}
          >
            <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-text">
              <Keyboard aria-hidden className="size-4 text-primary" strokeWidth={1.5} />
              Sem gravação
            </h3>
            <p className="mt-2 flex-1 text-xs text-text-2">
              Sem áudio: você digita os campos do prontuário direto na tela de
              revisão. Bom para retornos rápidos ou quando não dá para gravar.
            </p>
            {/*
              Com a franquia esgotada este é o único botão da grade, então ele é o
              primário — e a regra do DS §2.1 ("um primário por tela/seção")
              continua valendo, porque os outros três não têm botão nenhum. Com
              franquia disponível ele segue secundário: ali o primário é o
              "Gravar neste aparelho", que é o caminho recomendado.
            */}
            <Button
              type="button"
              variant={aiBlocked ? "primary" : "secondary"}
              className="mt-3 text-xs w-full"
              loading={manualPending}
              onClick={onManual}
            >
              Digitar o prontuário
            </Button>
          </section>
        );

        return (
          <div className="w-full grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {aiBlocked
              ? [cartaoManual, cartaoCelular, cartaoComputador, cartaoDitado]
              : [cartaoCelular, cartaoComputador, cartaoDitado, cartaoManual]}
          </div>
        );
      })()}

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

function WaitingCard({
  title,
  description,
  extra,
  action,
}: {
  title: string;
  description: string;
  extra?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div
      role="status"
      className="mx-auto flex w-full max-w-md flex-col items-center gap-3 rounded-xl border border-border bg-surface p-10 text-center"
    >
      <Smartphone aria-hidden className="size-8 text-primary" strokeWidth={1.5} />
      <h2 className="text-h2 text-text">{title}</h2>
      <p className="text-sm text-text-2">{description}</p>
      {extra}
      {action}
    </div>
  );
}

/**
 * A tela de "acabou a franquia, o caminho é o manual" — UMA fonte, dois caminhos.
 *
 * Chega aqui por dois lados: a recusa do WORKER (a sessão vai a FALHOU e o stream
 * marca `aiQuotaBlocked`) e a recusa do `finalizeRecording` DEPOIS de gravar (o
 * `Recorder` avisa o pai). Os dois merecem a mesma tela — o que muda é só a
 * descrição, porque num deles a consulta acabou de ser gravada.
 *
 * ⚠️ Componente compartilhado em vez de dois blocos parecidos: duas cópias desta
 * tela viveriam divergindo, que é o defeito que este sprint passou a sessão
 * inteira consolidando.
 */
function FranquiaEsgotadaCard({
  descricao,
  onManual,
  manualPending,
}: {
  descricao: string;
  /**
   * ⚠️ O handler vem do PAI, e o `sessionId` saiu daqui junto.
   *
   * Este cartão tinha a sua própria arrow `async` chamando `startManualEntry` —
   * a terceira redação da mesma decisão na mesma tela. Com o helper e a trava,
   * três cópias divergiriam na primeira vez que alguém editasse uma; é o achado
   * A14 na versão pequena.
   */
  onManual: () => void | Promise<void>;
  /** Ver a prop homônima do `MethodChooser`. */
  manualPending: boolean;
}) {
  return (
    <ErrorCard
      tone="notice"
      title="A franquia de consultas com IA do mês acabou"
      description={descricao}
      action={
        <div className="flex w-full flex-wrap justify-center gap-2">
          {/*
            `w-full sm:w-auto`: o rótulo tem 318px com o `whitespace-nowrap` do
            Button, e em 375px a área interna do cartão é de 247px (medido) — o
            botão vazava a folga do cartão e chegava a 12px da borda. Cheio no
            celular resolve sem encurtar o rótulo, que é o que diz a ação de
            verdade.
          */}
          <Button
            type="button"
            className="w-full sm:w-auto"
            loading={manualPending}
            onClick={onManual}
          >
            <Keyboard aria-hidden className="size-4" strokeWidth={1.5} />
            Registrar o prontuário manualmente
          </Button>
        </div>
      }
    />
  );
}

function ErrorCard({
  title,
  description,
  action,
  tone = "danger",
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  /**
   * `danger` = algo quebrou. `notice` = limite de plano atingido — é feature de
   * produto, não erro de sistema (D78, com estas palavras). Vermelho de erro num
   * bloqueio previsto e explicado faz o médico procurar defeito onde não há.
   */
  tone?: "danger" | "notice";
}) {
  const isNotice = tone === "notice";
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      {/*
        `p-6 sm:p-12` — o 48px era incondicional e é padding de desktop. Em 375px
        o cartão tem 343px de largura, então os 48px de cada lado deixavam 247px
        de coluna útil (medido): o título de 30px quebrava em QUATRO linhas e a
        ação primária não caberia na folga. 24px é o padding de card do DS §1.3;
        do `sm` para cima nada muda.
      */}
      <div
        className={cn(
          "mx-auto flex w-full max-w-lg flex-col items-center gap-4 rounded-xl border bg-surface p-6 text-center sm:p-12",
          isNotice ? "border-warning/40" : "border-danger/40",
        )}
      >
        {isNotice ? (
          <Ban aria-hidden className="size-12 text-warning-strong" strokeWidth={1.5} />
        ) : (
          <TriangleAlert aria-hidden className="size-12 text-danger" strokeWidth={1.5} />
        )}
        <h2 className="text-h1 text-text">{title}</h2>
        <p className="max-w-md break-words text-sm text-text-2">{description}</p>
        {action}
      </div>
    </div>
  );
}
