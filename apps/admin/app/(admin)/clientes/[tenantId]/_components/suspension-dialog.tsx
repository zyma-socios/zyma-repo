"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, CirclePlay, CircleSlash } from "lucide-react";
import { Alert, AlertDescription } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import { Checkbox } from "@repo/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@repo/ui/dialog";
import { Input } from "@repo/ui/input";
import { Label } from "@repo/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import {
  SUSPENSION_CASE_REF_MAX,
  SUSPENSION_REASON_LABEL,
  SUSPENSION_REASON_NOTIFICA_CLINICA,
  SuspensionReasonSchema,
  type SuspensionReason,
  type TenantSuspensionView,
} from "@repo/contracts";
import { reactivateTenantAction, suspendTenantAction } from "@/lib/actions/suspension";

/**
 * Suspender e reativar uma clínica (Sprint 8, feature 8.4).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * DUAS ETAPAS, COMO A D51 FEZ PARA CUPOM — E AQUI É MAIS GRAVE
 *
 * Criar cupom errado custa dinheiro. Suspender errado tira de uma clínica o
 * acesso ao próprio prontuário, no meio de um dia de atendimento. A confirmação
 * em duas etapas existe pela mesma razão daquela, com o peso maior: a etapa 1
 * ESCOLHE, a etapa 2 MOSTRA O QUE VAI ACONTECER e só então libera o botão.
 *
 * ⚠️ A etapa 2 diz os TRÊS efeitos, e isso é requisito, não capricho de copy:
 * o que acontece com a COBRANÇA, que a clínica SERÁ AVISADA, e que ela CONTINUA
 * podendo exportar o acervo. Quem clica precisa saber os três ANTES — descobrir
 * depois que a cobrança parou (ou que não parou) é o tipo de surpresa que vira
 * chargeback.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O CARIMBO, E POR QUE ELE NASCE NA ETAPA 2
 *
 * `criadoEm` é o material da `idempotencyKey` que a action compõe. Ele é
 * carimbado ao ENTRAR na etapa 2, e não a cada clique:
 *
 *   • RETRY do mesmo submit reenvia o carimbo IDÊNTICO → mesma chave → o Stripe
 *     devolve o resultado da primeira chamada em vez de pausar de novo;
 *   • VOLTAR para a etapa 1 e reconfirmar é uma decisão NOVA → carimbo novo.
 *
 * É a mesma semântica que `cupons-editor` estabeleceu e que os testes de lá
 * fixaram.
 */
export function SuspensionDialog({
  tenantId,
  clinicName,
  suspensao,
}: {
  tenantId: string;
  clinicName: string;
  /** `null` = clínica ativa → o botão suspende. Caso contrário, reativa. */
  suspensao: TenantSuspensionView | null;
}) {
  return suspensao ? (
    <ReactivateDialog tenantId={tenantId} clinicName={clinicName} />
  ) : (
    <SuspendDialog tenantId={tenantId} clinicName={clinicName} />
  );
}

/* ── Suspender ────────────────────────────────────────────────────────── */

