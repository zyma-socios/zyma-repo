"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { PLANS, formatBRL, type PlanId } from "@repo/contracts";
import { Button } from "@repo/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { Label } from "@repo/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import { Textarea } from "@repo/ui/textarea";
import { CONTA_SEM_CONFIRMACAO } from "@repo/contracts";
import { cancelSubscription } from "@/lib/actions/plan-change";
import { chamarAction } from "@/lib/chamar-action";

const MOTIVOS = [
  { value: "preco", label: "O preço não cabe agora" },
  { value: "pouco_uso", label: "Usei pouco" },
  { value: "faltou_recurso", label: "Faltou algo que eu precisava" },
  { value: "trocou_ferramenta", label: "Fui para outra ferramenta" },
  { value: "outro", label: "Outro motivo" },
] as const;

/**
 * Cancelamento na UI da Zyma (Épico 21, 1.3.1b).
 *
 * Está aqui e não no portal do Stripe porque cancelar tem consequência DENTRO
 * do produto: o gate fecha o app, e o médico precisa entender o que acontece
 * com o prontuário dos pacientes. Essa conversa o portal não tem como ter.
 *
 * **Sem padrão escuro.** O CDC exige que cancelar seja tão fácil quanto
 * assinar: a alternativa de downgrade é oferecida UMA vez, e o "não" é aceito
 * no mesmo clique. Sem telefonema, sem labirinto, sem "tem certeza?" três
 * vezes.
 */
export function CancelDialog({
  open,
  onOpenChange,
  currentPeriodEnd,
  planMenor,
  onEscolherDowngrade,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  currentPeriodEnd: Date | null;
  /** Plano menor que ainda comporta a clínica, quando existir. */
  planMenor: PlanId | null;
  onEscolherDowngrade: (plan: PlanId) => void;
}) {
  const router = useRouter();
  const [motivo, setMotivo] = useState<string>("");
  const [comentario, setComentario] = useState("");
  const [pending, startTransition] = useTransition();

  /**
   * ☠️ **B446, fatia 8 — e o desfecho antigo era o pior tipo de silêncio.**
   *
   * A rejeição dentro do `startTransition(async …)` não deixava toast, mantinha
   * o diálogo aberto e devolvia o botão vermelho *"Cancelar assinatura"* ao
   * estado de repouso. Quem acabou de decidir cancelar e não recebeu resposta
   * clica de novo — e sem saber se a primeira pegou.
   *
   * ✅ **Classe de LEITURA, e o verbo engana como em toda esta família.**
   * `cancelSubscription` chama `cancelAtPeriodEnd`, que é
   * `stripe.subscriptions.update({ cancel_at_period_end: true })` — uma FLAG. A
   * segunda chamada escreve o mesmo `true` e o Stripe fica no mesmo estado.
   * ⛔ E o que mais assusta aqui é o que ela **não** faz: agendar cancelamento
   * **não emite fatura**, nem a primeira vez nem a segunda. Não há cobrança,
   * não há devolução, não há segundo agendamento — só uma linha a mais de
   * `AuditLog`, que é verdadeira (houve mesmo uma segunda tentativa) e que a
   * régua deste repositório já classificou: trilha não é registro da conta.
   *
   * ⛔ **Não manda conferir, e a razão é a mesma da
   * `CANCELAMENTO_SEM_CONFIRMACAO`**: no sucesso este diálogo se fecha e a
   * página se recarrega. Mandar olhar uma tela que está saindo — ou que está
   * atrás de um diálogo aberto — é o conselho vazio que a família combate.
   */
  function cancelar() {
    startTransition(async () => {
      const res = await chamarAction(
        () =>
          cancelSubscription({
            reason: motivo || undefined,
            comment: comentario.trim() || undefined,
          }),
        { semResposta: CONTA_SEM_CONFIRMACAO, rotulo: "assinatura-cancelar" },
      );
      if (!res) return;
      if (!res.ok) return void toast.error(res.error);
      toast.success("Cancelamento agendado para o fim do ciclo.");
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Cancelar a assinatura</DialogTitle>
          <DialogDescription>
            {currentPeriodEnd
              ? `Você continua com acesso até ${format(currentPeriodEnd, "d 'de' MMMM", { locale: ptBR })}, que é o fim do ciclo já pago.`
              : "Você continua com acesso até o fim do ciclo já pago."}
          </DialogDescription>
        </DialogHeader>

        {/*
          A RETENÇÃO, explicada ANTES de confirmar — não depois. O médico
          precisa ler isto na tela, não descobrir quando for procurar um
          prontuário antigo.
        */}
        <div className="flex flex-col gap-3 rounded-md border border-border bg-surface-2 p-4 text-sm">
          <p className="font-medium text-text">O que acontece com os prontuários</p>
          <p className="text-text-2">
            Eles <strong>não são apagados</strong>. A Resolução CFM 1.821/2007
            exige a guarda por 20 anos, e a clínica continua sendo a controladora
            desses dados. A Zyma mantém o registro guardado por esse prazo.
          </p>
          <p className="text-text-2">
            Para levar os dados, use <strong>Exportar o acervo da clínica</strong>{" "}
            nesta mesma página, antes de cancelar — sai um pacote com o registro
            de todos os pacientes, em formato aberto e em PDF. Reativando a
            assinatura, tudo volta a ficar acessível no app, sem perda.
          </p>
        </div>

        {/*
          A alternativa, oferecida UMA vez. Muita gente cancela por preço, não
          por produto — e não oferecer seria deixar dinheiro na mesa por
          omissão. Oferecer duas vezes seria padrão escuro.
        */}
        {planMenor && (
          <div className="flex flex-col gap-2 rounded-md border border-primary/40 bg-sec-container/25 p-4">
            <p className="text-sm text-text">
              Se for o preço, o plano{" "}
              <strong>{PLANS[planMenor].name}</strong> comporta a sua equipe
              atual por {formatBRL(PLANS[planMenor].monthlyCents)}/mês.
            </p>
            <div>
              <Button
                type="button"
                variant="tonal"
                size="md"
                onClick={() => {
                  onOpenChange(false);
                  onEscolherDowngrade(planMenor);
                }}
              >
                Ver o plano {PLANS[planMenor].name}
              </Button>
            </div>
          </div>
        )}

        {/* Motivo OPCIONAL: exigir seria atrito, e atrito para cancelar é o
            padrão escuro que o CDC proíbe. */}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cancel-motivo">
            Por que está cancelando? (opcional)
          </Label>
          <Select value={motivo} onValueChange={setMotivo}>
            <SelectTrigger id="cancel-motivo" className="w-full">
              <SelectValue placeholder="Prefiro não dizer" />
            </SelectTrigger>
            <SelectContent>
              {MOTIVOS.map((m) => (
                <SelectItem key={m.value} value={m.value}>
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cancel-comentario">Quer contar mais? (opcional)</Label>
          <Textarea
            id="cancel-comentario"
            rows={3}
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
            placeholder="O que faria você ficar?"
          />
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Voltar
          </Button>
          <Button
            type="button"
            variant="destructive"
            loading={pending}
            onClick={cancelar}
          >
            Cancelar assinatura
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
