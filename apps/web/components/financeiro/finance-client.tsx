"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { BadgeDollarSign, Download, FileDown, Wallet } from "lucide-react";
import Papa from "papaparse";
import { toast } from "sonner";
import {
  APPT_TYPE_LABEL,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_LABEL,
  PaymentMethodSchema,
  PaymentStatusSchema,
  type ApptType,
  type AppointmentStatus,
  type PaymentMethod,
  type PaymentStatus,
} from "@repo/contracts";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import { issueReceipt, recordPayment } from "@/lib/actions/financeiro";
import { EmptyState } from "@/components/dashboard/empty-state";
import { MetricCard } from "@/components/dashboard/metric-card";

export interface FinanceRow {
  appointmentId: string;
  startsAtISO: string;
  patientId: string;
  patientName: string;
  doctorName: string;
  apptType: ApptType;
  apptStatus: AppointmentStatus;
  priceCents: number | null;
  paymentStatus: PaymentStatus | null;
  method: PaymentMethod | null;
  paidAtISO: string | null;
  hasReceipt: boolean;
}

const STATUS_BADGE: Record<PaymentStatus, "success" | "warning" | "neutral"> = {
  PAGO: "success",
  PENDENTE: "warning",
  ISENTO: "neutral",
};

const brl = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function FinanceClient({
  rows,
  doctors,
  cards,
  canRecord,
  canReceipt,
  periodo,
}: {
  rows: FinanceRow[];
  doctors: { id: string; name: string }[];
  cards: { recebidoCents: number; pendenteCents: number; realizadas: number } | null;
  canRecord: boolean;
  canReceipt: boolean;
  periodo: { deISO: string; ateISO: string };
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [target, setTarget] = useState<FinanceRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  function updateParams(patch: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === "" || value === "todos") params.delete(key);
      else params.set(key, value);
    }
    startTransition(() => {
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    });
  }

  function exportCsv() {
    const csv = Papa.unparse(
      rows.map((r) => ({
        data: format(new Date(r.startsAtISO), "dd/MM/yyyy HH:mm"),
        paciente: r.patientName,
        medico: r.doctorName,
        tipo: APPT_TYPE_LABEL[r.apptType],
        valor: r.priceCents !== null ? (r.priceCents / 100).toFixed(2) : "",
        status: r.paymentStatus ? PAYMENT_STATUS_LABEL[r.paymentStatus] : "",
        metodo: r.method ? PAYMENT_METHOD_LABEL[r.method] : "",
        pago_em: r.paidAtISO ? format(new Date(r.paidAtISO), "dd/MM/yyyy") : "",
      })),
    );
    // BOM explícito ("\uFEFF"): Excel pt-BR abre UTF-8 com acentos corretos.
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `financeiro-${periodo.deISO}-a-${periodo.ateISO}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function receipt(row: FinanceRow) {
    setBusyId(row.appointmentId);
    const res = await issueReceipt(row.appointmentId);
    setBusyId(null);
    if (!res.ok || !res.data) {
      toast.error(res.ok ? "Falha ao emitir." : res.error);
      return;
    }
    window.open(res.data.url, "_blank", "noopener");
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-5">
      {cards && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <MetricCard label="Recebido no período" value={brl(cards.recebidoCents)} />
          <MetricCard label="A receber (pendente)" value={brl(cards.pendenteCents)} />
          <MetricCard label="Consultas realizadas" value={cards.realizadas} />
        </div>
      )}

      {/* Filtros (estado na URL) */}
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          De
          <Input
            type="date"
            aria-label="Período de"
            className="w-36"
            defaultValue={searchParams.get("de") ?? periodo.deISO}
            onChange={(e) => updateParams({ de: e.target.value || null })}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          Até
          <Input
            type="date"
            aria-label="Período até"
            className="w-36"
            defaultValue={searchParams.get("ate") ?? periodo.ateISO}
            onChange={(e) => updateParams({ ate: e.target.value || null })}
          />
        </label>

        {doctors.length > 0 && (
          <Select
            value={searchParams.get("medico") ?? "todos"}
            onValueChange={(v) => updateParams({ medico: v })}
          >
            <SelectTrigger aria-label="Filtrar por médico" className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os médicos</SelectItem>
              {doctors.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <Select
          value={searchParams.get("status") ?? "todos"}
          onValueChange={(v) => updateParams({ status: v })}
        >
          <SelectTrigger aria-label="Filtrar por status" className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os status</SelectItem>
            {PaymentStatusSchema.options.map((s) => (
              <SelectItem key={s} value={s}>
                {PAYMENT_STATUS_LABEL[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={searchParams.get("metodo") ?? "todos"}
          onValueChange={(v) => updateParams({ metodo: v })}
        >
          <SelectTrigger aria-label="Filtrar por método" className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os métodos</SelectItem>
            {PaymentMethodSchema.options.map((m) => (
              <SelectItem key={m} value={m}>
                {PAYMENT_METHOD_LABEL[m]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button
          type="button"
          variant="secondary"
          size="md"
          className="ml-auto"
          onClick={exportCsv}
          disabled={rows.length === 0}
        >
          <FileDown aria-hidden className="size-4" strokeWidth={1.5} />
          Exportar CSV
        </Button>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={<Wallet strokeWidth={1.5} />}
          title="Nada por aqui no período"
          description="Consultas do período aparecem aqui com o status do honorário. Configure os preços default em Ajustes → Financeiro."
        />
      ) : (
        <ul
          aria-busy={isPending}
          className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface"
        >
          {rows.map((row) => (
            <li
              key={row.appointmentId}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4"
            >
              <div className="min-w-0 flex-1 basis-52">
                <p className="truncate font-semibold">
                  <Link
                    href={`/pacientes/${row.patientId}`}
                    className="rounded-sm underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {row.patientName}
                  </Link>
                </p>
                <p className="mt-0.5 text-xs text-text-2">
                  {format(new Date(row.startsAtISO), "d 'de' MMM · HH:mm", { locale: ptBR })}
                  {" · "}
                  {APPT_TYPE_LABEL[row.apptType]}
                  {" · "}
                  {row.doctorName}
                </p>
              </div>

              <div className="w-24 text-right font-semibold">
                {row.priceCents !== null ? brl(row.priceCents) : "—"}
              </div>

              <Badge
                variant={row.paymentStatus ? STATUS_BADGE[row.paymentStatus] : "neutral"}
              >
                {row.paymentStatus
                  ? `${PAYMENT_STATUS_LABEL[row.paymentStatus]}${row.method ? ` · ${PAYMENT_METHOD_LABEL[row.method]}` : ""}`
                  : "Sem lançamento"}
              </Badge>

              <div className="flex items-center gap-1.5">
                {canRecord && (
                  <Button
                    type="button"
                    variant={row.paymentStatus === "PAGO" ? "ghost" : "tonal"}
                    size="sm"
                    onClick={() => setTarget(row)}
                  >
                    <BadgeDollarSign aria-hidden className="size-4" strokeWidth={1.5} />
                    {row.paymentStatus === "PAGO" ? "Editar" : "Lançar"}
                  </Button>
                )}
                {canReceipt && row.paymentStatus === "PAGO" && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    loading={busyId === row.appointmentId}
                    onClick={() => receipt(row)}
                  >
                    <Download aria-hidden className="size-4" strokeWidth={1.5} />
                    Recibo
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <RecordPaymentDialog row={target} onOpenChange={() => setTarget(null)} />
    </div>
  );
}

/* ── Dialog de lançamento ─────────────────────────────────────────────── */

function RecordPaymentDialog({
  row,
  onOpenChange,
}: {
  row: FinanceRow | null;
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<PaymentStatus>("PAGO");
  const [method, setMethod] = useState<PaymentMethod>("PIX");
  const [price, setPrice] = useState("");
  const [loading, setLoading] = useState(false);

  // Reabre com os valores da linha selecionada.
  const [lastId, setLastId] = useState<string | null>(null);
  if (row && row.appointmentId !== lastId) {
    setLastId(row.appointmentId);
    setStatus(row.paymentStatus === "ISENTO" ? "ISENTO" : "PAGO");
    setMethod(row.method ?? "PIX");
    setPrice(row.priceCents !== null ? (row.priceCents / 100).toFixed(2) : "");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!row) return;
    const cents = price.trim()
      ? Math.round(Number(price.replace(",", ".")) * 100)
      : undefined;
    if (cents !== undefined && (Number.isNaN(cents) || cents < 0)) {
      toast.error("Valor inválido.");
      return;
    }
    setLoading(true);
    const res = await recordPayment({
      appointmentId: row.appointmentId,
      status,
      ...(status === "PAGO" ? { method } : {}),
      ...(cents !== undefined ? { priceCents: cents } : {}),
    });
    setLoading(false);
    if (!res.ok) return void toast.error(res.error);
    toast.success(
      status === "PAGO"
        ? "Pagamento registrado."
        : status === "ISENTO"
          ? "Consulta marcada como isenta."
          : "Lançamento atualizado.",
    );
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={!!row} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-text">Lançar honorário</DialogTitle>
          <DialogDescription>
            {row
              ? `${row.patientName} · ${format(new Date(row.startsAtISO), "d 'de' MMMM", { locale: ptBR })}`
              : null}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pay-status">Situação</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as PaymentStatus)}>
              <SelectTrigger id="pay-status" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PaymentStatusSchema.options.map((s) => (
                  <SelectItem key={s} value={s}>
                    {PAYMENT_STATUS_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {status === "PAGO" && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="pay-method">Forma de pagamento</Label>
              <Select value={method} onValueChange={(v) => setMethod(v as PaymentMethod)}>
                <SelectTrigger id="pay-method" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PaymentMethodSchema.options.map((m) => (
                    <SelectItem key={m} value={m}>
                      {PAYMENT_METHOD_LABEL[m]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {status !== "ISENTO" && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="pay-price">Valor (R$)</Label>
              <Input
                id="pay-price"
                inputMode="decimal"
                placeholder="Ex.: 350,00"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
              <p className="text-xs text-muted">
                Vazio = usa o valor já lançado ou o preço default do tipo.
              </p>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={loading}>
              Salvar lançamento
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
