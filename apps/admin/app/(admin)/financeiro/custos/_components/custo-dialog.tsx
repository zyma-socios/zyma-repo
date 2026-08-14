"use client";

import { useRef, useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Pencil } from "lucide-react";
import {
  COBRA_POR_FAIXA,
  COMPANY_COST_LABEL,
  COMPANY_COST_UNIDADE,
  centavosDeTexto,
  type CompanyCostKey,
} from "@repo/contracts";
import { Alert, AlertDescription } from "@repo/ui/alert";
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
import { salvarCustoAction } from "@/lib/actions/costs";
import { EditorDeFaixas, type LinhaDeFaixa } from "./editor-de-faixas";

/**
 * Definir um custo a partir de um mês (Sprint 12).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ISTO NÃO É "EDITAR". É "PASSAR A VALER".
 *
 * A palavra importa e está no título, no botão e na ajuda do campo de mês. A
 * regra de custo é versionada: salvar cria uma linha NOVA a partir do mês
 * escolhido, e o mês anterior fica como está — para sempre.
 *
 * Quem lê "editar" espera que o número mude em todo lugar, inclusive nos meses
 * já fechados. É exatamente o que NÃO acontece, e descobrir isso depois de
 * decidir um repasse seria caro. A tela precisa ensinar o modelo antes de a
 * pessoa salvar, não depois.
 */

/** O mês corrente em São Paulo — o padrão de "a partir de quando". */
function mesCorrente(): string {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  });
  return f.format(new Date()).slice(0, 7);
}

export function CustoDialog({
  chave,
  faixasAtuais,
}: {
  chave: CompanyCostKey;
  /** As faixas vigentes, para o formulário nascer no que já vale. */
  faixasAtuais: { minQty: number; unitCents: number }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const [validFrom, setValidFrom] = useState(mesCorrente);
  const [nota, setNota] = useState("");
  const [linhas, setLinhas] = useState<LinhaDeFaixa[]>([{ minQty: "1", preco: "" }]);
  const mesId = useId();
  const notaId = useId();
  const alertaRef = useRef<HTMLDivElement>(null);

  const porFaixa = COBRA_POR_FAIXA[chave];

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      /*
       * Ao ABRIR, o formulário nasce no que JÁ VALE. Começar em branco faria a
       * pessoa redigitar a tabela inteira para mudar um preço — e redigitar é
       * onde o erro de digitação nasce. Sem regra ainda, uma linha vazia.
       */
      setLinhas(
        faixasAtuais.length > 0
          ? faixasAtuais.map((f) => ({
              minQty: String(f.minQty),
              preco: (f.unitCents / 100).toFixed(2).replace(".", ","),
            }))
          : [{ minQty: "1", preco: "" }],
      );
      setValidFrom(mesCorrente());
      setNota("");
      setErro(null);
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isPending) return;
    setErro(null);

    const faixas = linhas.map((l, i) => ({
      minQty: i === 0 ? 1 : Number(l.minQty),
      /*
       * O "até" de cada faixa é derivado da seguinte — o editor não pede os
       * dois lados justamente para buraco e sobreposição não terem como
       * existir. A última é sempre aberta.
       */
      maxQty: linhas[i + 1] ? Number(linhas[i + 1]!.minQty) - 1 : null,
      unitCents: centavosDeTexto(l.preco) ?? 0,
    }));

    if (faixas.some((f) => f.unitCents === 0)) {
      setErro("Informe o preço de todas as faixas, no formato brasileiro (0,33).");
      requestAnimationFrame(() => alertaRef.current?.focus());
      return;
    }

    startTransition(async () => {
      const r = await salvarCustoAction({
        key: chave,
        validFrom,
        faixas,
        note: nota.trim() || undefined,
      });
      if (r.ok) {
        onOpenChange(false);
        router.refresh();
        return;
      }
      setErro(r.error);
      requestAnimationFrame(() => alertaRef.current?.focus());
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" variant="secondary" size="md" className="h-11 sm:h-10">
          <Pencil aria-hidden className="size-4" strokeWidth={1.5} />
          Definir
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{COMPANY_COST_LABEL[chave]}: a partir de quando</DialogTitle>
          {/*
            ⚠️ A DESCRIÇÃO ENSINA O MODELO ANTES DO ERRO ACONTECER. Sem ela, a
            pessoa espera que salvar mude o número em todo lugar — e descobre
            que não muda depois de ter decidido um repasse com o relatório
            antigo.
          */}
          <DialogDescription>
            Isto não altera o que já passou. Salvar cria uma regra que vale{" "}
            <strong>a partir</strong> do mês escolhido; os meses anteriores
            continuam com o custo que tinham.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          {erro ? (
            <Alert variant="destructive" ref={alertaRef} tabIndex={-1}>
              <CircleAlert aria-hidden />
              <AlertDescription>{erro}</AlertDescription>
            </Alert>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={mesId} required>
              Vale a partir de
            </Label>
            <Input
              id={mesId}
              type="month"
              required
              value={validFrom}
              onChange={(e) => setValidFrom(e.target.value)}
              aria-describedby={`${mesId}-ajuda`}
            />
            <p id={`${mesId}-ajuda`} className="text-xs text-muted">
              Já existe regra neste mês? Escolha o mês seguinte — o mesmo mês não
              pode ter dois preços.
            </p>
          </div>

          <EditorDeFaixas
            linhas={linhas}
            onChange={setLinhas}
            porFaixa={porFaixa}
            unidade={COMPANY_COST_UNIDADE[chave]}
            disabled={isPending}
          />

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={notaId}>Por que mudou</Label>
            <Input
              id={notaId}
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              maxLength={280}
              placeholder="A Anthropic subiu o preço do modelo"
              aria-describedby={`${notaId}-ajuda`}
            />
            <p id={`${notaId}-ajuda`} className="text-xs text-muted">
              Opcional, mas é o que responde “por que o custo subiu 40%?” daqui a
              um ano — quando ninguém mais lembrar.
            </p>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              size="md"
              className="h-11 sm:h-10"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" size="md" className="h-11 sm:h-10" loading={isPending}>
              Salvar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
