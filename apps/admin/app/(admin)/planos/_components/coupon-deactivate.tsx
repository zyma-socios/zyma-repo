"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Ban } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@repo/ui/alert-dialog";
import { resumoDoCupom, type AdminCouponRow } from "@repo/contracts";
import { deactivateCoupon } from "@/lib/actions/coupons";
import {
  COUPON_ERROR_TITLE,
  formatarDataDoCupom,
  reenvioSeguroDepoisDe,
} from "./coupons-format";
import type { AdminActionErrorCode } from "@/lib/actions/clients";

/**
 * Desativar um cupom, com a confirmação que a SPEC crava.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A FRASE QUE ESTE DIÁLOGO EXISTE PARA DIZER
 *
 * Desativar seta `active=false` no PROMOTION CODE — fecha a porta de entrada e
 * mais nada. Quem já resgatou MANTÉM o desconto nas cobranças seguintes, porque
 * o desconto vive na assinatura, não no código.
 *
 * Sem essa frase, "desativar" lê-se como "parar de dar desconto", e a diferença
 * só aparece na fatura do mês seguinte — quando já não há o que fazer. O
 * docblock de `deactivateCoupon` pede isto "com todas as letras"; aqui elas
 * estão, e o botão diz "Impedir novos usos" em vez de "Desativar" pelo mesmo
 * motivo: o rótulo do botão é o que a pessoa lê por último, e é ele que fica na
 * memória.
 *
 * ⚠️ NUNCA "excluir". Deletar o Coupon no Stripe mexeria na regra de desconto
 * que as assinaturas vigentes apontam — a operação destrutiva de verdade, e ela
 * não existe nesta tela por decisão (`deactivateCoupon` nunca deleta).
 */
export function CouponDeactivate({ cupom }: { cupom: AdminCouponRow }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [erro, setErro] = useState<{ code: AdminActionErrorCode; mensagem: string } | null>(
    null,
  );

  function onOpenChange(next: boolean) {
    if (next) setErro(null);
    setOpen(next);
  }

  function confirmar() {
    setErro(null);
    startTransition(async () => {
      const resultado = await deactivateCoupon({ promotionCode: cupom.promotionCode });
      if (resultado.ok) {
        setOpen(false);
        // Reexecuta o server component: a linha volta com o estado novo, sem
        // reload e sem perder o recorte da URL.
        router.refresh();
        return;
      }
      setErro({ code: resultado.code, mensagem: resultado.error });
    });
  }

  const podeRepetir = erro === null || reenvioSeguroDepoisDe(erro.code);

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          // 44px no celular, 32px na linha da tabela. `size="sm"` sozinho daria
          // h-8 nos dois — abaixo do piso de toque do DS (§4.1, regra 4)
          // justamente onde o botão é o alvo principal do card. E `size="lg"`
          // sozinho engordaria a linha do desktop, onde o alvo é o mouse.
          className="h-11 sm:h-8"
          // O código no nome acessível: numa página de 20 linhas, vinte botões
          // chamados "Desativar" não dizem qual cupom cada um fecha.
          aria-label={`Impedir novos usos do cupom ${cupom.promotionCode}`}
        >
          <Ban aria-hidden className="size-4" strokeWidth={1.5} />
          Desativar
        </Button>
      </AlertDialogTrigger>

      {/*
        `max-h` + `overflow-y-auto` no call-site porque o `AlertDialogContent` do
        DS não os tem (o `Dialog` tem). Este é o diálogo mais alto do painel — a
        explicação sobre quem mantém o desconto ocupa três parágrafos, e com o
        alerta de erro ele passa da altura útil de um celular. Como o cartão é
        centrado por `-translate-y-1/2` e não rola, o que sairia da tela é o
        TOPO: o título e "Quem já resgatou MANTÉM o desconto" — exatamente a
        frase que este diálogo existe para dizer.

        A correção de raiz é subir isto para `packages/ui/src/alert-dialog.tsx`,
        que serve outros call-sites; está reportada, e mexer no componente
        compartilhado não cabe neste sprint.
      */}
      <AlertDialogContent className="max-h-[90dvh] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>
            Impedir novos usos do cupom{" "}
            {/* 40 caracteres de fonte mono sem espaço (`COUPON_CODE_MAX`) é o
                texto mais largo que este diálogo pode receber. */}
            <span className="break-all">{cupom.promotionCode}</span>?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {/* O resumo em português também aqui: confirmar QUAL cupom se está
                fechando exige ler o que ele faz, não só o código. É a mesma
                função do contrato que monta a frase da criação. */}
            Este cupom dá {resumoDoCupom(cupom, formatarDataDoCupom)}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="flex flex-col gap-3 rounded-md border border-border bg-surface-2 p-4">
          <p className="text-small font-semibold text-text">
            Quem já resgatou MANTÉM o desconto.
          </p>
          <p className="text-small text-text-2">
            Desativar fecha a porta de entrada: ninguém mais consegue aplicar o
            código <span className="break-all">{cupom.promotionCode}</span> num
            checkout novo. As{" "}
            {cupom.resgates === 1 ? "1 assinatura que já usou" : `${cupom.resgates} assinaturas que já usaram`}{" "}
            continuam com o desconto exatamente como está — isto não cancela
            cobrança com desconto de ninguém.
          </p>
          <p className="text-small text-text-2">
            O cupom não é apagado, e a ação fica registrada na auditoria com quem
            a fez.
          </p>
        </div>

        {erro && (
          <Alert variant="destructive">
            <CircleAlert aria-hidden />
            <AlertTitle>{COUPON_ERROR_TITLE[erro.code]}</AlertTitle>
            <AlertDescription>{erro.mensagem}</AlertDescription>
          </Alert>
        )}

        <AlertDialogFooter>
          {/* `h-11` no celular nos DOIS: o piso de toque vale para a ação
              destrutiva (DS §2.1), e alturas diferentes empilhadas no mobile
              ficariam tortas. */}
          <AlertDialogCancel disabled={isPending} className="h-11 sm:h-10">
            {podeRepetir ? "Cancelar" : "Fechar"}
          </AlertDialogCancel>
          {/*
            Botão comum, NÃO `<AlertDialogAction>`: o `Action` do Radix fecha o
            diálogo ao clicar, e aqui o erro precisa aparecer DENTRO dele — um
            502 do Stripe com o diálogo já fechado viraria uma tela que não mudou
            e não explicou por quê.

            Some quando repetir não é seguro (`internal`): a mensagem do servidor
            manda conferir a lista, e deixar o botão ali convida exatamente a
            ação que ela desaconselha.
          */}
          {podeRepetir && (
            <Button
              type="button"
              variant="destructive"
              size="md"
              className="h-11 sm:h-10"
              loading={isPending}
              onClick={confirmar}
            >
              Impedir novos usos
            </Button>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
