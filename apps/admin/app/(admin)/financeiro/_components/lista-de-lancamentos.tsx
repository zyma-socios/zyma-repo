"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Undo2 } from "lucide-react";
import { LEDGER_CATEGORY_LABEL, type LedgerCategory } from "@repo/contracts";
import { Alert, AlertDescription } from "@repo/ui/alert";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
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
import { estornarLancamentoAction, type LancamentoNaTela } from "@/lib/actions/finance";

/**
 * Os lançamentos do mês, UM A UM (Sprint 9, features 9.3 e 9.5).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O AGREGADO NÃO SUBSTITUI A LISTA
 *
 * O acceptance criterion é literal: "três recargas de IA no mesmo mês aparecem
 * como TRÊS lançamentos com motivo e data — nunca somadas". O quadro por
 * categoria responde "quanto gastamos com IA"; só esta lista responde "por que
 * recarregamos três vezes", que é o que o dono pediu em 07/08.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ESTORNADO CONTINUA VISÍVEL, RISCADO
 *
 * Sumir com a linha faria o total mudar sem explicação e apagaria o registro de
 * que alguém errou e corrigiu — que é metade do valor de um livro-caixa entre
 * sócios. O certo é mostrar o erro E a correção, com o motivo do estorno à
 * vista.
 */

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const money = (c: number) => BRL.format(c / 100);
const DIA = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "UTC" });

export function ListaDeLancamentos({ lancamentos }: { lancamentos: LancamentoNaTela[] }) {
  if (lancamentos.length === 0) {
    return <p className="text-small text-text-2">Nenhum lançamento neste mês.</p>;
  }

  return (
    <ul className="flex flex-col divide-y divide-border">
      {lancamentos.map((l) => (
        <LinhaDoLancamento key={l.id} lancamento={l} />
      ))}
    </ul>
  );
}

function LinhaDoLancamento({ lancamento: l }: { lancamento: LancamentoNaTela }) {
  const estornado = l.voidedAt !== null;
  const datasDiferentes = l.cashDate.getTime() !== l.competenceDate.getTime();

  return (
    <li className="flex flex-col gap-1 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="flex flex-wrap items-center gap-2">
          <span
            className={`break-words text-small ${estornado ? "text-muted line-through" : "text-text"}`}
          >
            {LEDGER_CATEGORY_LABEL[l.category as LedgerCategory]}
          </span>
          {l.source === "STRIPE" ? <Badge variant="neutral">do Stripe</Badge> : null}
          {/*
            ⚠️ O SELO DE MODO DE TESTE É OBRIGAÇÃO DA D68, E ELE FALHA FECHADO.
            
            A primeira versão perguntava `stripeMode === "test"` — ou seja,
            avisava só quando tinha CERTEZA. Campo nulo, ou valor que ninguém
            previu, passava sem aviso nenhum e a linha seguia exibindo "do
            Stripe" como se fosse dinheiro real. Aviso que falha para o lado
            silencioso é pior que aviso nenhum, porque cria confiança.
            
            Agora o `live` — o único valor que autoriza silêncio — é que fica no
            `if`, e TODO O RESTO avisa. É a mesma forma que o sprint 4 usa no
            badge de chave, e o gate de segurança apontou a divergência (B140).
          */}
          {l.source === "STRIPE" && l.stripeMode !== "live" ? (
            <Badge variant="warning">
              {l.stripeMode === "test" ? "modo de teste" : "origem não confirmada"}
            </Badge>
          ) : null}
          {estornado ? <Badge variant="neutral">estornado</Badge> : null}
        </span>
        <span
          className={`text-small tabular-nums ${estornado ? "text-muted line-through" : l.kind === "RECEITA" ? "text-primary" : "text-text"}`}
        >
          {l.kind === "RECEITA" ? "+" : "−"} {money(l.amountCents)}
        </span>
      </div>

      {l.description ? (
        <p className="break-words text-xs text-text-2">{l.description}</p>
      ) : null}

      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        <span className="tabular-nums">pago em {DIA.format(l.cashDate)}</span>
        {/*
          A segunda data só aparece quando DIFERE. Mostrar sempre "pago em X,
          consumido em X" treinaria o olho a ignorar as duas — e a divergência
          entre elas é justamente o que precisa saltar quando existe.
        */}
        {datasDiferentes ? (
          <span className="tabular-nums">consumido em {DIA.format(l.competenceDate)}</span>
        ) : null}
        {l.supplier ? <span className="break-words">{l.supplier}</span> : null}
      </p>

      {estornado ? (
        <p className="break-words text-xs text-warning-strong">
          Estornado: {l.voidReason ?? "sem motivo registrado"}
        </p>
      ) : (
        /*
         * ⚠️ SÓ LANÇAMENTO MANUAL PODE SER ESTORNADO PELA TELA. O que veio do
         * Stripe é reflexo de uma fatura paga; estorná-lo aqui faria o nosso
         * relatório divergir do que foi cobrado, e o conserto certo é no Stripe.
         */
        l.source === "MANUAL" && <EstornoDialog entryId={l.id} />
      )}
    </li>
  );
}

