"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  PAYMENT_METHOD_LABEL,
  PaymentMethodSchema,
  type PaymentMethod,
} from "@repo/contracts";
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
import { Textarea } from "@repo/ui/textarea";
import {
  cancelTransaction,
  createTransaction,
  createTransfer,
  settleTransaction,
  updateTransaction,
} from "@/lib/actions/financeiro";
import {
  brl,
  parseMoneyInput,
  type AccountOption,
  type CategoryOption,
  type FinanceTxRow,
} from "./types";

const todayISO = () => new Date().toISOString().slice(0, 10);

function MoneyField({
  id,
  label,
  value,
  onChange,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted">
          R$
        </span>
        <Input
          id={id}
          inputMode="decimal"
          placeholder="0,00"
          className="pl-9"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
      {hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

/* ── Lançamento novo (avulso, parcelado, recorrente) ──────────────────── */

export function NewTransactionDialog({
  kind,
  open,
  onOpenChange,
  categories,
  accounts,
}: {
  kind: "RECEITA" | "DESPESA";
  open: boolean;
  onOpenChange: (o: boolean) => void;
  categories: CategoryOption[];
  accounts: AccountOption[];
}) {
  const router = useRouter();
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState(todayISO());
  const [categoryId, setCategoryId] = useState<string>("none");
  const [accountId, setAccountId] = useState<string>("none");
  const [installments, setInstallments] = useState("1");
  const [recurringMonths, setRecurringMonths] = useState("0");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);

  const kindCategories = categories.filter((c) => c.type === kind);
  const isReceita = kind === "RECEITA";
  const cents = parseMoneyInput(amount);
  const parcelas = Number(installments);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (cents === null || cents === 0) return void toast.error("Informe um valor válido.");
    setLoading(true);
    const res = await createTransaction({
      type: kind,
      description,
      amountCents: cents,
      dueDateISO: dueDate,
      ...(categoryId !== "none" ? { categoryId } : {}),
      ...(accountId !== "none" ? { accountId } : {}),
      ...(parcelas > 1 ? { installments: parcelas } : {}),
      ...(Number(recurringMonths) > 1
        ? { recurringMonths: Number(recurringMonths) }
        : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    });
    setLoading(false);
    if (!res.ok) return void toast.error(res.error);
    toast.success(
      parcelas > 1
        ? `Lançamento criado em ${parcelas} parcelas.`
        : Number(recurringMonths) > 1
          ? "Série mensal criada."
          : "Lançamento criado.",
    );
    setDescription("");
    setAmount("");
    setNotes("");
    setInstallments("1");
    setRecurringMonths("0");
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-text">
            {isReceita ? "Nova receita" : "Nova despesa"}
          </DialogTitle>
          <DialogDescription>
            {isReceita
              ? "Lançamento avulso, sem vínculo com consulta. Para honorários, use a consulta na agenda."
              : "Conta a pagar com categoria e, se precisar, recorrência mensal."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="tx-desc">Descrição</Label>
            <Input
              id="tx-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={isReceita ? "Ex.: Procedimento estético" : "Ex.: Aluguel da sala"}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <MoneyField id="tx-amount" label="Valor" value={amount} onChange={setAmount} />
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tx-due">Vencimento</Label>
              <Input
                id="tx-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tx-category">Categoria</Label>
              <Select value={categoryId} onValueChange={setCategoryId}>
                <SelectTrigger id="tx-category" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sem categoria</SelectItem>
                  {kindCategories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tx-account">Conta (opcional)</Label>
              <Select value={accountId} onValueChange={setAccountId}>
                <SelectTrigger id="tx-account" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Definir na baixa</SelectItem>
                  {accounts
                    .filter((a) => !a.archived)
                    .map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {isReceita ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tx-installments">Parcelamento</Label>
              <Select value={installments} onValueChange={setInstallments}>
                <SelectTrigger id="tx-installments" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">À vista</SelectItem>
                  {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n}x mensais
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {parcelas > 1 && cents ? (
                <p className="text-xs text-muted">
                  {parcelas}x de {brl(Math.floor(cents / parcelas))}. A última parcela
                  ajusta o resto da divisão.
                </p>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tx-recurring">Recorrência</Label>
              <Select value={recurringMonths} onValueChange={setRecurringMonths}>
                <SelectTrigger id="tx-recurring" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">Sem recorrência</SelectItem>
                  {[3, 6, 12, 24].map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      Mensal por {n} meses
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted">
                A série nasce prevista mês a mês. Dá para editar ou excluir só uma
                ocorrência ou as próximas.
              </p>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="tx-notes">Observações (opcional)</Label>
            <Textarea
              id="tx-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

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

/* ── Baixa (total ou parcial) ─────────────────────────────────────────── */

/**
 * B68 — O DIÁLOGO É MONTADO POR ABERTURA, e a linha nunca é `null`.
 *
 * Este e o `EditTransactionDialog` nasciam sempre montados e sincronizavam os
 * campos com uma guarda de estado derivado no corpo do render, cuja identidade
 * era só o `row.id`:
 *
 *     if (row && row.id !== lastId) { setLastId(row.id); …preenche os campos… }
 *
 * O `row &&` é o que a tornava errada: ao FECHAR, `row` vira `null` e a guarda
 * é pulada, então `lastId` continua guardando o id de quem acabou de sair.
 * Reabrir A MESMA linha caía em `row.id === lastId` e não ressincronizava nada
 * — a pessoa via o rascunho da sessão anterior (ou o valor velho, se a linha
 * tinha mudado no servidor) apresentado como se fosse o dado atual, num módulo
 * que mexe em dinheiro. Confirmar de novo regravava o velho por cima do novo.
 *
 * A cura é o pai (`ledger-list.tsx`) montar o diálogo só quando há alvo: a
 * abertura vira montagem, e `useState` já é "sincronizar na montagem" sem
 * guarda nenhuma. Não custa transição: o `Dialog` de `@repo/ui` só tem
 * `data-[state=open]:animate-in` — não há animação de SAÍDA para cortar.
 *
 * O contrato com o pai é a prop não-nula: `row: FinanceTxRow`. Se alguém voltar
 * a aceitar `null` aqui, o diálogo volta a viver montado e o defeito renasce.
 */
export function SettleDialog({
  row,
  accounts,
  onOpenChange,
}: {
  /** Linha alvo. Não-nula de propósito — ver o bloco acima (B68). */
  row: FinanceTxRow;
  accounts: AccountOption[];
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const active = useMemo(() => accounts.filter((a) => !a.archived), [accounts]);
  const [accountId, setAccountId] = useState(() => row.accountId ?? active[0]?.id ?? "");
  const [method, setMethod] = useState<PaymentMethod>(row.method ?? "PIX");
  const [paidAt, setPaidAt] = useState(todayISO);
  const [amount, setAmount] = useState(() =>
    (row.amountCents / 100).toFixed(2).replace(".", ","),
  );
  const [loading, setLoading] = useState(false);

  const cents = parseMoneyInput(amount);
  const account = active.find((a) => a.id === accountId);
  const fee =
    row.type === "RECEITA" && method === "CARTAO" && account?.cardFeeBps && cents
      ? Math.round((cents * account.cardFeeBps) / 10_000)
      : 0;
  const remainder = cents !== null ? row.amountCents - cents : 0;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (cents === null || cents === 0) return void toast.error("Informe um valor válido.");
    setLoading(true);
    const res = await settleTransaction({
      id: row.id,
      accountId,
      method,
      paidAtISO: paidAt,
      ...(cents !== row.amountCents ? { paidAmountCents: cents } : {}),
    });
    setLoading(false);
    if (!res.ok) return void toast.error(res.error);
    toast.success(remainder > 0 ? "Baixa parcial registrada." : "Baixa registrada.");
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-text">
            {row.type === "DESPESA" ? "Registrar pagamento" : "Registrar recebimento"}
          </DialogTitle>
          <DialogDescription>
            {`${row.description} · previsto ${brl(row.amountCents)}`}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="settle-account">Conta</Label>
              <Select value={accountId} onValueChange={setAccountId}>
                <SelectTrigger id="settle-account" className="w-full">
                  <SelectValue placeholder="Escolha a conta" />
                </SelectTrigger>
                <SelectContent>
                  {active.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="settle-method">Forma</Label>
              <Select value={method} onValueChange={(v) => setMethod(v as PaymentMethod)}>
                <SelectTrigger id="settle-method" className="w-full">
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
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="settle-date">Data</Label>
              <Input
                id="settle-date"
                type="date"
                value={paidAt}
                onChange={(e) => setPaidAt(e.target.value)}
                required
              />
            </div>
            <MoneyField
              id="settle-amount"
              label="Valor"
              value={amount}
              onChange={setAmount}
            />
          </div>

          {fee > 0 && cents ? (
            <p className="text-xs text-muted">
              Taxa de cartão estimada: {brl(fee)}. Entra líquido {brl(cents - fee)}.
            </p>
          ) : null}
          {remainder > 0 ? (
            <p className="text-xs font-medium text-warning">
              Baixa parcial: {brl(remainder)} continuam em aberto no mesmo grupo.
            </p>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={loading} disabled={!accountId}>
              Confirmar baixa
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ── Edição (PREVISTO; série: só esta vs esta e futuras) ──────────────── */

/** Montado por abertura, com a linha alvo não-nula — ver `SettleDialog` (B68). */
export function EditTransactionDialog({
  row,
  categories,
  accounts,
  onOpenChange,
}: {
  /** Linha alvo. Não-nula de propósito — ver o bloco do `SettleDialog` (B68). */
  row: FinanceTxRow;
  categories: CategoryOption[];
  accounts: AccountOption[];
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const [description, setDescription] = useState(row.description);
  const [amount, setAmount] = useState(() =>
    (row.amountCents / 100).toFixed(2).replace(".", ","),
  );
  const [dueDate, setDueDate] = useState(() => row.dueDateISO.slice(0, 10));
  const [categoryId, setCategoryId] = useState(row.categoryId ?? "none");
  const [accountId, setAccountId] = useState(row.accountId ?? "none");
  const [scope, setScope] = useState<"uma" | "futuras">("uma");
  const [loading, setLoading] = useState(false);

  const kindCategories = categories.filter((c) => c.type === row.type);
  const showScope = row.recurring && !!row.groupId;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const cents = parseMoneyInput(amount);
    if (cents === null || cents === 0) return void toast.error("Informe um valor válido.");
    setLoading(true);
    const res = await updateTransaction({
      id: row.id,
      description,
      amountCents: cents,
      dueDateISO: dueDate,
      categoryId: categoryId === "none" ? null : categoryId,
      accountId: accountId === "none" ? null : accountId,
      scope,
    });
    setLoading(false);
    if (!res.ok) return void toast.error(res.error);
    toast.success("Lançamento atualizado.");
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-text">Editar lançamento</DialogTitle>
          <DialogDescription>
            Só lançamentos previstos são editáveis. Realizado precisa de estorno.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="edit-desc">Descrição</Label>
            <Input
              id="edit-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <MoneyField id="edit-amount" label="Valor" value={amount} onChange={setAmount} />
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="edit-due">Vencimento</Label>
              <Input
                id="edit-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="edit-category">Categoria</Label>
              <Select value={categoryId} onValueChange={setCategoryId}>
                <SelectTrigger id="edit-category" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sem categoria</SelectItem>
                  {kindCategories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="edit-account">Conta</Label>
              <Select value={accountId} onValueChange={setAccountId}>
                <SelectTrigger id="edit-account" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Definir na baixa</SelectItem>
                  {accounts
                    .filter((a) => !a.archived)
                    .map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {showScope ? (
            <fieldset className="flex flex-col gap-2 rounded-md border border-border p-3">
              <legend className="px-1 text-xs font-semibold text-muted">
                Aplicar em
              </legend>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="edit-scope"
                  checked={scope === "uma"}
                  onChange={() => setScope("uma")}
                />
                Só esta ocorrência
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="edit-scope"
                  checked={scope === "futuras"}
                  onChange={() => setScope("futuras")}
                />
                Esta e as próximas (vencimento muda só nesta)
              </label>
            </fieldset>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={loading}>
              Salvar alterações
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ── Estorno / exclusão ───────────────────────────────────────────────── */

/**
 * B76 — A OPÇÃO DESTRUTIVA NÃO PODE SOBREVIVER AO FECHAMENTO.
 *
 * Este era o irmão que ficou de fora do B68: continuou vivendo montado
 * (`open={!!row}`) e zerava o `includeFuture` só no caminho de SUCESSO. Marcar
 * "excluir também as próximas" e desistir deixava a opção ligada no estado, e
 * ela reaparecia MARCADA na abertura seguinte — em qualquer linha, inclusive
 * numa que não é série. É a mesma família do B68, com desfecho pior: o resíduo
 * não é um campo de texto, é a opção que apaga lançamentos futuros.
 *
 * A cura é a do B68, não uma terceira: o pai (`ledger-list.tsx`) monta o diálogo
 * só quando há alvo, abertura vira montagem e `useState(false)` já é "começa
 * desmarcado" sem reset nenhum. Guardar o reset no `onOpenChange` seria a
 * alternativa — e é justamente a guarda manual que o B68 provou frágil: basta um
 * caminho de saída novo (Esc, clique fora, X) esquecer de chamá-la.
 *
 * O contrato com o pai é a prop não-nula: `row: FinanceTxRow`. Se alguém voltar
 * a aceitar `null` aqui, o diálogo volta a viver montado e o defeito renasce.
 */
export function CancelTransactionDialog({
  row,
  onOpenChange,
}: {
  /** Linha alvo. Não-nula de propósito — ver o bloco acima (B76). */
  row: FinanceTxRow;
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const [includeFuture, setIncludeFuture] = useState(false);
  const [loading, setLoading] = useState(false);

  const isReversal = row.status === "REALIZADO" && row.type !== "TRANSFERENCIA";
  const isTransfer = row.type === "TRANSFERENCIA";
  const canScope = row.recurring && !!row.groupId && row.status === "PREVISTO";

  async function confirm() {
    setLoading(true);
    const res = await cancelTransaction({
      id: row.id,
      scope: canScope && includeFuture ? "futuras" : "uma",
    });
    setLoading(false);
    if (!res.ok) return void toast.error(res.error);
    toast.success(
      isReversal
        ? "Lançamento estornado: voltou a previsto."
        : isTransfer
          ? "Transferência cancelada."
          : "Lançamento excluído.",
    );
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-text">
            {isReversal
              ? "Estornar lançamento"
              : isTransfer
                ? "Cancelar transferência"
                : "Excluir lançamento"}
          </DialogTitle>
          <DialogDescription>
            {isReversal
              ? "O pagamento é desfeito e o lançamento volta a previsto, com o mesmo valor."
              : isTransfer
                ? "As duas pernas da transferência são removidas e os saldos voltam ao que eram."
                : `Remove "${row.description}" do financeiro. Sem volta.`}
          </DialogDescription>
        </DialogHeader>

        {canScope ? (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={includeFuture}
              onChange={(e) => setIncludeFuture(e.target.checked)}
            />
            Excluir também as próximas ocorrências da série
          </label>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Voltar
          </Button>
          <Button
            type="button"
            variant={isReversal ? "primary" : "destructive"}
            loading={loading}
            onClick={confirm}
          >
            {isReversal ? "Estornar" : isTransfer ? "Cancelar transferência" : "Excluir"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ── Transferência entre contas ───────────────────────────────────────── */

export function TransferDialog({
  open,
  onOpenChange,
  accounts,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  accounts: AccountOption[];
}) {
  const router = useRouter();
  const active = accounts.filter((a) => !a.archived);
  const [fromId, setFromId] = useState<string>("");
  const [toId, setToId] = useState<string>("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const cents = parseMoneyInput(amount);
    if (cents === null || cents === 0) return void toast.error("Informe um valor válido.");
    setLoading(true);
    const res = await createTransfer({
      fromAccountId: fromId,
      toAccountId: toId,
      amountCents: cents,
      dateISO: date,
    });
    setLoading(false);
    if (!res.ok) return void toast.error(res.error);
    toast.success("Transferência registrada.");
    setAmount("");
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-text">Transferir entre contas</DialogTitle>
          <DialogDescription>
            Gera o par de movimentações (saída e entrada) na mesma data.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="transfer-from">De</Label>
              <Select value={fromId} onValueChange={setFromId}>
                <SelectTrigger id="transfer-from" className="w-full">
                  <SelectValue placeholder="Conta de origem" />
                </SelectTrigger>
                <SelectContent>
                  {active.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name} ({brl(a.balanceCents)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="transfer-to">Para</Label>
              <Select value={toId} onValueChange={setToId}>
                <SelectTrigger id="transfer-to" className="w-full">
                  <SelectValue placeholder="Conta de destino" />
                </SelectTrigger>
                <SelectContent>
                  {active
                    .filter((a) => a.id !== fromId)
                    .map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <MoneyField
              id="transfer-amount"
              label="Valor"
              value={amount}
              onChange={setAmount}
            />
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="transfer-date">Data</Label>
              <Input
                id="transfer-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={loading} disabled={!fromId || !toId}>
              Transferir
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