function SuspendDialog({ tenantId, clinicName }: { tenantId: string; clinicName: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [etapa, setEtapa] = useState<1 | 2>(1);
  const [reason, setReason] = useState<SuspensionReason | "">("");
  const [caseRef, setCaseRef] = useState("");
  const [criadoEm, setCriadoEm] = useState<string | null>(null);
  /** B88: a etapa 2 só confirma depois que esta caixa é marcada. */
  const [confirmado, setConfirmado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  /*
   * ⚠️ O FOCO PRECISA SAIR DO BOTÃO AO TROCAR DE ETAPA (gate 8, acessibilidade).
   *
   * As duas etapas renderizam o MESMO par de botões na mesma posição do
   * `DialogFooter`, então o React reconcilia por posição e reaproveita o nó
   * `<button>`: medido em jsdom, o elemento de "Revisar" e o de "Suspender
   * agora" são o mesmo objeto DOM, e ele CONTINUA COM O FOCO depois da troca.
   *
   * Consequência para quem usa teclado: apertar Enter em "Revisar" deixa o foco
   * sobre um botão que passou a se chamar "Suspender agora" — um Enter repetido
   * (tecla segurada) confirma a suspensão sem que a etapa 2 tenha sido lida. A
   * confirmação em duas etapas, que é a mitigação inteira desta tela, colapsa.
   *
   * Para leitor de tela há um segundo defeito no mesmo lugar: o nome acessível
   * do elemento focado muda sozinho e os três efeitos (que entram ACIMA do foco)
   * nunca são anunciados.
   *
   * Mover o foco para o corpo da etapa resolve os dois: o Enter repetido não
   * acerta mais nada, e a leitura recomeça no texto novo. `tabIndex={-1}` +
   * `focus-visible:outline-none` é o mesmo molde do `<main>` do skip link do
   * painel — foco programático não casa `:focus-visible`, então não aparece anel.
   *
   * O `etapaAnterior` existe porque o conteúdo do diálogo REMONTA a cada
   * abertura (ele vive no `Portal` do Radix) e o `onOpenChange` devolve a etapa
   * para 1. Sem ele, reabrir depois de ter chegado à etapa 2 contaria como
   * "troca de etapa" e roubaria o foco que o próprio Radix acabou de posicionar.
   */
  const corpoDaEtapaRef = useRef<HTMLDivElement>(null);
  const etapaAnterior = useRef<1 | 2>(1);
  useEffect(() => {
    if (etapa === etapaAnterior.current) return;
    etapaAnterior.current = etapa;
    corpoDaEtapaRef.current?.focus();
  }, [etapa]);

  function onOpenChange(next: boolean) {
    if (next) {
      // Toda abertura começa do zero: diálogo que reabre com a escolha anterior
      // preenchida convida a confirmar sem reler.
      setEtapa(1);
      etapaAnterior.current = 1;
      setReason("");
      setCaseRef("");
      setCriadoEm(null);
      setConfirmado(false);
      setErro(null);
    }
    setOpen(next);
  }

  function irParaRevisao() {
    if (!SuspensionReasonSchema.safeParse(reason).success) return;
    setCriadoEm(new Date().toISOString());
    // A caixa nasce desmarcada a CADA entrada na etapa 2 — voltar, mudar o
    // motivo e avançar de novo é uma decisão nova, e um "sim" herdado da
    // decisão anterior é exatamente o que o B88 fechou.
    setConfirmado(false);
    setEtapa(2);
  }

  function confirmar() {
    if (!reason || !criadoEm) return;
    setErro(null);
    startTransition(async () => {
      const r = await suspendTenantAction({
        tenantId,
        reason,
        caseRef: caseRef.trim() || undefined,
        criadoEm,
      });
      if (r.ok) {
        setOpen(false);
        router.refresh();
        return;
      }
      setErro(r.error);
    });
  }

  const escolhido = reason || null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          size="lg"  /* B106: 44px, a régua do AGENTS §6 e do DS §2.1. `md` é h-10
                       (40px) — passa o piso de PONTEIRO da WCAG 2.5.8 (24px) e
                       reprova a régua do projeto, que é de DEDO. A grade de duas
                       colunas do cabeçalho já dizia dar "alvo de toque maior nos
                       dois", mas só cresceu a LARGURA; a altura, que é a dimensão
                       curta, ficou para trás. */
          aria-label="Suspender clínica"
          className="w-full sm:w-auto"
        >
          <CircleSlash aria-hidden className="size-4" strokeWidth={1.5} />
          {/*
            ⚠️ RÓTULO CURTO ATÉ `sm`, E O NOME ACESSÍVEL FIXO NO `aria-label`.

            Em 375px os dois botões desta tela somavam ~348px de largura
            intrínseca contra ~343px disponíveis — cinco pixels, o bastante para
            o `flex-wrap` empilhar um sobre o outro e espremer ambos no canto.
            Cortar para o VERBO faz o par caber lado a lado, que é como ele deve
            ser lido: duas ações irmãs, uma tonal e uma destrutiva.

            O `aria-label` carrega o nome COMPLETO em qualquer viewport, porque
            `hidden` tira o texto da árvore de acessibilidade — sem ele, quem usa
            leitor de tela no celular ouviria só "Suspender", sem o objeto. É
            também o que mantém as buscas por `name:` dos testes determinísticas:
            no jsdom não há media query, então os dois `<span>` existem no DOM.
          */}
          <span className="sm:hidden">Suspender</span>
          <span className="hidden sm:inline">Suspender clínica</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {etapa === 1 ? "Suspender a clínica" : "Confirme o que vai acontecer"}
          </DialogTitle>
          <DialogDescription>
            {etapa === 1
              ? `O acesso de ${clinicName} à Zyma será cortado. Escolha o motivo — ele fica registrado na auditoria.`
              : "Leia os três efeitos antes de confirmar."}
          </DialogDescription>
        </DialogHeader>

        {erro && (
          <Alert variant="destructive">
            <CircleAlert aria-hidden />
            <AlertDescription>{erro}</AlertDescription>
          </Alert>
        )}

        {etapa === 1 ? (
          <div
            ref={corpoDaEtapaRef}
            tabIndex={-1}
            className="flex flex-col gap-4 focus-visible:outline-none"
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="motivo-suspensao" required>
                Motivo
              </Label>
              {/*
                Lista fechada, sem campo de texto (D62): a `AdminAuditLog` é
                append-only, então prosa gravada ali não se corrige depois — e é
                o lugar mais provável para alguém digitar nome de paciente.
              */}
              {/*
                `required` no Root do Radix é o que emite `aria-required="true"`
                no gatilho. Sem ele o `*` do `<Label required>` era um sinal
                exclusivamente VISUAL: quem usa leitor de tela não tinha como
                saber que o campo é obrigatório (WCAG 3.3.2). O botão "Revisar"
                já ficava desabilitado sem motivo escolhido, mas "controle
                desabilitado" não é a mesma informação que "campo obrigatório".
              */}
              <Select
                required
                value={reason}
                onValueChange={(v) => setReason(v as SuspensionReason)}
              >
                <SelectTrigger id="motivo-suspensao">
                  <SelectValue placeholder="Escolha o motivo" />
                </SelectTrigger>
                <SelectContent>
                  {SuspensionReasonSchema.options.map((codigo) => (
                    <SelectItem key={codigo} value={codigo}>
                      {SUSPENSION_REASON_LABEL[codigo]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="caseref-suspensao">Referência do caso (opcional)</Label>
              <Input
                id="caseref-suspensao"
                value={caseRef}
                onChange={(e) => setCaseRef(e.target.value)}
                maxLength={SUSPENSION_CASE_REF_MAX}
                placeholder="Ex.: CHAMADO-1234"
                aria-describedby="caseref-ajuda"
              />
              <p id="caseref-ajuda" className="text-xs text-muted">
                Só o protocolo — número de chamado, ofício ou processo. A
                descrição do caso mora nele, não aqui.
              </p>
            </div>
          </div>
        ) : (
          <div
            ref={corpoDaEtapaRef}
            tabIndex={-1}
            className="flex flex-col gap-3 focus-visible:outline-none"
          >
            <p className="text-small text-text">
              <span className="font-medium">{clinicName}</span> será suspensa por{" "}
              <span className="font-medium">
                {escolhido ? SUSPENSION_REASON_LABEL[escolhido] : ""}
              </span>
              {caseRef.trim() ? ` (${caseRef.trim()})` : ""}.
            </p>

            <ul
              id="efeitos-da-suspensao"
              className="flex flex-col gap-2 rounded-md bg-surface-2 p-3 text-small text-text-2"
            >
              <li>
                <span className="font-medium text-text">A cobrança será pausada</span>{" "}
                no Stripe. A clínica não é cobrada enquanto durar a suspensão. Se
                ela não tiver assinatura ativa, não há o que pausar — e a tela
                dirá isso.
              </li>
              <li>
                {escolhido && SUSPENSION_REASON_NOTIFICA_CLINICA[escolhido] ? (
                  <>
                    <span className="font-medium text-text">A clínica será avisada</span>{" "}
                    por e-mail, com o motivo em linguagem neutra. Os demais admins
                    também recebem aviso.
                  </>
                ) : (
                  <>
                    <span className="font-medium text-text">
                      A clínica NÃO será avisada
                    </span>{" "}
                    (conta de teste). Os demais admins recebem aviso mesmo assim.
                  </>
                )}
              </li>
              <li>
                <span className="font-medium text-text">
                  Ela continua podendo exportar o acervo clínico
                </span>{" "}
                e abrir chamado. Suspender tira a ferramenta, nunca o acervo.
              </li>
            </ul>

            {/*
              ⚠️ A CAIXA É O QUE FAZ A ETAPA 2 CONFIRMAR ALGUMA COISA (B88).

              Sem ela, a etapa 2 era texto e um botão — e o botão herdava o
              gesto da etapa 1: os dois rodapés ocupam a MESMA posição, então o
              cursor que clicou "Revisar" já está sobre "Suspender agora"
              (duplo-clique atravessa as duas etapas) e o foco continuava no
              mesmo nó DOM (Enter segurado, idem). A metade de teclado foi
              resolvida movendo o foco para o corpo da etapa; a de PONTEIRO só
              se resolve por desenho.

              O botão nasce DESABILITADO e é esta caixa que o habilita. Um
              clique herdado cai num botão inerte — e, diferente de uma trava
              temporal, isto EXPLICA por que existe: os três efeitos acima
              deixam de ser decoração e viram algo que a pessoa reconhece ter
              lido. Decisão do dono em 10/08/2026, entre três alternativas.

              O rótulo cita "os três efeitos acima" de propósito: uma caixa
              genérica ("confirmo") vira reflexo. Esta obriga a olhar para cima.
            */}
            <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-border p-3 text-small text-text">
              <Checkbox
                checked={confirmado}
                onCheckedChange={(v) => setConfirmado(v === true)}
                aria-describedby="efeitos-da-suspensao"
                className="mt-0.5"
              />
              <span>
                Li os três efeitos acima e quero suspender{" "}
                <span className="font-medium">{clinicName}</span>.
              </span>
            </label>
          </div>
        )}

        <DialogFooter>
          {etapa === 1 ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="md"
                onClick={() => setOpen(false)}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                size="md"
                onClick={irParaRevisao}
                disabled={!SuspensionReasonSchema.safeParse(reason).success}
              >
                Revisar
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="ghost"
                size="md"
                disabled={isPending}
                onClick={() => {
                  setConfirmado(false);
                  setEtapa(1);
                }}
              >
                Voltar
              </Button>
              {/*
                `disabled` até a caixa ser marcada — é ISTO que quebra o gesto
                herdado da etapa 1 (B88). Um duplo-clique vindo de "Revisar"
                acerta um botão inerte, e o `disabled` também o tira da ordem de
                foco, então o Enter segurado não tem onde cair.
              */}
              <Button
                type="button"
                size="md"
                loading={isPending}
                disabled={!confirmado}
                onClick={confirmar}
              >
                Suspender agora
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ── Reativar ─────────────────────────────────────────────────────────── */

/**
 * Reativar é UMA etapa, e a assimetria é deliberada: devolver acesso a quem
 * está sem ele não tem o custo de tirá-lo por engano. O que a tela precisa dizer
 * é o efeito na cobrança, que é o que volta junto.
 */
function ReactivateDialog({ tenantId, clinicName }: { tenantId: string; clinicName: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function confirmar() {
    setErro(null);
    startTransition(async () => {
      const r = await reactivateTenantAction({
        tenantId,
        criadoEm: new Date().toISOString(),
      });
      if (r.ok) {
        setOpen(false);
        router.refresh();
        return;
      }
      setErro(r.error);
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setErro(null);
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" size="lg" aria-label="Reativar clínica" className="w-full sm:w-auto">
          <CirclePlay aria-hidden className="size-4" strokeWidth={1.5} />
          {/* Mesmo corte do gatilho de suspender — ver a nota lá. */}
          <span className="sm:hidden">Reativar</span>
          <span className="hidden sm:inline">Reativar clínica</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reativar a clínica</DialogTitle>
          <DialogDescription>
            {clinicName} volta a ter acesso à Zyma, e a cobrança da assinatura é
            retomada.
          </DialogDescription>
        </DialogHeader>

        {erro && (
          <Alert variant="destructive">
            <CircleAlert aria-hidden />
            <AlertDescription>{erro}</AlertDescription>
          </Alert>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            size="md"
            disabled={isPending}
            onClick={() => setOpen(false)}
          >
            Cancelar
          </Button>
          <Button type="button" size="md" loading={isPending} onClick={confirmar}>
            Reativar agora
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
