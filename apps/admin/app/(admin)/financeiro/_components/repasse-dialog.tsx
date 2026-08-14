"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Users } from "lucide-react";
import { centavosDeTexto } from "@repo/contracts";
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
import { registrarRepasseAction } from "@/lib/actions/finance";

/**
 * Registrar um repasse já feito (Sprint 9, D68).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O QUE ESTE FORMULÁRIO NÃO TEM, E A AUSÊNCIA É A DECISÃO
 *
 * Não há campo "valor sugerido", não há botão "calcular", não há percentual por
 * sócio. Distribuição de lucros e pró-labore têm tratamento fiscal distinto no
 * Brasil, e um número calculado aqui PARECERIA oficial sem ser — num painel
 * que três sócios usam para se acertar.
 *
 * A tela anota o que JÁ FOI repassado: quem, quanto, quando. O cálculo entra
 * quando o contador der a regra, e aí é decisão nova, não feature esquecida.
 */

const hojeEmSaoPaulo = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

export function RepasseDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  const [socio, setSocio] = useState("");
  const [valor, setValor] = useState("");
  const [data, setData] = useState(hojeEmSaoPaulo);
  const [nota, setNota] = useState("");

  const socioId = useId();
  const valorId = useId();
  const dataId = useId();
  const notaId = useId();

  const centavos = centavosDeTexto(valor);

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setErro(null);
      setSocio("");
      setValor("");
      setNota("");
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);

    if (centavos === null) {
      setErro("Valor inválido. Use o formato brasileiro, como 1.234,56.");
      return;
    }

    startTransition(async () => {
      const r = await registrarRepasseAction({
        partner: socio.trim(),
        amountCents: centavos,
        paidAt: `${data}T00:00:00.000Z`,
        note: nota.trim() || undefined,
      });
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
        <Button type="button" variant="secondary" size="md" className="w-full sm:w-auto">
          <Users aria-hidden className="size-4" strokeWidth={1.5} />
          Registrar repasse
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Registrar um repasse</DialogTitle>
          <DialogDescription>
            Anota o que já foi repassado. Esta tela não calcula quanto cada sócio
            deve receber — essa regra é do contador.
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
            <Label htmlFor={socioId}>Sócio</Label>
            <Input
              id={socioId}
              value={socio}
              onChange={(e) => setSocio(e.target.value)}
              maxLength={80}
              disabled={isPending}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={valorId}>Valor repassado</Label>
            <Input
              id={valorId}
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              placeholder="1.234,56"
              inputMode="decimal"
              disabled={isPending}
              aria-describedby={`${valorId}-ajuda`}
            />
            <p id={`${valorId}-ajuda`} className="text-xs text-muted">
              {centavos === null
                ? "Formato brasileiro: 1.234,56"
                : `Vai registrar ${new Intl.NumberFormat("pt-BR", {
                    style: "currency",
                    currency: "BRL",
                  }).format(centavos / 100)}`}
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={dataId}>Data do repasse</Label>
            <Input
              id={dataId}
              type="date"
              value={data}
              onChange={(e) => setData(e.target.value)}
              disabled={isPending}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={notaId}>Observação</Label>
            <Input
              id={notaId}
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              maxLength={280}
              disabled={isPending}
              placeholder="Pró-labore de agosto, distribuição do 1º semestre…"
            />
          </div>

          <DialogFooter>
            <Button
              type="submit"
              size="md"
              disabled={isPending || centavos === null || socio.trim().length < 2}
            >
              {isPending ? "Registrando…" : "Registrar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
