"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  ArrowLeftRight,
  FileDown,
  HandCoins,
  Plus,
  Wallet,
} from "lucide-react";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import {
  FINANCE_STATUS_LABEL,
  FinanceStatusSchema,
  PAYMENT_METHOD_LABEL,
  PAYOUT_BASE_LABEL,
} from "@repo/contracts";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Card } from "@repo/ui/card";
import { Input } from "@repo/ui/input";
import { Label } from "@repo/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@repo/ui/tabs";
import { MetricCard } from "@/components/dashboard/metric-card";
import { EmptyState } from "@/components/dashboard/empty-state";
import {
  closePayout,
  getPayoutPreview,
  type PayoutPreviewRow,
} from "@/lib/actions/financeiro";
import { DailyCashflowChart, MonthlyComparisonChart } from "./cashflow-chart";
import { LedgerList } from "./ledger-list";
import {
  NewTransactionDialog,
  TransferDialog,
} from "./transaction-dialogs";
import {
  brl,
  type AccountOption,
  type CategoryOption,
  type FinancePermissions,
  type FinanceTxRow,
  type OverviewData,
  type ProfessionalOption,
} from "./types";

/**
 * Financeiro v2 em tabs (Épico 12): Visão geral (fluxo de caixa) · A receber
 * · A pagar · Repasses. Visibilidade por papel (§5.2); filtros e tab na URL.
 * Regras de repasse e contas/categorias são configuradas em Ajustes,
 * Financeiro.
 */
