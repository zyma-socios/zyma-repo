"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  BadgeDollarSign,
  Download,
  Paperclip,
  Pencil,
  RotateCcw,
  Trash2,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { PAYMENT_METHOD_LABEL } from "@repo/contracts";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import {
  getFinanceAttachmentUrl,
  issueReceipt,
  uploadFinanceAttachment,
} from "@/lib/actions/financeiro";
import { EmptyState } from "@/components/dashboard/empty-state";
import { InfoHint } from "@/components/dashboard/info-hint";
import {
  CancelTransactionDialog,
  EditTransactionDialog,
  SettleDialog,
} from "./transaction-dialogs";
import {
  brl,
  isOverdue,
  type AccountOption,
  type CategoryOption,
  type FinanceTxRow,
} from "./types";

/**
 * Lista do ledger compartilhada por "A receber" e "A pagar". As ações
 * disponíveis vêm por prop (papel + tipo): baixa/edição/estorno, recibo
 * (receitas pagas) e comprovante (despesas, gestão).
 */
export function LedgerList({
  rows,
  accounts,
  categories,
  canOperate,
  canReceipt,
  canAttach,
  emptyTitle,
  emptyDescription,
  emptyAction,
}: {
  rows: FinanceTxRow[];
  accounts: AccountOption[];
  categories: CategoryOption[];
  canOperate: boolean;
  canReceipt: boolean;
  canAttach: boolean;
  emptyTitle: string;
  emptyDescription: string;
  /** CTA do estado vazio (ex.: "Lançar receita"). */
  emptyAction?: React.ReactNode;
}) {
  const router = useRouter();
  const [settleTarget, setSettleTarget] = useState<FinanceTxRow | null>(null);
  const [editTarget, setEditTarget] = useState<FinanceTxRow | null>(null);
  const [cancelTarget, setCancelTarget] = useState<FinanceTxRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [attachTargetId, setAttachTargetId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function receipt(row: FinanceTxRow) {
    setBusyId(row.id);
    const res = await issueReceipt(row.id);
    setBusyId(null);
    if (!res.ok || !res.data) {
      toast.error(res.ok ? "Falha ao emitir." : res.error);
      return;
    }
    window.open(res.data.url, "_blank", "noopener");
    router.refresh();
  }

  async function openAttachment(row: FinanceTxRow) {
    setBusyId(row.id);
    const res = await getFinanceAttachmentUrl(row.id);
    setBusyId(null);
    if (!res.ok || !res.data) {
      toast.error(res.ok ? "Falha ao abrir." : res.error);
      return;
    }
    window.open(res.data.url, "_blank", "noopener");
  }

  function pickAttachment(row: FinanceTxRow) {
    setAttachTargetId(row.id);
    fileInputRef.current?.click();
  }

  async function onFileChosen(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !attachTargetId) return;
    const formData = new FormData();
    formData.set("transactionId", attachTargetId);
    formData.set("file", file);
    setBusyId(attachTargetId);
    const res = await uploadFinanceAttachment(formData);
    setBusyId(null);
    setAttachTargetId(null);
    if (!res.ok) return void toast.error(res.error);
    toast.success("Comprovante anexado.");
    router.refresh();
  }

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<Wallet strokeWidth={1.5} />}
        title={emptyTitle}
        description={emptyDescription}
        // "A receber" e "A pagar" são os dois vazios mais prováveis de um
        // cliente novo, e o texto até mencionava a ação sem oferecer o botão
        // (Épico 16, Bloco 3.4).
        action={emptyAction}
      />
    );
  }

  return (
    <>
      <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface">
        {rows.map((row) => {
          const overdue = isOverdue(row);
          const dateLabel =
            row.status === "REALIZADO" && row.paidAtISO
              ? `pago em ${format(new Date(row.paidAtISO), "d 'de' MMM", { locale: ptBR })}`
              : `vence ${format(new Date(row.dueDateISO), "d 'de' MMM", { locale: ptBR })}`;
          return (
            <li
              key={row.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4"
            >
              <div className="min-w-0 flex-1 basis-56">
                <p className="truncate font-semibold">
                  {row.patientId ? (
                    <Link
                      href={`/pacientes/${row.patientId}`}
                      className="rounded-sm underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {row.description}
                    </Link>
                  ) : (
                    row.description
                  )}
                  {row.installmentIndex && row.installmentCount ? (
                    <span className="ml-2 text-xs font-medium text-muted">
                      {row.installmentIndex}/{row.installmentCount}
                    </span>
                  ) : null}
                </p>
                <p className="mt-0.5 text-xs text-text-2">
                  {dateLabel}
                  {row.categoryName ? ` · ${row.categoryName}` : ""}
                  {row.professionalName ? ` · ${row.professionalName}` : ""}
                  {row.accountName ? ` · ${row.accountName}` : ""}
                  {row.recurring ? " · mensal" : ""}
                </p>
              </div>

              <div className="w-28 text-right">
                <p className="font-semibold tabular-nums">{brl(row.amountCents)}</p>
                {row.feeCents > 0 ? (
                  <p className="flex items-center justify-end gap-1 text-xs tabular-nums text-muted">
                    líquido {brl(row.amountCents - row.feeCents)}
                    <InfoHint label="O que é o valor líquido">
                      É o valor menos a taxa de cartão da conta usada na baixa.
                      É o que de fato entra na conta.
                    </InfoHint>
                  </p>
                ) : null}
              </div>

              <Badge
                variant={
                  overdue ? "danger" : row.status === "REALIZADO" ? "success" : "warning"
                }
              >
                {overdue
                  ? "Vencida"
                  : row.status === "REALIZADO"
                    ? `Realizado${row.method ? ` · ${PAYMENT_METHOD_LABEL[row.method]}` : ""}`
                    : "Previsto"}
              </Badge>

              <div className="flex items-center gap-1">
                {canOperate && row.status === "PREVISTO" ? (
                  <>
                    <Button
                      type="button"
                      variant="tonal"
                      size="sm"
                      onClick={() => setSettleTarget(row)}
                    >
                      <BadgeDollarSign aria-hidden className="size-4" strokeWidth={1.5} />
                      Baixar
                    </Button>
                    {/* size="icon" = 44px (DS §4). Eram `sm` (32px): abaixo do
                        alvo mínimo de toque, e justamente em editar/excluir
                        lançamento financeiro. O variant já existia no button. */}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Editar ${row.description}`}
                      onClick={() => setEditTarget(row)}
                    >
                      <Pencil aria-hidden className="size-4" strokeWidth={1.5} />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Excluir ${row.description}`}
                      onClick={() => setCancelTarget(row)}
                    >
                      <Trash2 aria-hidden className="size-4" strokeWidth={1.5} />
                    </Button>
                  </>
                ) : null}
                {canOperate && row.status === "REALIZADO" ? (
                  <span className="inline-flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setCancelTarget(row)}
                    >
                      <RotateCcw aria-hidden className="size-4" strokeWidth={1.5} />
                      Estornar
                    </Button>
                    {/* Excluir e estornar são dois destrutivos com consequências
                        diferentes, e nada dizia isso (Épico 16, Bloco 5.1). */}
                    <InfoHint label="Diferença entre estornar e excluir">
                      Estornar desfaz um lançamento que já foi realizado e
                      mantém a trilha do que aconteceu. Excluir só vale para o
                      que ainda está previsto e some do histórico.
                    </InfoHint>
                  </span>
                ) : null}
                {canReceipt &&
                row.type === "RECEITA" &&
                row.status === "REALIZADO" &&
                row.amountCents > 0 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    loading={busyId === row.id}
                    onClick={() => receipt(row)}
                  >
                    <Download aria-hidden className="size-4" strokeWidth={1.5} />
                    Recibo
                  </Button>
                ) : null}
                {canAttach && row.type === "DESPESA" ? (
                  row.hasAttachment ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      loading={busyId === row.id}
                      onClick={() => openAttachment(row)}
                    >
                      <Paperclip aria-hidden className="size-4" strokeWidth={1.5} />
                      Comprovante
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      loading={busyId === row.id}
                      aria-label={`Anexar comprovante em ${row.description}`}
                      onClick={() => pickAttachment(row)}
                    >
                      <Paperclip aria-hidden className="size-4" strokeWidth={1.5} />
                      Anexar
                    </Button>
                  )
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>

      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,image/png,image/jpeg,image/webp"
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={onFileChosen}
      />

      {/*
        B68: a baixa e a edição são MONTADAS por abertura, não escondidas com
        `open={false}`. Vivendo montadas, elas guardavam os campos da abertura
        anterior e reabrir A MESMA linha mostrava dado velho (o alvo é o mesmo
        objeto, e a guarda por `row.id` não disparava). Montar por alvo faz o
        `useState` de cada diálogo ler a linha FRESCA que o `router.refresh()`
        trouxe do servidor. Não custa transição: o `Dialog` do design system
        não tem animação de saída. Ver o bloco em `transaction-dialogs.tsx`.
      */}
      {settleTarget ? (
        <SettleDialog
          row={settleTarget}
          accounts={accounts}
          onOpenChange={() => setSettleTarget(null)}
        />
      ) : null}
      {editTarget ? (
        <EditTransactionDialog
          row={editTarget}
          categories={categories}
          accounts={accounts}
          onOpenChange={() => setEditTarget(null)}
        />
      ) : null}
      {/*
        B76: o estorno/exclusão também é montado por alvo. Vivendo montado, o
        checkbox "excluir também as próximas" — a opção DESTRUTIVA — ficava
        ligado depois de marcar e desistir, e reaparecia marcado na abertura
        seguinte, em qualquer linha. Ver o bloco em `transaction-dialogs.tsx`.
      */}
      {cancelTarget ? (
        <CancelTransactionDialog
          row={cancelTarget}
          onOpenChange={() => setCancelTarget(null)}
        />
      ) : null}
    </>
  );
}
