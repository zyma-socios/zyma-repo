"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { AlertTriangle, FileClock, PenLine } from "lucide-react";
import { toast } from "sonner";
import { PLANS, formatBRL, type BillingInterval, type PlanId } from "@repo/contracts";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Checkbox } from "@repo/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { Label } from "@repo/ui/label";
import { ALTERACAO_SEM_CONFIRMACAO, CONTA_SEM_CONFIRMACAO } from "@repo/contracts";
import { confirmPlanChange, planChangePreview } from "@/lib/actions/plan-change";
import { chamarAction } from "@/lib/chamar-action";
import type { PlanChangePreview } from "@/lib/plan-change";

/**
 * Conjunto vazio ESTÁVEL para o reset de `desativar`.
 *
 * `new Set()` produz um objeto novo a cada chamada, e o React re-renderiza mesmo
 * quando nada mudou de fato. Com uma referência fixa o reset vira idempotente:
 * montar o diálogo fechado, ou fechá-lo, não custa render nenhum. Nunca é
 * mutado — `toggle` sempre copia (`new Set(prev)`).
 */
const SEM_DESATIVACAO: Set<string> = new Set();

/**
 * Troca de plano para quem JÁ é assinante (Épico 21, 1.3.3).
 *
 * O fluxo tem duas telas porque tem duas decisões diferentes: "quanto passa a
 * custar" e, quando não cabe, "quem permanece atendendo". Misturar as duas
 * num diálogo só faria a segunda passar batida — e ela é a que tira o acesso
 * de um médico.
 *
 * Quem decide se a etapa 2 aparece é o SERVIDOR (`outcome.kind`).
 */