export function FinanceTabs({
  rows,
  accounts,
  categories,
  professionals,
  overview,
  permissions,
  currentUserId,
  periodo,
}: {
  rows: FinanceTxRow[];
  accounts: AccountOption[];
  categories: CategoryOption[];
  professionals: ProfessionalOption[];
  overview: OverviewData | null;
  permissions: FinancePermissions;
  currentUserId: string;
  periodo: { deISO: string; ateISO: string };
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const [newKind, setNewKind] = useState<"RECEITA" | "DESPESA" | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);

  const canOperateIncome = permissions.recordIncome || permissions.readAll;
  const showVisao = permissions.readAll && !!overview;
  const showPagar = permissions.manageExpenses;
  const showRepasses = permissions.manageExpenses;

  const defaultTab = showVisao ? "visao" : "receber";
  const urlTab = searchParams.get("tab");
  const tab =
    (urlTab === "visao" && showVisao) ||
    urlTab === "receber" ||
    (urlTab === "pagar" && showPagar) ||
    (urlTab === "repasses" && showRepasses)
      ? (urlTab as string)
      : defaultTab;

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

  const receitas = rows.filter((r) => r.type === "RECEITA");
  const despesas = rows.filter((r) => r.type === "DESPESA");
  const transferencias = rows.filter((r) => r.type === "TRANSFERENCIA");

  /* ── Exportações (extrato do período, filtros aplicados) ────────────── */

  function exportRows() {
    return rows.map((r) => ({
      tipo: r.type,
      situacao: FINANCE_STATUS_LABEL[r.status],
      descricao: r.description,
      valor: (r.amountCents / 100).toFixed(2),
      taxa: r.feeCents ? (r.feeCents / 100).toFixed(2) : "",
      vencimento: format(new Date(r.dueDateISO), "dd/MM/yyyy"),
      pago_em: r.paidAtISO ? format(new Date(r.paidAtISO), "dd/MM/yyyy") : "",
      metodo: r.method ? PAYMENT_METHOD_LABEL[r.method] : "",
      conta: r.accountName ?? "",
      categoria: r.categoryName ?? "",
      profissional: r.professionalName ?? "",
      paciente: r.patientName ?? "",
      parcela:
        r.installmentIndex && r.installmentCount
          ? `${r.installmentIndex}/${r.installmentCount}`
          : "",
    }));
  }

  function exportCsv() {
    const csv = Papa.unparse(exportRows());
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `financeiro-${periodo.deISO}-a-${periodo.ateISO}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportXlsx() {
    const sheet = XLSX.utils.json_to_sheet(exportRows());
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Extrato");
    XLSX.writeFile(book, `financeiro-${periodo.deISO}-a-${periodo.ateISO}.xlsx`);
  }

  const activeCategories = (type: "RECEITA" | "DESPESA") =>
    categories.filter((c) => c.type === type && !c.archived);

  return (
    <div className="flex flex-col gap-4">
      {/* Filtros globais + ações */}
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

        {accounts.length > 0 && (
          <Select
            value={searchParams.get("conta") ?? "todos"}
            onValueChange={(v) => updateParams({ conta: v })}
          >
            <SelectTrigger aria-label="Filtrar por conta" className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todas as contas</SelectItem>
              {accounts
                .filter((a) => !a.archived)
                .map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        )}

        <Select
          value={searchParams.get("situacao") ?? "todos"}
          onValueChange={(v) => updateParams({ situacao: v })}
        >
          <SelectTrigger aria-label="Filtrar por situação" className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Tudo</SelectItem>
            {FinanceStatusSchema.options.map((s) => (
              <SelectItem key={s} value={s}>
                {FINANCE_STATUS_LABEL[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {permissions.readAll && professionals.length > 0 && (
          <Select
            value={searchParams.get("profissional") ?? "todos"}
            onValueChange={(v) => updateParams({ profissional: v })}
          >
            <SelectTrigger aria-label="Filtrar por profissional" className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Toda a equipe</SelectItem>
              {professionals.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {canOperateIncome && (
            <Button type="button" size="md" onClick={() => setNewKind("RECEITA")}>
              <Plus aria-hidden className="size-4" strokeWidth={1.5} />
              Nova receita
            </Button>
          )}
          {permissions.manageExpenses && (
            <>
              <Button
                type="button"
                variant="tonal"
                size="md"
                onClick={() => setNewKind("DESPESA")}
              >
                <Plus aria-hidden className="size-4" strokeWidth={1.5} />
                Nova despesa
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setTransferOpen(true)}
                disabled={accounts.filter((a) => !a.archived).length < 2}
              >
                <ArrowLeftRight aria-hidden className="size-4" strokeWidth={1.5} />
                Transferir
              </Button>
            </>
          )}
          <Button
            type="button"
            variant="ghost"
            size="md"
            onClick={exportCsv}
            disabled={rows.length === 0}
          >
            <FileDown aria-hidden className="size-4" strokeWidth={1.5} />
            CSV
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="md"
            onClick={exportXlsx}
            disabled={rows.length === 0}
          >
            <FileDown aria-hidden className="size-4" strokeWidth={1.5} />
            XLSX
          </Button>
        </div>
      </div>

      <Tabs value={tab} onValueChange={(v) => updateParams({ tab: v })}>
        <TabsList aria-busy={isPending}>
          {showVisao && <TabsTrigger value="visao">Visão geral</TabsTrigger>}
          <TabsTrigger value="receber">A receber</TabsTrigger>
          {showPagar && <TabsTrigger value="pagar">A pagar</TabsTrigger>}
          {showRepasses && <TabsTrigger value="repasses">Repasses</TabsTrigger>}
        </TabsList>

        {showVisao && overview && (
          <TabsContent value="visao" className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <MetricCard label="Saldo consolidado" value={brl(overview.consolidatedCents)} />
              <MetricCard label="Recebido no período" value={brl(overview.recebidoCents)} />
              <MetricCard label="A receber" value={brl(overview.aReceberCents)} />
              <MetricCard label="Pago no período" value={brl(overview.pagoCents)} />
              <MetricCard label="A pagar" value={brl(overview.aPagarCents)} />
            </div>

            {accounts.filter((a) => !a.archived).length > 0 && (
              <div className="flex flex-wrap gap-2">
                {accounts
                  .filter((a) => !a.archived)
                  .map((a) => (
                    <Badge key={a.id} variant={a.balanceCents < 0 ? "danger" : "neutral"}>
                      {a.name}: {brl(a.balanceCents)}
                    </Badge>
                  ))}
              </div>
            )}

            <Card className="p-5">
              <h2 className="mb-1 text-sm font-bold">
                Fluxo de caixa do período (previsto e realizado)
              </h2>
              <p className="mb-3 text-xs text-text-2">
                Barras: entradas e saídas por dia. Linha: saldo acumulado.
              </p>
              <DailyCashflowChart points={overview.daily} />
            </Card>

            <Card className="p-5">
              <h2 className="mb-1 text-sm font-bold">Comparativo mensal (12 meses)</h2>
              <p className="mb-3 text-xs text-text-2">
                Receitas e despesas realizadas por mês, com o resultado.
              </p>
              <MonthlyComparisonChart points={overview.monthly} />
            </Card>

            {transferencias.length > 0 && (
              <Card className="p-5">
                <h2 className="mb-3 text-sm font-bold">Transferências do período</h2>
                <ul className="flex flex-col gap-2">
                  {transferencias.map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate text-text-2">
                        {t.description}
                        {t.accountName ? ` · ${t.accountName}` : ""}
                      </span>
                      <span className="font-semibold tabular-nums">
                        {brl(t.amountCents)}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </TabsContent>
        )}

        <TabsContent value="receber">
          <LedgerList
            rows={receitas}
            accounts={accounts}
            categories={activeCategories("RECEITA")}
            canOperate={canOperateIncome}
            canReceipt={permissions.issueReceipt}
            canAttach={false}
            emptyTitle="Nenhuma receita no período"
            emptyDescription="Consultas agendadas geram receita prevista automaticamente quando há preço configurado. Lançamentos avulsos entram por Nova receita."
          />
        </TabsContent>

        {showPagar && (
          <TabsContent value="pagar">
            <LedgerList
              rows={despesas}
              accounts={accounts}
              categories={activeCategories("DESPESA")}
              canOperate={permissions.manageExpenses}
              canReceipt={false}
              canAttach={permissions.manageExpenses}
              emptyTitle="Nenhuma despesa no período"
              emptyDescription="Cadastre contas a pagar com categoria e recorrência mensal em Nova despesa."
            />
          </TabsContent>
        )}

        {showRepasses && (
          <TabsContent value="repasses">
            <PayoutPanel professionals={professionals} />
          </TabsContent>
        )}
      </Tabs>

      <NewTransactionDialog
        kind={newKind ?? "RECEITA"}
        open={newKind !== null}
        onOpenChange={(o) => !o && setNewKind(null)}
        categories={newKind ? activeCategories(newKind) : []}
        accounts={accounts}
      />
      <TransferDialog
        open={transferOpen}
        onOpenChange={setTransferOpen}
        accounts={accounts}
      />
      {/* currentUserId reservado para presets futuros (ex.: repasse próprio). */}
      <span className="hidden" data-user={currentUserId} />
    </div>
  );
}

/* ── Repasses: prévia + fechamento do período ─────────────────────────── */

function PayoutPanel({ professionals }: { professionals: ProfessionalOption[] }) {
  const router = useRouter();
  const now = new Date();
  const previousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const [period, setPeriod] = useState(format(previousMonth, "yyyy-MM"));
  const [preview, setPreview] = useState<PayoutPreviewRow[] | null>(null);
  const [loading, setLoading] = useState<"preview" | "close" | null>(null);

  async function loadPreview() {
    setLoading("preview");
    const res = await getPayoutPreview({ period });
    setLoading(null);
    if (!res.ok || !res.data) {
      toast.error(res.ok ? "Falha ao gerar a prévia." : res.error);
      return;
    }
    setPreview(res.data.rows);
  }

  async function confirmClose() {
    setLoading("close");
    const res = await closePayout({ period });
    setLoading(null);
    if (!res.ok || !res.data) {
      toast.error(res.ok ? "Falha ao fechar." : res.error);
      return;
    }
    toast.success(
      res.data.closed === 0
        ? "Nada a fechar neste período."
        : `${res.data.closed} repasse(s) gerado(s) como despesa prevista.`,
    );
    setPreview(null);
    router.refresh();
  }

  const total = (preview ?? []).reduce((s, r) => s + r.payoutCents, 0);

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="payout-period">Período de competência</Label>
            <Input
              id="payout-period"
              type="month"
              className="w-44"
              value={period}
              onChange={(e) => {
                setPeriod(e.target.value);
                setPreview(null);
              }}
            />
          </div>
          <Button
            type="button"
            variant="tonal"
            size="md"
            loading={loading === "preview"}
            onClick={loadPreview}
            disabled={!period}
          >
            <HandCoins aria-hidden className="size-4" strokeWidth={1.5} />
            Gerar prévia
          </Button>
        </div>
        <p className="text-xs text-text-2">
          O fechamento calcula o repasse de cada profissional sobre as receitas
          REALIZADAS do período (conforme a regra: percentual ou fixo, base
          bruta ou líquida) e gera a despesa correspondente, já vinculada à
          categoria Repasse. As regras são configuradas em Ajustes, Financeiro.
        </p>
      </Card>

      {preview !== null &&
        (preview.length === 0 ? (
          <EmptyState
            icon={<Wallet strokeWidth={1.5} />}
            title="Nada a repassar neste período"
            description={
              professionals.length === 0
                ? "A clínica ainda não tem profissionais de saúde na equipe."
                : "Sem receitas realizadas no período ou sem regra de repasse ativa. Configure as regras em Ajustes, Financeiro."
            }
          />
        ) : (
          <Card className="overflow-x-auto p-5">
            <table className="w-full min-w-[560px] border-collapse text-sm">
              <thead>
                <tr className="border-b-2 border-border text-left text-xs uppercase tracking-wide text-muted">
                  <th scope="col" className="py-2 pr-3 font-semibold">Profissional</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Regra</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Consultas</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Base</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Repasse</th>
                </tr>
              </thead>
              <tbody>
                {preview.map((row) => (
                  <tr key={row.professionalId} className="border-b border-border">
                    <th scope="row" className="py-2.5 pr-3 text-left font-medium">
                      {row.name}
                    </th>
                    <td className="px-3 py-2.5 text-text-2">
                      {row.mode === "PERCENTUAL"
                        ? `${(row.percentBps ?? 0) / 100}% (${PAYOUT_BASE_LABEL[row.base].toLowerCase()})`
                        : `${brl(row.fixedCents ?? 0)} por consulta`}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{row.count}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {brl(row.base === "LIQUIDO" ? row.netCents : row.grossCents)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                      {brl(row.payoutCents)}
                    </td>
                  </tr>
                ))}
                <tr>
                  <td colSpan={4} className="py-2.5 pr-3 text-right font-semibold">
                    Total do período
                  </td>
                  <td className="px-3 py-2.5 text-right font-bold tabular-nums">
                    {brl(total)}
                  </td>
                </tr>
              </tbody>
            </table>
            <div className="mt-4 flex justify-end">
              <Button
                type="button"
                loading={loading === "close"}
                onClick={confirmClose}
                disabled={preview.length === 0}
              >
                Fechar repasses de {format(new Date(`${period}-01T12:00:00`), "MMMM 'de' yyyy", { locale: ptBR })}
              </Button>
            </div>
          </Card>
        ))}
    </div>
  );
}