function EstornoDialog({ entryId }: { entryId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  const motivoId = useId();

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setErro(null);
      setMotivo("");
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    // Reentrância: o envio deixou de usar `disabled` enquanto a ação corre
    // (ver o rodapé) — a guarda faz o papel que ele fazia, sem levar o foco.
    if (isPending) return;
    setErro(null);
    startTransition(async () => {
      const r = await estornarLancamentoAction({ entryId, voidReason: motivo.trim() });
      if (r.ok) {
        onOpenChange(false);
        router.refresh();
        return;
      }
      setErro(r.error);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className="self-start">
          <Undo2 aria-hidden className="size-3.5" strokeWidth={1.5} />
          Estornar
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Estornar o lançamento</DialogTitle>
          {/*
            A frase explica por que não existe "excluir": livro-caixa em que se
            apaga linha não serve para transparência entre sócios. O certo é
            estornar e lançar de novo, deixando os dois registros.
          */}
          <DialogDescription>
            O lançamento continua visível, riscado e com o motivo. Nada é apagado —
            para corrigir o valor, estorne e lance de novo.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          {erro ? (
            <Alert variant="destructive">
              <CircleAlert aria-hidden />
              <AlertDescription>{erro}</AlertDescription>
            </Alert>
          ) : null}

          <div className="flex flex-col gap-1.5">
            {/*
              ⚠️ `required` NOS DOIS LADOS (WCAG 3.3.2) — gate de acessibilidade
              do sprint 9. A ajuda abaixo já dizia "Obrigatório", mas texto de
              apoio não é estado do campo: quem tabula direto para o `<input>`
              ouvia "editar texto" e nada mais.
            */}
            <Label htmlFor={motivoId} required>
              Por que está estornando?
            </Label>
            <Input
              id={motivoId}
              required
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              maxLength={280}
              disabled={isPending}
              placeholder="Valor digitado errado"
              aria-describedby={`${motivoId}-ajuda`}
            />
            <p id={`${motivoId}-ajuda`} className="text-xs text-muted">
              Obrigatório. Sem motivo, quem abrir o relatório em janeiro vê dois
              lançamentos que se anulam e nenhuma razão.
            </p>
          </div>

          <DialogFooter>
            {/*
              ⚠️ `loading`, NUNCA `disabled={isPending}` (Épico 25, WCAG 2.4.3).
              Aqui morde duas vezes: o diálogo devolve o foco ao gatilho ao
              fechar (`use-restore-focus.ts`), e um envio que já derrubou o foco
              no `<body>` deixa a pessoa sem lugar nenhum durante a espera. É a
              mesma conclusão do `announcement-actions.tsx`.
            */}
            <Button
              type="submit"
              size="md"
              loading={isPending}
              disabled={motivo.trim().length < 3}
            >
              Estornar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