export function PlanChangeDialog({
  target,
  interval,
  onOpenChange,
}: {
  target: PlanId | null;
  interval: BillingInterval;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [preview, setPreview] = useState<PlanChangePreview | null>(null);
  const [desativar, setDesativar] = useState<Set<string>>(SEM_DESATIVACAO);
  const [aceitaPendencia, setAceitaPendencia] = useState(false);
  const [pending, startTransition] = useTransition();
  /**
   * A PRÉVIA NÃO VOLTOU — e sem este estado a tela MENTE.
   *
   * ☠️ **B446, fatia 8.** Sem `preview`, o corpo do diálogo diz *"Calculando o
   * impacto..."*, e ele dizia isso **para sempre** nos dois desfechos ruins: na
   * recusa (que só levantava um toast) e na rejeição (que não levantava nada). O
   * `Button` de confirmar nasce `disabled={!preview}`, então ninguém cobrava
   * duas vezes por causa disto — o preço era outro, e continua caro: quem abriu
   * o diálogo fica olhando uma promessa de cálculo que não está mais acontecendo.
   *
   * ⚠️ **A recusa cai no MESMO estado que a janela sem resposta**, de propósito e
   * com precedente medido: é a escolha do `imported-record-viewer` da fatia 5
   * (*"`null` cai no MESMO estado de erro que a recusa"*). O toast avisa na hora;
   * quem FICA na tela é este bloco, e é ele que oferece o gesto de repetir.
   */
  const [falhouAPrevia, setFalhouAPrevia] = useState(false);
  /**
   * O contador que faz o efeito rodar de novo — é o que torna *"tente de novo"*
   * EXECUTÁVEL nesta tela.
   *
   * ⛔ Sem ele a frase de leitura seria conselho vazio (a armadilha que a
   * `CONEXAO_SEM_RESPOSTA` já descreve): o gesto desta chamada é a MONTAGEM, e
   * sem gatilho a única saída seria fechar e reabrir o diálogo — que a frase não
   * tem como ensinar sem virar um manual.
   */
  const [tentativaDaPrevia, setTentativaDaPrevia] = useState(0);

  /*
   * Carrega o preview quando o plano de destino muda.
   *
   * ─── B67 ───────────────────────────────────────────────────────────────
   * Isto morava no CORPO da renderização, guardado por um `lastTarget`.
   * Ajustar estado na renderização é padrão legítimo do React, mas vale para
   * ESTADO DERIVADO; o que estava pendurado na guarda era um EFEITO (a chamada
   * da server action) + um `startTransition`, que o React proíbe na renderização
   * ("Cannot call startTransition while rendering"). A guarda não segurava: o
   * diálogo aberto disparava `planChangePreview` a cada ~460ms, para sempre.
   *
   * O `lastTarget` NÃO existe mais de propósito. A lista de dependências faz
   * exatamente o trabalho que ele tentava fazer, e manter os dois seria ter duas
   * guardas respondendo à mesma pergunta — uma delas divergiria.
   *
   * O preview também saiu do `startTransition`: é uma LEITURA que alimenta a
   * tela, e `pending` agora significa uma coisa só — a confirmação em voo.
   *
   * ─── Por que os três resets ficam AQUI, antes do early return ──────────
   * `preview`, `desativar` e `aceitaPendencia` descrevem UM plano de destino.
   * Sobreviver à troca significaria mostrar o preço de um plano sob o nome de
   * outro e — pior — levar para o destino novo o "entendo que esse trabalho fica
   * preso" que a gestão marcou olhando OUTRA lista de profissionais. Consentimento
   * não se herda.
   * Eles rodam para qualquer mudança de destino, `target → null` (fechar)
   * incluído, para que reabrir não pinte um frame com os números da sessão
   * anterior antes de virar "Calculando...". No fechamento isso não pisca nada:
   * o Dialog não tem animação de saída, então o conteúdo já está desmontado.
   */
  useEffect(() => {
    setPreview(null);
    setDesativar(SEM_DESATIVACAO);
    setAceitaPendencia(false);
    setFalhouAPrevia(false);

    // O diálogo existe fechado, com `target: null`. Sem destino não há o que pedir.
    if (!target) return;

    /*
     * Guarda de resposta fora de ordem. Trocar de destino rápido
     * (PRO → CLINICA → PRO) deixa mais de uma chamada em voo, e a mais LENTA
     * pode chegar por último. Sem esta flag, a resposta do destino ABANDONADO
     * sobrescreveria o preview certo — preço de um plano com o nome de outro,
     * numa tela de cobrança.
     */
    let cancelado = false;

    /*
     * ☠️ **B446, fatia 8 — o gesto aqui é a MONTAGEM, não um clique.**
     *
     * O `void (async () => …)()` descartava a promessa: rejeição num efeito de
     * componente de cliente não prende botão nenhum, ela **derruba a raiz** — a
     * mesma mecânica do `getImportedRecordUrl` da fatia 5 e do `generateQr` da
     * 4c. O diálogo inteiro (e a página de cobrança que o hospeda) sumiria.
     *
     * ✅ Classe de LEITURA, e o dado é a action inteira: `planChangePreview` faz
     * `getSubscription` + `previewPlanChange` e **não escreve linha nenhuma**.
     * Pedir a prévia duas vezes não mexe no plano nem gera cobrança, que é
     * exatamente o que a `CONTA_SEM_CONFIRMACAO` promete.
     */
    void chamarAction(() => planChangePreview(target), {
      semResposta: CONTA_SEM_CONFIRMACAO,
      rotulo: "plano-previa",
    }).then((res) => {
      if (cancelado) return;
      if (!res) return void setFalhouAPrevia(true);
      if (!res.ok) {
        toast.error(res.error);
        return void setFalhouAPrevia(true);
      }
      setPreview(res.data ?? null);
    });

    return () => {
      cancelado = true;
    };
  }, [target, tentativaDaPrevia]);

  function toggle(userId: string) {
    setDesativar((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  }

  /**
   * ☠️ **O CLIQUE MAIS CARO DA FAMÍLIA INTEIRA — B446, fatia 8.**
   *
   * Antes deste conserto, a rejeição dentro do `startTransition(async …)`
   * deixava: **nenhum toast**, o **diálogo ABERTO** e o botão voltando do
   * `isPending` com o mesmo destino selecionado. O gesto seguinte natural é
   * clicar em *"Mudar agora"* de novo — e essa é a segunda passagem pela
   * cobrança.
   *
   * 🔴 **Classe de ESCRITA, e sem atenuante — medido na action E no adapter**,
   * porque a regra manda ler os dois e nunca presumir idempotência:
   *   • `planChangeIntent.create` é **incondicional**: a segunda tentativa nasce
   *     como uma segunda linha de intenção.
   *   • caminho `immediate` (upgrade) → `stripe.subscriptions.update` com todos
   *     os itens atuais `deleted: true` mais os novos, e
   *     `proration_behavior: "create_prorations"`. **Não há chave de
   *     idempotência** em lugar nenhum do `stripe-payment.ts` — a segunda
   *     chamada é um segundo ciclo de proração sobre uma assinatura viva.
   *   • caminho `end_of_cycle` (downgrade) → `subscriptionSchedules.create({
   *     from_subscription })`, que o Stripe recusa quando já existe agendamento;
   *     a intenção morre em `FALHOU` e a tela lê *"Nada foi alterado na
   *     clínica."* — frase que, na REPETIÇÃO, é falsa.
   * ⛔ Por isso a frase não afirma falha e **não manda repetir**.
   *
   * 🔴 **O gesto FECHA o diálogo, e essa é a decisão desta superfície.** A
   * `ALTERACAO_SEM_CONFIRMACAO` manda *"confira nesta tela"*, e com o diálogo
   * por cima isso seria o conselho vazio que a `CONEXAO_SEM_RESPOSTA` descreve:
   * atrás dele está `/ajustes/cobranca`, que mostra o plano corrente e o alerta
   * de troca agendada — as duas evidências que respondem à pergunta. Fechar
   * torna a frase literalmente executável **e** tira da frente o botão que
   * cobraria de novo.
   *
   * ⚠️ **Custa a seleção de "quem permanece", e a troca foi pesada, não
   * ignorada.** A `CADASTRO_SEM_CONFIRMACAO` recusou fechar o diálogo dela
   * porque levaria junto o formulário digitado — aqui o que se perde são
   * caixas de seleção sobre uma lista que o servidor devolve de novo em
   * segundos, e refazê-las custa incomparavelmente menos que uma segunda
   * proração. Se a troca não aconteceu, reabrir é um clique.
   */
  function confirmar() {
    if (!target || !preview) return;
    startTransition(async () => {
      const res = await chamarAction(
        () =>
          confirmPlanChange({
            toPlan: target,
            interval,
            deactivateUserIds: [...desativar],
            acceptPendingWork: aceitaPendencia,
          }),
        {
          semResposta: ALTERACAO_SEM_CONFIRMACAO,
          rotulo: "plano-confirmar-troca",
          executarGesto: () => {
            onOpenChange(false);
            router.refresh();
          },
        },
      );
      if (!res) return;
      if (!res.ok) return void toast.error(res.error);
      /*
       * B69: "Plano alterado." era pretérito para algo ainda em curso — a
       * cobrança no Stripe só se confirma pelo webhook, segundos depois. O
       * plano novo JÁ vale (a action grava local antes de responder), então a
       * frase promete exatamente isso e nada além.
       */
      toast.success(
        preview.timing === "immediate"
          ? "Plano atualizado. A confirmação da cobrança chega em instantes."
          : "Troca agendada para o fim do ciclo. Dá para desfazer até lá.",
      );
      onOpenChange(false);
      router.refresh();
    });
  }

  const precisaEscolher = preview?.outcome.kind === "requires_choice";
  const ativos = preview?.professionals.filter((p) => p.seatState === "ACTIVE") ?? [];
  const restantes = ativos.length - desativar.size;
  const teto =
    preview?.outcome.kind === "requires_choice" ? preview.outcome.maxDoctors : null;
  const cabeAgora = !precisaEscolher || teto === null || restantes <= teto;

  // Alguém marcado tem trabalho clínico preso?
  const comPendencia = ativos.filter(
    (p) => desativar.has(p.userId) && p.draftsAwaitingReview + p.entriesAwaitingSignature > 0,
  );
  const bloqueadoPorAdmin = ativos.some((p) => desativar.has(p.userId) && p.lastAdmin);

  return (
    <Dialog open={!!target} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            Mudar para o plano {target ? PLANS[target].name : ""}
          </DialogTitle>
          <DialogDescription>
            {preview?.timing === "end_of_cycle"
              ? "Descer de plano vale no fim do ciclo já pago. Até lá nada muda."
              : "Subir de plano vale na hora, com cobrança proporcional."}
          </DialogDescription>
        </DialogHeader>

        {!preview ? (
          /* O estado de erro ANUNCIADO (WCAG 4.1.3): a troca de "calculando"
             para "não deu" é assíncrona e sem ela nenhum leitor de tela a lê. */
          falhouAPrevia ? (
            <div role="status" className="flex flex-col items-center gap-3 py-6">
              <p className="text-center text-sm text-text-2">
                Não foi possível calcular o impacto desta troca agora.
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setTentativaDaPrevia((t) => t + 1)}
              >
                Tentar de novo
              </Button>
            </div>
          ) : (
            <p className="py-6 text-center text-sm text-muted">Calculando o impacto...</p>
          )
        ) : (
          <div className="flex flex-col gap-4">
            <dl className="flex flex-col gap-2 rounded-md border border-border bg-surface-2 p-4 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-text-2">Nova mensalidade</dt>
                <dd className="font-bold tabular-nums">
                  {formatBRL(preview.newMonthlyCents)}/mês
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-text-2">Quando vale</dt>
                <dd className="font-medium">
                  {preview.timing === "immediate"
                    ? "Agora"
                    : preview.effectiveAt
                      ? format(new Date(preview.effectiveAt), "d 'de' MMMM", {
                          locale: ptBR,
                        })
                      : "No fim do ciclo"}
                </dd>
              </div>
              {preview.outcome.kind === "fits_with_extra" && (
                <p className="text-text-2">
                  {preview.outcome.extras} profissional(is) além dos inclusos,
                  a {formatBRL(preview.outcome.extraMonthlyCents)}/mês cada.
                </p>
              )}
            </dl>

            {/*
              ETAPA "QUEM PERMANECE" (1.3.4). Não é enfeite: o Épico 14 travou
              a aprovação de prontuário no autor, e a assinatura ICP no
              aprovador. Desativar alguém com pendência deixa aquele trabalho
              preso PERMANENTEMENTE — quem decide precisa ver antes.
            */}
            {precisaEscolher && (
              <div className="flex flex-col gap-3">
                <Alert variant="destructive">
                  <AlertTriangle strokeWidth={1.5} />
                  <AlertTitle>Escolha quem continua atendendo</AlertTitle>
                  <AlertDescription>
                    O plano {target ? PLANS[target].name : ""} comporta{" "}
                    {teto ?? "menos"} profissional(is), e a clínica tem{" "}
                    {ativos.length}. Quem for desmarcado perde o acesso quando a
                    troca valer. O registro e a autoria dos prontuários
                    permanecem.
                  </AlertDescription>
                </Alert>

                <ul className="flex flex-col gap-2">
                  {ativos.map((p) => {
                    const sai = desativar.has(p.userId);
                    const pendencia =
                      p.draftsAwaitingReview + p.entriesAwaitingSignature;
                    return (
                      <li
                        key={p.userId}
                        className="flex items-start gap-3 rounded-md border border-border p-3"
                      >
                        <Checkbox
                          id={`sai-${p.userId}`}
                          checked={sai}
                          disabled={p.lastAdmin}
                          onCheckedChange={() => toggle(p.userId)}
                          className="mt-0.5"
                        />
                        <Label
                          htmlFor={`sai-${p.userId}`}
                          className="min-w-0 flex-1 cursor-pointer font-normal"
                        >
                          <span className="block text-sm font-medium text-text">
                            {p.name}
                          </span>
                          <span className="block text-xs text-text-2">{p.email}</span>

                          {p.lastAdmin && (
                            <Badge variant="info" className="mt-1.5">
                              Única pessoa na gestão
                            </Badge>
                          )}

                          {pendencia > 0 && (
                            <span className="mt-1.5 flex flex-col gap-0.5">
                              {p.draftsAwaitingReview > 0 && (
                                <span className="flex items-center gap-1.5 text-xs text-warning">
                                  <FileClock aria-hidden className="size-3.5" strokeWidth={1.5} />
                                  {p.draftsAwaitingReview} rascunho(s) aguardando a revisão dele(a)
                                </span>
                              )}
                              {p.entriesAwaitingSignature > 0 && (
                                <span className="flex items-center gap-1.5 text-xs text-warning">
                                  <PenLine aria-hidden className="size-3.5" strokeWidth={1.5} />
                                  {p.entriesAwaitingSignature} prontuário(s) aguardando a assinatura dele(a)
                                </span>
                              )}
                            </span>
                          )}
                        </Label>
                        {sai && <Badge variant="danger">Perde o acesso</Badge>}
                      </li>
                    );
                  })}
                </ul>

                <p className="text-sm text-text-2">
                  Permanecem: <strong>{restantes}</strong>
                  {teto !== null && ` de ${teto} possíveis`}
                </p>

                {comPendencia.length > 0 && (
                  <label className="flex items-start gap-2 rounded-md border border-danger/40 bg-danger/5 p-3">
                    <Checkbox
                      checked={aceitaPendencia}
                      onCheckedChange={(v) => setAceitaPendencia(v === true)}
                      className="mt-0.5"
                    />
                    <span className="text-sm text-text">
                      Entendo que{" "}
                      {comPendencia.map((p) => p.name).join(", ")} tem trabalho
                      clínico pendente e que,{" "}
                      <strong>
                        sem acesso, ninguém mais pode revisar nem assinar por
                        ele(a)
                      </strong>
                      . Esse trabalho fica preso.
                    </span>
                  </label>
                )}
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            type="button"
            loading={pending}
            disabled={
              !preview ||
              !cabeAgora ||
              bloqueadoPorAdmin ||
              (comPendencia.length > 0 && !aceitaPendencia)
            }
            onClick={confirmar}
          >
            {preview?.timing === "immediate" ? "Mudar agora" : "Agendar a troca"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
