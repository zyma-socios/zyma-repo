"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Wallet } from "lucide-react";
import { toast } from "sonner";
import {
  APPT_TYPE_LABEL,
  ApptTypeSchema,
  CONTA_SEM_CONFIRMACAO,
  type ApptType,
} from "@repo/contracts";
import { Button } from "@repo/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@repo/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { Input } from "@repo/ui/input";
import { Label } from "@repo/ui/label";
import { setClinicPricing } from "@/lib/actions/financeiro";
import { chamarAction } from "@/lib/chamar-action";

/**
 * Ajustes → Financeiro (Épico 6): preços default por tipo de consulta.
 * Vazio = tipo sem financeiro (consulta nasce sem lançamento).
 */
export function PricingCard({
  initial,
}: {
  initial: Partial<Record<ApptType, number>>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Record<ApptType, string>>(() => {
    const out = {} as Record<ApptType, string>;
    for (const t of ApptTypeSchema.options) {
      const cents = initial[t];
      out[t] = cents !== undefined ? (cents / 100).toFixed(2) : "";
    }
    return out;
  });
  const [loading, setLoading] = useState(false);

  /**
   * ☠️ **B446, fatia 8.**
   *
   * ✅ **CONVERGE**: `setClinicPricing` faz `upsert` por
   * `(tenantId, apptType)` para os preenchidos e `deleteMany` para os vazios —
   * a segunda chamada com o mesmo formulário escreve exatamente o mesmo estado.
   * Sobra uma segunda linha de `AuditLog`, que é verdadeira. ⚠️ E preço default
   * de consulta **não é cobrança da Zyma**: é honorário da clínica, aplicado a
   * agendamentos futuros; nada aqui toca o Stripe.
   *
   * ☠️ **A guarda `if (loading) return` conserta uma trava que era PINTURA**: o
   * `Button` do DS neutraliza o `onClick` quando `loading`, mas o de salvar é
   * `type="submit"` e o formulário submetia assim mesmo — inclusive por Enter
   * em qualquer um dos campos de valor.
   */
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    const prices = ApptTypeSchema.options.map((apptType) => {
      const raw = values[apptType].trim();
      if (!raw) return { apptType, priceCents: null };
      const cents = Math.round(Number(raw.replace(",", ".")) * 100);
      return { apptType, priceCents: Number.isNaN(cents) ? null : cents };
    });
    setLoading(true);
    const res = await chamarAction(() => setClinicPricing({ prices }), {
      semResposta: CONTA_SEM_CONFIRMACAO,
      rotulo: "clinica-precos",
    });
    setLoading(false);
    if (!res) return;
    if (!res.ok) return void toast.error(res.error);
    toast.success("Preços atualizados.");
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="block w-full rounded-lg text-left focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
      >
        <Card className="cursor-pointer transition-colors hover:border-primary/40">
          <CardHeader>
            <div className="flex items-center gap-3">
              <Wallet className="size-5 text-primary" strokeWidth={1.5} />
              <div className="flex-1">
                <CardTitle>Financeiro</CardTitle>
                <CardDescription>
                  Preço default por tipo de consulta (honorários)
                </CardDescription>
              </div>
              <ChevronRight className="size-4 text-muted" strokeWidth={1.5} />
            </div>
          </CardHeader>
        </Card>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-text">Preços por tipo de consulta</DialogTitle>
            <DialogDescription>
              Aplicados automaticamente ao agendar (editável por consulta no
              Financeiro). Deixe vazio para não controlar honorário do tipo.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={submit} className="flex flex-col gap-4">
            {ApptTypeSchema.options.map((t) => (
              <div key={t} className="flex items-center justify-between gap-3">
                <Label htmlFor={`price-${t}`} className="flex-1">
                  {APPT_TYPE_LABEL[t]}
                </Label>
                <div className="relative w-36">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted">
                    R$
                  </span>
                  <Input
                    id={`price-${t}`}
                    inputMode="decimal"
                    placeholder="0,00"
                    className="pl-9 text-right"
                    value={values[t]}
                    onChange={(e) => setValues((v) => ({ ...v, [t]: e.target.value }))}
                  />
                </div>
              </div>
            ))}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" loading={loading}>
                Salvar preços
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
